-- Live capacity/booking window, restricted to the assigned host or event's team.
create function public.seat_review_availability(p_ref text)
returns table(capacity integer, available_seats integer, review_open boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not (coalesce(private.can_manage_plan(p_ref),false) or coalesce(private.is_plan_host(p_ref),false)) then
    raise exception 'Event team only' using errcode='42501';
  end if;
  return query select e.seats::integer, greatest(0,e.seats-private.confirmed_event_seats(p_ref)),
    e.status='approved' and e.is_active and e.deleted_at is null
      and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
  from public.custom_plans e where e.plan_ref=p_ref;
end $$;

-- Retaining a waitlisted request is deliberately a no-op: don't reset FIFO,
-- invalidate an offer, trigger email or modify the request's decision timestamp.
create function public.review_event_seat_request(p_id bigint,p_ref text,p_expected_status text,
  p_party_size integer,p_decision text,p_reason text default null)
returns table(outcome text,available_seats integer)
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
  is_admin boolean; available integer;
begin
  if not (coalesce(private.can_manage_plan(p_ref),false) or coalesce(private.is_plan_host(p_ref),false)) then
    raise exception 'Event team only' using errcode='42501';
  end if;
  perform private.lock_event_seats(p_ref,true);
  select * into e from public.custom_plans where plan_ref=p_ref for share;
  is_admin:=coalesce(private.can_manage_plan(p_ref),false);
  if not is_admin then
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
    or (r.status in ('pending','waitlisted','declined') and now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)) then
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

-- Guard old clients and direct admin writes too. Existing confirmed seats and
-- check-in/undo are unaffected, as are cancellations/refunds.
create function private.guard_waitlist_review() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status='approved' and old.status in ('pending','waitlisted','declined') then
    if exists(select 1 from public.custom_plans e where e.plan_ref=new.plan_ref
       and now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)) then
      raise exception 'Booking review is closed' using errcode='23514';
    end if;
    if old.status='waitlisted' then
      raise exception 'This request must move to pending through the waiting list first' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
create trigger guard_waitlist_review before update of status on public.plan_requests
for each row execute function private.guard_waitlist_review();

revoke all on function private.guard_waitlist_review() from public,anon,authenticated;
revoke all on function public.seat_review_availability(text),public.review_event_seat_request(bigint,text,text,integer,text,text) from public,anon;
grant execute on function public.seat_review_availability(text),public.review_event_seat_request(bigint,text,text,integer,text,text) to authenticated;

-- Re-run the existing FIFO queue when an approved capacity change opens seats.
create function private.rebalance_on_capacity_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.lock_event_seats(new.plan_ref,false);
  if new.is_active and new.status='approved' and new.deleted_at is null
    and now()<least(coalesce(new.booking_closes_at,new.starts_at),new.starts_at) then
    perform private.rebalance_waitlist(new.plan_ref);
  end if;
  return new;
end $$;
create trigger rebalance_on_capacity_change after update of seats on public.custom_plans
for each row when (new.seats is distinct from old.seats) execute function private.rebalance_on_capacity_change();
revoke all on function private.rebalance_on_capacity_change() from public,anon,authenticated;

create or replace function private.rebalance_waitlist(p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare cap int; free int; full_now boolean := false; r record;
begin
  select seats into cap from private.plan_price(p_ref);
  if cap is null or private.plan_started(p_ref) or exists(
    select 1 from public.custom_plans e where e.plan_ref=p_ref
      and now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
  ) then return; end if;
  select cap - coalesce(sum(party_size), 0) into free from public.plan_requests where plan_ref = p_ref and status in ('approved', 'attended');
  perform set_config('meetra.queue', '1', true);
  for r in select id, party_size, status from public.plan_requests
           where plan_ref = p_ref and status in ('pending', 'waitlisted') order by created_at, id loop
    if not full_now and r.party_size <= free then
      free := free - r.party_size;
      if r.status = 'waitlisted' then update public.plan_requests set status = 'pending' where id = r.id; end if;
    else
      full_now := true;   -- strict first in, first out: once one doesn't fit, everyone after them waits too
      if r.status = 'pending' then update public.plan_requests set status = 'waitlisted' where id = r.id; end if;
    end if;
  end loop;
  perform set_config('meetra.queue', '', true);
end $$;


-- Existing expiry job now closes unresolved requests at the booking cutoff.
-- Lock per event before touching requests; a concurrent review can finish and
-- the job will retry on its next run rather than contend for its request rows.
create or replace function private.expire_requests()
returns int language plpgsql security definer set search_path='' as $$
declare ref text; n int:=0; changed int;
begin
  for ref in select distinct r.plan_ref from public.plan_requests r
    left join public.custom_plans e on e.plan_ref=r.plan_ref
    where r.status in ('pending','waitlisted') and
      (private.plan_started(r.plan_ref) or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at))
  loop
    if not pg_try_advisory_xact_lock(hashtext('plan:'||ref)) then continue; end if;
    update public.plan_requests r set status='declined',auto_closed_at=now()
      where r.plan_ref=ref and r.status in ('pending','waitlisted') and
       (private.plan_started(ref) or exists(select 1 from public.custom_plans e where e.plan_ref=ref
          and now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)));
    get diagnostics changed=row_count;
    n:=n+changed;
  end loop;
  return n;
end $$;
revoke all on function private.expire_requests() from public,anon,authenticated;
