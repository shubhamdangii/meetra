-- Serialize allocations per event before counting seats. Updating the lock row also
-- forces an older repeatable-read snapshot to retry instead of using stale counts.
create table private.event_seat_locks (plan_ref text primary key);
revoke all on private.event_seat_locks from public, anon, authenticated;

create function private.lock_event_seats(ref text, wait_for_lock boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  -- The RPC and bulk fill lock before picking a request. A direct row writer
  -- already holds its row, so it must not wait behind a FIFO rebalance.
  if wait_for_lock then
    perform pg_advisory_xact_lock(hashtext('plan:' || ref));
  elsif not pg_try_advisory_xact_lock(hashtext('plan:' || ref)) then
    raise exception 'Seat availability is changing. Refresh and try again.' using errcode = '40001';
  end if;
  insert into private.event_seat_locks (plan_ref) values (ref)
  on conflict (plan_ref) do update set plan_ref = excluded.plan_ref;
end $$;

create function private.confirmed_event_seats(ref text) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(r.party_size), 0)::integer from public.plan_requests r
  where r.plan_ref = ref and r.status in ('approved', 'attended')
$$;

create function private.guard_event_seat_allocation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  extra integer;
  available integer;
begin
  if tg_op = 'DELETE' then
    perform private.lock_event_seats(old.plan_ref, false); return old;
  end if;
  perform private.lock_event_seats(new.plan_ref, false);
  if new.status not in ('approved', 'attended') then return new; end if;
  extra := new.party_size;
  if tg_op = 'UPDATE' and old.status in ('approved', 'attended') then
    extra := extra - old.party_size;
  end if;
  if extra <= 0 then return new; end if;
  select p.seats - private.confirmed_event_seats(new.plan_ref) into available
    from public.custom_plans p where p.plan_ref = new.plan_ref;
  if not found then
    raise exception 'This event needs a saved seat capacity before approval.' using errcode = '23514';
  end if;
  if extra > available then
    raise exception 'Event capacity reached: % available, % additional seats requested.',
      greatest(0, available), extra using errcode = '23514';
  end if;
  return new;
end $$;

create trigger guard_event_seat_allocation before insert or delete or update of status, party_size
on public.plan_requests for each row execute function private.guard_event_seat_allocation();

create function private.guard_event_capacity_reduction() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_event_seats(new.plan_ref, false);
  if new.seats < private.confirmed_event_seats(new.plan_ref) then
    raise exception 'Capacity must cover all confirmed and checked-in guests.' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger guard_event_capacity_reduction before update of seats on public.custom_plans
for each row when (new.seats < old.seats) execute function private.guard_event_capacity_reduction();

-- The normal admin path locks the event before any request row, including those
-- the existing FIFO queue may move after an approval.
create function public.admin_approve_seat_request(
  p_id bigint, p_ref text, p_expected_status text, p_party_size integer
) returns table(outcome text, available_seats integer)
language plpgsql security definer set search_path = '' as $$
declare
  r public.plan_requests%rowtype;
  available integer;
begin
  if private.can_manage_plan(p_ref) is not true then
    raise exception 'Team access required for this event.' using errcode = '42501';
  end if;
  perform private.lock_event_seats(p_ref, true);
  select * into r from public.plan_requests where id = p_id and plan_ref = p_ref for update;
  if not found or r.party_size is distinct from p_party_size or r.auto_closed_at is not null
     or r.status not in ('pending', 'waitlisted', 'declined') then
    return query select 'stale'::text, null::integer; return;
  end if;
  if private.plan_started(p_ref) then
    raise exception 'This event has already started.' using errcode = '23514';
  end if;
  select greatest(0, p.seats - private.confirmed_event_seats(p_ref)) into available
    from public.custom_plans p where p.plan_ref = p_ref;
  if not found then
    raise exception 'This event needs a saved seat capacity before approval.' using errcode = '23514';
  end if;
  if r.status is distinct from p_expected_status then
    if p_expected_status = 'pending' and r.status = 'waitlisted' and available < r.party_size then
      return query select 'waitlisted'::text, available;
    else
      return query select 'stale'::text, null::integer;
    end if;
    return;
  end if;
  if r.party_size > available then
    if r.status <> 'waitlisted' then
      update public.plan_requests set status = 'waitlisted' where id = r.id;
    end if;
    return query select 'waitlisted'::text, available;
  else
    update public.plan_requests set status = 'approved' where id = r.id;
    return query select 'approved'::text, available - r.party_size;
  end if;
end $$;

revoke all on function private.lock_event_seats(text,boolean), private.confirmed_event_seats(text),
  private.guard_event_seat_allocation(), private.guard_event_capacity_reduction() from public, anon, authenticated;
revoke all on function public.admin_approve_seat_request(bigint,text,text,integer) from public, anon;
grant execute on function public.admin_approve_seat_request(bigint,text,text,integer) to authenticated;
