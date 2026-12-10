-- Keep a stale seat queue from confirming guests after an event is cancelled.
create or replace function private.audit_host_before_approval()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  event_plan public.custom_plans%rowtype;
begin
  if new.status is distinct from 'approved' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status in ('approved', 'attended') then
    return new; -- Allow updates to existing confirmations and check-in undo.
  end if;

  select * into event_plan
  from public.custom_plans
  where plan_ref = new.plan_ref
  for share;
  if not found then
    return new;
  end if;
  if event_plan.status is distinct from 'approved' or event_plan.deleted_at is not null then
    raise exception 'Only published meetups can confirm seats. Refresh the event and try again.'
      using errcode = 'check_violation';
  end if;
  if event_plan.starts_at > now() and not exists (
    select 1 from public.host_profiles h
    where h.id = event_plan.host_id and h.status = 'active' and h.deleted_at is null
  ) then
    raise exception 'Assign an active host before confirming a seat' using errcode = 'check_violation';
  end if;
  return new;
end $$;
