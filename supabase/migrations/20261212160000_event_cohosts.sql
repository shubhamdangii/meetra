-- Delegation does not grant ownership, admin privileges, or direct table access.
begin;
set local lock_timeout = '3s';

create table private.event_cohosts (
  plan_ref text not null,
  owner_host_id bigint not null references public.host_profiles(id) on delete cascade,
  cohost_id bigint not null references public.host_profiles(id) on delete cascade,
  role text not null check (role in ('door','guests')),
  primary key (plan_ref, cohost_id),
  check (owner_host_id <> cohost_id)
);
create index event_cohosts_by_host on private.event_cohosts(cohost_id);
alter table private.event_cohosts enable row level security;
revoke all on private.event_cohosts from public, anon, authenticated;

create function private.event_cohosts_active(p_ref text,p_cohost bigint)
returns table(plan_ref text, cohost_id bigint, role text)
language sql stable security definer set search_path='' as $$
  select a.plan_ref, a.cohost_id, a.role
  from private.event_cohosts a
  join public.custom_plans e on e.plan_ref=a.plan_ref and e.host_id=a.owner_host_id
  join public.host_profiles h on h.id=a.owner_host_id and h.status='active' and h.deleted_at is null
  join public.users u on u.id=h.user_id and not u.is_banned
  join public.host_profiles c on c.id=a.cohost_id and c.status='active' and c.deleted_at is null
  join public.users cu on cu.id=c.user_id and not cu.is_banned
  where (p_ref is null or a.plan_ref=p_ref) and (p_cohost is null or a.cohost_id=p_cohost)
    and e.status='approved' and e.is_active and e.deleted_at is null
    and now()<coalesce(e.ends_at,e.starts_at+interval '3 hours')
$$;

create function private.can_cohost(p_ref text,p_role text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.event_cohosts_active(p_ref,private.my_host_id()) a
    where a.plan_ref=p_ref and a.role=p_role and a.cohost_id=private.my_host_id())
$$;
revoke all on function private.event_cohosts_active(text,bigint), private.can_cohost(text,text) from public,anon,authenticated;

create function public.event_cohost_list(p_ref text)
returns table(cohost_id bigint,name text,role text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_plan_host(p_ref) then raise exception 'Event owner only' using errcode='42501'; end if;
  return query select a.cohost_id,h.name,a.role from private.event_cohosts_active(p_ref,null) a
    join public.host_profiles h on h.id=a.cohost_id where a.plan_ref=p_ref order by h.name,h.id;
end $$;

create function public.my_shared_host_events()
returns table(id bigint,plan_ref text,title text,starts_at timestamptz,ends_at timestamptz,
  status text,confirmed integer,attended integer,pending integer,seats integer,role text)
language sql stable security definer set search_path='' as $$
  select e.id,e.plan_ref,e.title,e.starts_at,e.ends_at,e.status,0,0,0,e.seats::integer,a.role
  from private.event_cohosts_active(null,private.my_host_id()) a join public.custom_plans e on e.plan_ref=a.plan_ref
  where a.cohost_id=private.my_host_id()
  order by e.starts_at,e.id
$$;

-- A new primary host must explicitly re-share access. Old grants never revive.
create function private.clear_event_cohosts() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from private.event_cohosts where plan_ref=old.plan_ref;
  return new;
end $$;
revoke all on function private.clear_event_cohosts() from public,anon,authenticated;
create trigger clear_event_cohosts after update of host_id, status, deleted_at, is_active, plan_ref on public.custom_plans
for each row when (old.host_id is distinct from new.host_id or old.status is distinct from new.status or old.deleted_at is distinct from new.deleted_at
  or old.is_active is distinct from new.is_active or old.plan_ref is distinct from new.plan_ref)
execute function private.clear_event_cohosts();
create trigger delete_event_cohosts after delete on public.custom_plans
for each row execute function private.clear_event_cohosts();

create function public.set_event_cohost(p_ref text,p_cohost_id bigint,p_role text)
returns void
language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; owner_id bigint;
begin
  owner_id:=private.my_host_id();
  select * into e from public.custom_plans where plan_ref=p_ref and host_id=owner_id and deleted_at is null for update;
  if not found then
    raise exception 'Event owner only' using errcode='42501';
  end if;
  perform 1 from public.host_profiles h join public.users u on u.id=h.user_id
    where h.id=owner_id and u.auth_id=auth.uid() and not u.is_banned
      and h.status='active' and h.deleted_at is null for share of h,u;
  if not found then raise exception 'Event owner only' using errcode='42501'; end if;
  if p_role is null then
    delete from private.event_cohosts where plan_ref=p_ref and cohost_id=p_cohost_id and owner_host_id=owner_id;
    if not found then return; end if;
  else
    if p_role not in ('door','guests') or p_cohost_id=owner_id or e.status<>'approved' or not e.is_active
       or now()>=coalesce(e.ends_at,e.starts_at+interval '3 hours') then
      raise exception 'Choose a co-host role for a live event' using errcode='22023';
    end if;
    perform 1 from public.host_profiles h join public.users u on u.id=h.user_id
      where h.id=p_cohost_id and h.status='active' and h.deleted_at is null and not u.is_banned;
    if not found then raise exception 'Choose an active host' using errcode='22023'; end if;
    insert into private.event_cohosts(plan_ref,owner_host_id,cohost_id,role) values(p_ref,owner_id,p_cohost_id,p_role)
    on conflict (plan_ref,cohost_id) do update set owner_host_id=excluded.owner_host_id,role=excluded.role;
  end if;
  perform private.log(case when p_role is null then 'remove_cohost' else 'set_cohost' end,'custom_plan',e.id::text,
    'Event co-host access updated',jsonb_build_object('cohost_id',p_cohost_id,'role',p_role));
end $$;
revoke all on function public.event_cohost_list(text), public.my_shared_host_events(), public.set_event_cohost(text,bigint,text) from public,anon;
grant execute on function public.event_cohost_list(text), public.my_shared_host_events(), public.set_event_cohost(text,bigint,text) to authenticated;

-- Extend only the guest review and door entry points for each role.

create or replace function private.plan_request_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare team boolean := auth.uid() is null or private.can_manage_plan(new.plan_ref)
  or coalesce(current_setting('meetra.queue', true), '') = '1'   -- the FIFO queue (private.rebalance_waitlist) moves requests
  or (tg_op = 'UPDATE' and (private.is_plan_host(new.plan_ref) or private.can_cohost(new.plan_ref,'guests'))
      and coalesce(current_setting('meetra.host_review', true),'') = new.id::text
      and old.status in ('pending','waitlisted') and new.status in ('approved','declined','waitlisted')
      and new.user_id <> private.current_user_id())
  or (coalesce(current_setting('meetra.door', true), '') = '1' and tg_op = 'UPDATE' and (private.is_plan_host(new.plan_ref) or private.can_cohost(new.plan_ref,'door'))
      and old.status in ('approved', 'attended') and new.status in ('approved', 'attended'));
begin
  if not team then
    if tg_op = 'INSERT' then
      if new.status not in ('pending', 'waitlisted') or new.decided_at is not null then
        raise exception 'New requests must be pending or on the waiting list' using errcode = 'check_violation';
      end if;
    else
      if new.plan_ref <> old.plan_ref or new.user_id <> old.user_id or new.decided_at is distinct from old.decided_at then
        raise exception 'You can only cancel or re-send your own request' using errcode = 'insufficient_privilege';
      end if;
      if new.status <> old.status
         and not (new.status = 'cancelled'
                  or (old.status = 'cancelled' and new.status in ('pending', 'waitlisted'))) then
        raise exception 'Only the minglos team can approve or decline' using errcode = 'insufficient_privilege';
      end if;
      if old.status = 'attended' then
        raise exception 'This plan is already checked in' using errcode = 'insufficient_privilege';
      end if;
    end if;
  elsif tg_op = 'UPDATE' and new.plan_ref <> old.plan_ref then
    raise exception 'A request cannot move to another plan' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE' and new.status <> old.status and new.status in ('approved', 'declined', 'waitlisted') and team
     and not (old.status = 'attended' and new.status = 'approved') then
    new.decided_at := now();
  end if;
  return new;
end $function$;

create or replace function public.host_review_seat_request(p_id bigint, p_ref text,
  p_expected_status text, p_party_size integer, p_decision text)
returns table(outcome text, available_seats integer)
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  available integer; target text; previous text;
begin
  if not (private.is_plan_host(p_ref) or private.can_cohost(p_ref,'guests')) then raise exception 'Assigned host only' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('approved','declined') then
    raise exception 'Invalid decision' using errcode='22023';
  end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  if not found or e.deleted_at is not null or e.status <> 'approved' or not e.is_active then
    raise exception 'Event is not available' using errcode='42501';
  end if;
  if not private.can_cohost(p_ref,'guests') then
    perform 1 from public.host_profiles h join public.users u on u.id=h.user_id
      where h.id=e.host_id and u.auth_id=auth.uid() and not u.is_banned
      and h.status='active' and h.deleted_at is null for share of h,u;
    if not found then raise exception 'Assigned host only' using errcode='42501'; end if;
  end if;
  select * into r from public.plan_requests where id=p_id and plan_ref=p_ref for update;
  if not found or r.user_id=private.current_user_id() or r.auto_closed_at is not null
    or r.status not in ('pending','waitlisted') or r.status is distinct from p_expected_status
    or r.party_size is distinct from p_party_size then
    return query select 'stale'::text,null::integer; return;
  end if;
  if private.booking_review_closed(p_ref) then raise exception 'The booking window has closed' using errcode='23514'; end if;
  available := greatest(0,e.seats-private.confirmed_event_seats(p_ref));
  target := case when p_decision='approved' and r.party_size>available then 'waitlisted' else p_decision end;
  if target is distinct from r.status then
    previous := current_setting('meetra.host_review',true);
    perform set_config('meetra.host_review',r.id::text,true);
    update public.plan_requests set status=target where id=r.id;
    perform set_config('meetra.host_review',coalesce(previous,''),true);
    if not private.can_manage_plan(p_ref) then
      perform private.log(target,'seat_request',r.id::text,
        'Host seat decision #'||r.id||': '||r.status||' → '||target,
        jsonb_build_object('plan_ref',p_ref,'host_id',e.host_id,'actor_role',case when private.can_cohost(p_ref,'guests') then 'cohost' else 'host' end));
    end if;
  end if;
  return query select target, case when target='approved' then available-r.party_size else available end;
end $$;

create or replace function public.host_seat_requests(p_plan_ref text)
returns table(request_id bigint, display_name text, full_name text, status text,
  party_size smallint, icebreaker text, requested_at timestamptz, decided_at timestamptz,
  expired boolean, paid boolean, refund_status text, response text, can_review boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not (private.is_plan_host(p_plan_ref) or private.can_cohost(p_plan_ref,'guests')) then raise exception 'Assigned host only' using errcode='42501'; end if;
  return query select r.id,u.display_name,case when r.status in ('approved','attended') then p.full_name else null end,r.status,coalesce(ac.party_size,r.party_size),r.icebreaker,r.created_at,r.decided_at,
    r.auto_closed_at is not null,r.paid_at is not null,r.refund_status,
    case when r.status='cancelled' and ac.request_id is not null then 'cancelled'
         when pilot.plan_ref is not null and r.status in ('approved','attended') then
           case when r.reconfirmed_at is not null then 'going' else 'no_reply' end
         else null end,
    (r.status in ('pending','waitlisted') and r.auto_closed_at is null and r.user_id<>private.current_user_id()
      and e.status='approved' and e.is_active and not private.booking_review_closed(p_plan_ref))
  from public.plan_requests r join public.users u on u.id=r.user_id
  join public.custom_plans e on e.plan_ref=r.plan_ref
  left join public.user_private p on p.user_id=u.id
  left join private.attendance_pilot_plans pilot on pilot.plan_ref=r.plan_ref
  left join private.attendance_pilot_cancellations ac on ac.request_id=r.id
  where r.plan_ref=p_plan_ref
  order by (r.status not in ('pending','waitlisted')),r.created_at,r.id;
end $$;

create or replace function public.seat_review_availability(p_ref text)
returns table(capacity integer, available_seats integer, review_open boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not (coalesce(private.can_manage_plan(p_ref),false) or coalesce(private.is_plan_host(p_ref),false) or private.can_cohost(p_ref,'guests')) then
    raise exception 'Event team only' using errcode='42501';
  end if;
  return query select e.seats::integer, greatest(0,e.seats-private.confirmed_event_seats(p_ref)),
    e.status='approved' and e.is_active and e.deleted_at is null
      and now()<coalesce(e.booking_closes_at,e.starts_at)
  from public.custom_plans e where e.plan_ref=p_ref;
end $$;

create or replace function public.review_event_seat_request(p_id bigint,p_ref text,p_expected_status text,
  p_party_size integer,p_decision text,p_reason text default null)
returns table(outcome text,available_seats integer)
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  is_admin boolean; available integer;
begin
  if not (coalesce(private.can_manage_plan(p_ref),false) or coalesce(private.is_plan_host(p_ref),false) or private.can_cohost(p_ref,'guests')) then
    raise exception 'Event team only' using errcode='42501';
  end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  is_admin:=coalesce(private.can_manage_plan(p_ref),false);
  if not is_admin and not private.can_cohost(p_ref,'guests') then
    perform 1 from public.host_profiles h join public.users u on u.id=h.user_id
      where h.id=e.host_id and u.auth_id=auth.uid() and not u.is_banned
        and h.status='active' and h.deleted_at is null for share of h,u;
    if not found then raise exception 'Assigned host only' using errcode='42501'; end if;
  end if;
  select * into r from public.plan_requests where id=p_id and plan_ref=p_ref for update;
  if not found or r.auto_closed_at is not null or r.status is distinct from p_expected_status
    or r.party_size is distinct from p_party_size or (not is_admin and
      (r.user_id=private.current_user_id() or r.status not in ('pending','waitlisted'))) then
    return query select 'stale'::text,null::integer; return;
  end if;
  available:=greatest(0,e.seats-private.confirmed_event_seats(p_ref));
  if e.deleted_at is not null or e.status<>'approved' or not e.is_active
    or (r.status in ('pending','waitlisted','declined') and now()>=coalesce(e.booking_closes_at,e.starts_at)) then
    return query select 'closed'::text,available; return;
  end if;
  if p_decision='keep' and r.status='waitlisted' then
    return query select 'kept'::text,available; return;
  elsif p_decision='approved' then
    -- A waitlisted party must first be promoted by the FIFO queue.
    if r.status='waitlisted' then return query select 'waitlisted'::text,available; return; end if;
    if is_admin then
      return query select * from public.admin_approve_seat_request(p_id,p_ref,p_expected_status,p_party_size);
    else
      return query select * from public.host_review_seat_request(p_id,p_ref,p_expected_status,p_party_size,p_decision);
    end if;
    -- RETURN QUERY appends rows but does not exit the function.
    return;
  elsif p_decision='declined' and r.status in ('pending','waitlisted','approved') then
    if p_reason is null or p_reason not in ('guest_request','event_requirements','safety','other') then
      raise exception 'Select a decline reason' using errcode='22023';
    end if;
    if is_admin then
      update public.plan_requests set status='declined' where id=r.id;
    else
      perform * from public.host_review_seat_request(p_id,p_ref,p_expected_status,p_party_size,p_decision);
    end if;
    perform private.log('decline_reason','seat_request',r.id::text,'Booking declined',
      jsonb_build_object('plan_ref',p_ref,'reason',p_reason,'actor_role',case when is_admin then 'admin' else 'host' end));
    return query select 'declined'::text, greatest(0,e.seats-private.confirmed_event_seats(p_ref)); return;
  end if;
  return query select 'stale'::text,null::integer;
end $$;

create or replace function public.host_guest_list(p_plan_ref text)
returns table (request_id bigint, display_name text, full_name text, avatar_url text, phone text, status text, party_size smallint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_plan_host(p_plan_ref) or private.can_cohost(p_plan_ref,'door')) then raise exception 'Only the host of this plan can see its guests' using errcode = 'insufficient_privilege'; end if;
  return query
  select r.id, u.display_name, p.full_name, u.avatar_url, case when private.is_plan_host(p_plan_ref) then p.phone else null end, r.status, r.party_size
  from public.plan_requests r join public.users u on u.id = r.user_id left join public.user_private p on p.user_id = u.id
  where r.plan_ref = p_plan_ref and r.status in ('approved', 'attended')
  order by r.status, u.display_name;
end $$;

create or replace function public.resolve_door_token(p_token uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select r.id from private.door_tokens t join public.plan_requests r on r.id=t.request_id
  where t.token=p_token and (private.can_manage_plan(r.plan_ref) or private.is_plan_host(r.plan_ref) or private.can_cohost(r.plan_ref,'door'))
    and private.door_eligible(r)
$$;

create or replace function public.admin_check_in(p_request_id bigint, p_plan_ref text default null, p_undo boolean default false)
returns table (request_id bigint, plan_ref text, display_name text, avatar_url text, party_size smallint,
               status text, checked_in_at timestamptz, already boolean)
language plpgsql security definer set search_path = '' as $$
declare r public.plan_requests%rowtype; was boolean; delegated_ref text;
begin
  select pr.plan_ref into delegated_ref from public.plan_requests pr where pr.id=p_request_id;
  if private.can_cohost(delegated_ref,'door') then
    perform 1 from public.custom_plans e where e.plan_ref=delegated_ref for share;
  end if;
  select * into r from public.plan_requests pr where pr.id = p_request_id for update;
  if not found then raise exception 'No pass with this number' using errcode = 'no_data_found'; end if;
  if not (coalesce(private.can_manage_plan(r.plan_ref),false) or private.is_plan_host(r.plan_ref)
      or (p_plan_ref is not null and p_plan_ref=r.plan_ref and delegated_ref=r.plan_ref and not coalesce(p_undo,false)
          and private.can_cohost(r.plan_ref,'door') and r.user_id<>private.current_user_id())) then
    raise exception 'This pass is for a plan you don''t run' using errcode = 'insufficient_privilege';
  end if;
  if p_plan_ref is not null and r.plan_ref <> p_plan_ref then
    raise exception 'This pass is for another plan (%)', r.plan_ref using errcode = 'check_violation';
  end if;
  if r.status not in ('approved', 'attended') then
    raise exception 'Not confirmed for this plan (status: %)', r.status using errcode = 'check_violation';
  end if;
  if not coalesce(p_undo,false) and not private.door_eligible(r) then
    raise exception 'Check payment and event status before admitting this guest' using errcode = 'check_violation';
  end if;
  was := r.status = 'attended';
  perform set_config('meetra.door', '1', true);
  if p_undo then
    update public.plan_requests set status = 'approved', checked_in_at = null, checked_in_by = null where id = r.id;
  elsif not was then
    update public.plan_requests set status = 'attended', checked_in_at = now(), checked_in_by = private.current_user_id() where id = r.id;
  end if;
  perform set_config('meetra.door', '', true);
  if not was and not coalesce(p_undo,false) and private.can_cohost(r.plan_ref,'door') then
    perform private.log('cohost_check_in','seat_request',r.id::text,'Co-host checked in a guest',
      jsonb_build_object('plan_ref',r.plan_ref));
  end if;
  return query
  select pr.id, pr.plan_ref, u.display_name, u.avatar_url, pr.party_size, pr.status, pr.checked_in_at, was and not p_undo
  from public.plan_requests pr join public.users u on u.id = pr.user_id where pr.id = r.id;
end $$;

commit;
