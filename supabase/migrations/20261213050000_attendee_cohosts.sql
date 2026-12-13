begin;
set local lock_timeout = '3s';

create table private.attendee_cohosts (
  request_id bigint primary key references public.plan_requests(id) on delete cascade,
  plan_ref text not null,
  owner_host_id bigint not null references public.host_profiles(id) on delete cascade,
  guest_user_id uuid not null references public.users(id) on delete cascade,
  role text not null check (role in ('door', 'guests'))
);
create index attendee_cohosts_by_guest on private.attendee_cohosts(guest_user_id, plan_ref);
create index attendee_cohosts_by_event on private.attendee_cohosts(plan_ref);
alter table private.attendee_cohosts enable row level security;
revoke all on private.attendee_cohosts from public, anon, authenticated;

-- Carry over an existing assignment only when that account also has an eligible booking.
insert into private.attendee_cohosts(request_id, plan_ref, owner_host_id, guest_user_id, role)
select r.id, r.plan_ref, e.host_id, r.user_id, a.role
from private.event_cohosts a
join public.custom_plans e on e.plan_ref=a.plan_ref and e.host_id=a.owner_host_id
join public.host_profiles h on h.id=a.cohost_id
join public.plan_requests r on r.user_id=h.user_id and r.plan_ref=e.plan_ref
where e.is_active and now()<coalesce(e.ends_at,e.starts_at+interval '3 hours')
  and private.door_eligible(r)
on conflict (request_id) do nothing;

create function private.active_attendee_cohosts(p_user uuid)
returns table(plan_ref text, role text)
language sql stable security definer set search_path='' as $$
  select a.plan_ref, a.role
  from private.attendee_cohosts a
  join public.custom_plans e on e.plan_ref=a.plan_ref and e.host_id=a.owner_host_id
  join public.host_profiles h on h.id=e.host_id and h.status='active' and h.deleted_at is null
  join public.users owner on owner.id=h.user_id and not owner.is_banned
  join public.plan_requests r on r.id=a.request_id and r.user_id=a.guest_user_id and r.plan_ref=a.plan_ref
  where a.guest_user_id=p_user and e.is_active
    and now()<coalesce(e.ends_at,e.starts_at+interval '3 hours')
    and private.door_eligible(r)
$$;
revoke all on function private.active_attendee_cohosts(uuid) from public, anon, authenticated;

-- Existing guest review and door RPCs keep their restrictions and now use the member account.
create or replace function private.can_cohost(p_ref text,p_role text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.active_attendee_cohosts(private.current_user_id()) a
    where a.plan_ref=p_ref and a.role=p_role)
$$;

create or replace function public.my_shared_host_events()
returns table(id bigint,plan_ref text,title text,starts_at timestamptz,ends_at timestamptz,
  status text,confirmed integer,attended integer,pending integer,seats integer,role text)
language sql stable security definer set search_path='' as $$
  select e.id,e.plan_ref,e.title,e.starts_at,e.ends_at,e.status,0,0,0,e.seats::integer,a.role
  from private.active_attendee_cohosts(private.current_user_id()) a
  join public.custom_plans e on e.plan_ref=a.plan_ref
  order by e.starts_at,e.id
$$;

create function public.attendee_cohost_options(p_ref text)
returns table(request_id bigint, name text, role text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_plan_host(p_ref) then raise exception 'Event owner only' using errcode='42501'; end if;
  return query
  select r.id, coalesce(nullif(btrim(u.display_name),''),'Guest'), a.role
  from public.plan_requests r
  join public.users u on u.id=r.user_id and not u.is_banned
  left join private.attendee_cohosts a on a.request_id=r.id and a.plan_ref=r.plan_ref
    and a.guest_user_id=r.user_id and a.owner_host_id=private.my_host_id()
  where r.plan_ref=p_ref and r.user_id<>private.current_user_id() and private.door_eligible(r)
  order by 2,1;
end $$;

create function public.set_attendee_cohost(p_ref text,p_request_id bigint,p_role text)
returns void
language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; r public.plan_requests%rowtype; owner_id bigint; previous_role text;
begin
  if not private.is_plan_host(p_ref) then raise exception 'Event owner only' using errcode='42501'; end if;
  perform private.lock_event_seats(p_ref,true);
  owner_id:=private.my_host_id();
  select * into e from public.custom_plans where plan_ref=p_ref and host_id=owner_id and deleted_at is null for update;
  if not found then raise exception 'Event owner only' using errcode='42501'; end if;

  if p_role is null then
    delete from private.attendee_cohosts where plan_ref=p_ref and request_id=p_request_id and owner_host_id=owner_id;
    if not found then return; end if;
  else
    if p_role not in ('door','guests') or e.status<>'approved' or not e.is_active
       or now()>=coalesce(e.ends_at,e.starts_at+interval '3 hours') then
      raise exception 'Choose a role for an active event' using errcode='22023';
    end if;
    select pr.* into r from public.plan_requests pr
    join public.users u on u.id=pr.user_id and not u.is_banned
    where pr.id=p_request_id and pr.plan_ref=p_ref and pr.user_id<>private.current_user_id()
    for share of pr;
    if not found or not coalesce(private.door_eligible(r),false) then
      raise exception 'Choose a confirmed guest for this event' using errcode='22023';
    end if;
    select a.role into previous_role from private.attendee_cohosts a where a.request_id=r.id;
    if previous_role is not distinct from p_role then return; end if;
    insert into private.attendee_cohosts(request_id,plan_ref,owner_host_id,guest_user_id,role)
    values(r.id,p_ref,owner_id,r.user_id,p_role)
    on conflict (request_id) do update set role=excluded.role, plan_ref=excluded.plan_ref,
      owner_host_id=excluded.owner_host_id, guest_user_id=excluded.guest_user_id;
    perform private.notify(r.user_id,'host_assigned','You’re a co-host for '||e.title,
      case when p_role='door' then 'Open your co-host workspace for door check-in.'
        else 'Open your co-host workspace to review guest requests.' end,'/host/shared/');
  end if;
  perform private.log(case when p_role is null then 'remove_cohost' else 'set_cohost' end,'custom_plan',e.id::text,
    'Event co-host access updated',jsonb_build_object('request_id',p_request_id,'role',p_role));
end $$;

create or replace function private.clear_event_cohosts() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from private.attendee_cohosts where plan_ref=old.plan_ref;
  delete from private.event_cohosts where plan_ref=old.plan_ref;
  return new;
end $$;

-- Losing the booking removes the assignment. Rebooking never restores it.
create function private.clear_ineligible_attendee_cohost() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.plan_ref is distinct from new.plan_ref or old.user_id is distinct from new.user_id
     or not coalesce(private.door_eligible(new),false) then
    delete from private.attendee_cohosts where request_id=new.id;
  end if;
  return new;
end $$;
revoke all on function private.clear_ineligible_attendee_cohost() from public, anon, authenticated;
create trigger clear_ineligible_attendee_cohost
after update of status, plan_ref, user_id, paid_at, refund_status on public.plan_requests
for each row execute function private.clear_ineligible_attendee_cohost();

revoke all on function public.set_event_cohost(text,bigint,text), public.event_cohost_list(text) from public, anon, authenticated;
revoke all on function public.attendee_cohost_options(text), public.set_attendee_cohost(text,bigint,text) from public, anon;
grant execute on function public.attendee_cohost_options(text), public.set_attendee_cohost(text,bigint,text) to authenticated;

commit;
