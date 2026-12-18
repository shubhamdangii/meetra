-- City operations workspace. No changes to existing role grants, MFA settings,
-- booking review, payment/refund or host approval rules.
create table private.city_admin_escalations (
  id bigint generated always as identity primary key,
  user_id uuid references public.users(id) on delete set null,
  city_slug text not null references public.cities(slug) on update cascade,
  category text not null check (category in ('booking','event','host','check-in','other')),
  message text not null check (char_length(message) between 10 and 500),
  created_at timestamptz not null default now()
);
alter table private.city_admin_escalations enable row level security;
revoke all on private.city_admin_escalations from public, anon, authenticated;
create index city_admin_escalations_sender_idx on private.city_admin_escalations(user_id,created_at desc);

-- Actual assignment (rather than main-admin city bypass), plus existing MFA/ban checks.
create function private.city_operations_cities() returns setof text
language sql stable security definer set search_path='' as $$
  select ca.city_slug from public.city_admins ca
  join public.users u on u.id=ca.user_id
  join auth.users a on a.id=u.auth_id
  where a.id=auth.uid() and a.email_confirmed_at is not null
    and not u.is_banned and not private.admin_main_identity() and not private.is_admin()
    and private.is_city_admin(ca.city_slug)
$$;
revoke all on function private.city_operations_cities() from public,anon,authenticated;

create function public.city_admin_operations(p_city text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare cities text[]; today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select array_agg(c) into cities from private.city_operations_cities() c;
  if coalesce(cardinality(cities),0)=0 or (p_city is not null and not p_city=any(cities)) then
    raise exception 'Assigned city admin access required' using errcode='42501';
  end if;
  if p_city is not null then cities := array[p_city]; end if;
  return (
    with ev as materialized (
      select c.plan_ref,c.title,c.city_slug,c.starts_at,c.ends_at,c.starts_on,c.seats
      from public.custom_plans c
      where c.city_slug=any(cities) and c.status='approved' and c.is_active and c.deleted_at is null
        and coalesce(c.ends_at,c.starts_at)>now()
    ), counts as (
      select e.plan_ref,
        count(r.id) filter(where r.status='pending' and not private.booking_review_closed(e.plan_ref)) pending,
        count(r.id) filter(where r.status='waitlisted' and not private.booking_review_closed(e.plan_ref)) waitlisted,
        coalesce(sum(r.party_size) filter(where r.status in ('approved','attended') and r.refund_status is distinct from 'refunded'),0) reserved,
        count(r.id) filter(where r.status='approved' and private.door_eligible(r)) check_ins,
        count(r.id) filter(where r.status='attended' and private.door_eligible(r)) checked_in
      from ev e left join public.plan_requests r on r.plan_ref=e.plan_ref group by e.plan_ref
    ), apps as (
      select count(*) filter(where a.status in ('applied','shortlisted','waitlisted')) new_apps,
        count(*) filter(where a.status in ('call_scheduled','trial')) calls
      from public.host_applications a where a.city_slug=any(cities)
    ), upcoming as (
      select e.plan_ref,e.title,e.city_slug,e.starts_at,e.ends_at,e.seats,c.pending,c.waitlisted,c.reserved
      from ev e join counts c using(plan_ref) order by e.starts_at,e.plan_ref limit 20
    ), activity as (
      select l.at,cp.city_slug,cp.title,
        case l.action when 'approved' then 'Seat approved' when 'declined' then 'Seat declined'
          when 'waitlisted' then 'Seat waitlisted' when 'attended' then 'Guest checked in'
          when 'cohost_check_in' then 'Guest checked in' when 'host_cancel_booking' then 'Booking cancelled'
          when 'cancelled' then 'Booking cancelled' else 'Seat request updated' end as action,
        l.id::text as ref
      from public.audit_log l join public.plan_requests r on l.entity_id=r.id::text
      join public.custom_plans cp on cp.plan_ref=r.plan_ref
      where l.entity='seat_request' and l.action in ('approved','declined','waitlisted','attended','cohost_check_in','host_cancel_booking','cancelled','pending')
        and l.at>=now()-interval '30 days' and cp.city_slug=any(cities)
      union all
      select a.updated_at,a.city_slug,'Host application',
        case a.status when 'applied' then 'Application received or reopened' when 'call_scheduled' then 'Call scheduled'
          when 'approved' then 'Host approved' when 'rejected' then 'Application rejected'
          when 'withdrawn' then 'Application withdrawn' else 'Application updated' end,
        'app-'||a.id::text
      from public.host_applications a where a.city_slug=any(cities) and a.updated_at>=now()-interval '30 days'
    ), recent as (select * from activity order by at desc,ref limit 20),
    sent as (
      select id,city_slug,category,message,created_at from private.city_admin_escalations
      where user_id=private.current_user_id() and city_slug=any(cities) order by created_at desc,id desc limit 10
    )
    select jsonb_build_object(
      'pending',coalesce((select sum(pending) from counts),0),
      'waitlisted',coalesce((select sum(waitlisted) from counts),0),
      'host_applications',(select new_apps from apps),'host_calls',(select calls from apps),
      'check_ins_today',coalesce((select sum(c.check_ins) from ev e join counts c using(plan_ref)
        where e.starts_on<=today and (coalesce(e.ends_at,e.starts_at) at time zone 'Asia/Kolkata')::date>=today),0),
      'checked_in_today',coalesce((select count(*) from public.plan_requests r join public.custom_plans c on c.plan_ref=r.plan_ref
        where c.city_slug=any(cities) and r.status='attended' and (r.checked_in_at at time zone 'Asia/Kolkata')::date=today),0),
      'upcoming_total',(select count(*) from ev),
      'upcoming',coalesce((select jsonb_agg(to_jsonb(u) order by starts_at,plan_ref) from upcoming u),'[]'::jsonb),
      'activity',coalesce((select jsonb_agg(to_jsonb(a)-'ref' order by at desc,ref) from recent a),'[]'::jsonb),
      'escalations',coalesce((select jsonb_agg(to_jsonb(s) order by created_at desc,id desc) from sent s),'[]'::jsonb)
    )
  );
end $$;
revoke all on function public.city_admin_operations(text) from public,anon,authenticated;
grant execute on function public.city_admin_operations(text) to authenticated;

-- Atomically persist and notify existing eligible main administrators. A retry
-- within 10 minutes returns the same record instead of creating another alert.
create function public.city_admin_escalate(p_city text,p_category text,p_message text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=private.current_user_id(); msg text:=btrim(coalesce(p_message,'')); row_id bigint; recipient uuid; recipients uuid[]; city_label text;
begin
  if me is null or not exists(select 1 from private.city_operations_cities() c where c=p_city) then
    raise exception 'Assigned city admin access required' using errcode='42501';
  end if;
  if p_category is null or p_category not in ('booking','event','host','check-in','other') or char_length(msg) not between 10 and 500 then
    raise exception 'Select a category and enter 10–500 characters' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('city-escalation:'||me::text,0));
  select id into row_id from private.city_admin_escalations
    where user_id=me and city_slug=p_city and category=p_category and message=msg and created_at>now()-interval '10 minutes'
    order by created_at desc limit 1;
  if found then return jsonb_build_object('id',row_id,'duplicate',true); end if;
  if (select count(*) from private.city_admin_escalations where user_id=me and created_at>now()-interval '1 hour')>=5 then
    raise exception 'Too many escalations. Try again later.' using errcode='22023';
  end if;
  select array_agg(i) into recipients from private.main_admin_ids() i;
  if coalesce(cardinality(recipients),0)=0 then raise exception 'No main admin recipient is available. Try again later.'; end if;
  select name into city_label from public.cities where slug=p_city;
  insert into private.city_admin_escalations(user_id,city_slug,category,message)
    values(me,p_city,p_category,msg) returning id into row_id;
  foreach recipient in array recipients loop
    perform private.notify(recipient,'city_admin_escalation','City escalation · '||city_label,
      '#'||row_id::text||' · '||p_category||': '||msg,
      '/admin/?tab='||case p_category when 'booking' then 'requests' when 'event' then 'events' when 'host' then 'hosts' when 'check-in' then 'door' else 'dashboard' end);
  end loop;
  return jsonb_build_object('id',row_id,'duplicate',false);
end $$;
revoke all on function public.city_admin_escalate(text,text,text) from public,anon,authenticated;
grant execute on function public.city_admin_escalate(text,text,text) to authenticated;
