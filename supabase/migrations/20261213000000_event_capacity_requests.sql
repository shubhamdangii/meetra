-- Dedicated capacity changes: only the assigned active host can request,
-- only a main admin can approve or increase, and the existing event workflow
-- records the actual change and rebalances the FIFO waitlist.
create table public.event_capacity_requests (
  id bigint generated always as identity primary key,
  plan_ref text not null,
  host_id bigint not null references public.host_profiles(id),
  previous_capacity integer not null check (previous_capacity between 2 and 499),
  requested_capacity integer not null check (requested_capacity > previous_capacity and requested_capacity <= 500),
  reason text not null check (char_length(reason) between 3 and 500),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.users(id),
  decision_note text
);
alter table public.event_capacity_requests enable row level security;
revoke all on public.event_capacity_requests from public,anon,authenticated;
create unique index event_capacity_one_pending on public.event_capacity_requests(plan_ref) where status='pending';

create function public.request_event_capacity(p_ref text,p_expected integer,p_capacity integer,p_reason text)
returns bigint language plpgsql security definer set search_path='' as $$
declare e public.custom_plans; h bigint; result bigint;
begin
  h:=private.my_host_id();
  if h is null then raise exception 'Active host required' using errcode='42501'; end if;
  if not exists (select 1 from public.custom_plans where plan_ref=p_ref and host_id=h) then raise exception 'Assigned host required' using errcode='42501'; end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for update;
  if not found or e.host_id is distinct from h or private.my_host_id() is distinct from h then raise exception 'Assigned host required' using errcode='42501'; end if;
  if e.is_active is not true or e.status<>'approved' or e.deleted_at is not null or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) then
    raise exception 'Booking review is closed';
  end if;
  if e.seats is distinct from p_expected then raise exception 'Capacity changed. Refresh and try again.'; end if;
  if p_capacity is null or p_capacity<=e.seats or p_capacity>500 then raise exception 'New capacity must be higher and at most 500'; end if;
  if coalesce(char_length(trim(p_reason)),0)<3 or char_length(trim(p_reason))>500 then raise exception 'Enter a reason (3 to 500 characters)'; end if;
  insert into public.event_capacity_requests(plan_ref,host_id,previous_capacity,requested_capacity,reason)
    values(p_ref,h,e.seats,p_capacity,trim(p_reason)) returning id into result;
  return result;
end $$;

create function public.list_event_capacity_requests(p_ref text default null)
returns table(id bigint,plan_ref text,event_title text,host_name text,previous_capacity integer,requested_capacity integer,reason text,status text,created_at timestamptz,decision_note text,current_capacity integer)
language sql stable security definer set search_path='' as $$
  select r.id,r.plan_ref,e.title,h.name,r.previous_capacity,r.requested_capacity,r.reason,r.status,r.created_at,r.decision_note,e.seats
  from public.event_capacity_requests r
  join public.custom_plans e on e.plan_ref=r.plan_ref
  join public.host_profiles h on h.id=r.host_id
  where (p_ref is null or r.plan_ref=p_ref)
    and (private.is_admin() is true or (r.host_id=private.my_host_id() and e.host_id=r.host_id))
  order by (r.status='pending') desc,r.created_at desc,r.id desc limit 100
$$;

create function public.admin_increase_event_capacity(p_ref text,p_expected integer,p_capacity integer,p_note text,p_request_id bigint default null)
returns text language plpgsql security definer set search_path='' as $$
declare e public.custom_plans; r public.event_capacity_requests; result text;
begin
  if private.is_admin() is not true then raise exception 'Main admin required' using errcode='42501'; end if;
  if not exists (select 1 from public.custom_plans where plan_ref=p_ref) then raise exception 'Event not found'; end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for update;
  if not found or e.is_active is not true or e.status<>'approved' or e.deleted_at is not null or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) then
    raise exception 'Booking review is closed';
  end if;
  if e.seats is distinct from p_expected then raise exception 'Capacity changed. Refresh and try again.'; end if;
  if p_capacity is null or p_capacity<=e.seats or p_capacity>500 then raise exception 'New capacity must be higher and at most 500'; end if;
  if coalesce(char_length(trim(p_note)),0)<3 or char_length(trim(p_note))>500 then raise exception 'Enter a reason (3 to 500 characters)'; end if;
  if p_request_id is not null then
    select * into r from public.event_capacity_requests where id=p_request_id and plan_ref=p_ref for update;
    if not found or r.status<>'pending' or r.host_id is distinct from e.host_id or r.previous_capacity<>p_expected or r.requested_capacity<>p_capacity then
      raise exception 'Request is no longer current. Refresh or reject it and ask the host to resubmit.';
    end if;
  end if;
  result:=public.admin_submit_request('event','update',e.id,jsonb_build_object('seats',p_capacity),trim(p_note));
  if p_request_id is not null then
    update public.event_capacity_requests set status='approved',decided_at=now(),decided_by=private.current_user_id(),decision_note=trim(p_note) where id=p_request_id;
  end if;
  return result;
end $$;

create function public.admin_reject_event_capacity(p_id bigint,p_note text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if private.is_admin() is not true then raise exception 'Main admin required' using errcode='42501'; end if;
  if coalesce(char_length(trim(p_note)),0)<3 or char_length(trim(p_note))>500 then raise exception 'Enter a reason (3 to 500 characters)'; end if;
  update public.event_capacity_requests set status='rejected',decided_at=now(),decided_by=private.current_user_id(),decision_note=trim(p_note) where id=p_id and status='pending';
  if not found then raise exception 'Request no longer pending'; end if;
end $$;

revoke all on function public.request_event_capacity(text,integer,integer,text),public.list_event_capacity_requests(text),public.admin_increase_event_capacity(text,integer,integer,text,bigint),public.admin_reject_event_capacity(bigint,text) from public,anon;
grant execute on function public.request_event_capacity(text,integer,integer,text),public.list_event_capacity_requests(text),public.admin_increase_event_capacity(text,integer,integer,text,bigint),public.admin_reject_event_capacity(bigint,text) to authenticated;
