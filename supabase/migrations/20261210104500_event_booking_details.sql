-- Keep companion details on the request, under its existing member/team RLS.
alter table public.plan_requests
  add column if not exists companion_name text,
  add column if not exists companion_phone text;

grant insert (companion_name, companion_phone), update (companion_name, companion_phone)
on public.plan_requests to authenticated;

create or replace function private.validate_event_booking_details()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  answer text;
  remaining integer;
begin
  -- Existing requests can still be approved, cancelled, paid or checked in.
  if new.status not in ('pending', 'waitlisted') or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'cancelled'
    and new.party_size is not distinct from old.party_size
    and new.icebreaker is not distinct from old.icebreaker
    and new.companion_name is not distinct from old.companion_name
    and new.companion_phone is not distinct from old.companion_phone then
    return new;
  end if;

  answer := substr(new.icebreaker, strpos(new.icebreaker, E'\nA: ') + 4);
  if new.icebreaker is null or left(new.icebreaker, 3) <> 'Q: '
    or strpos(new.icebreaker, E'\nA: ') <= 3
    or answer !~ '[^[:space:]]' then
    raise exception 'Answer the event question before requesting a seat. Refresh the event page if needed.'
      using errcode = 'check_violation';
  end if;

  if new.party_size = 2 then
    if new.companion_name is null or new.companion_name !~ '[^[:space:]]'
      or char_length(new.companion_name) > 120
      or new.companion_phone is null or new.companion_phone !~ '^\+[1-9][0-9]{7,14}$' then
      raise exception 'Enter your friend’s full name and a valid mobile number. Refresh the event page if needed.'
        using errcode = 'check_violation';
    end if;
    select seats - private.confirmed_event_seats(new.plan_ref) into remaining
    from public.custom_plans where plan_ref = new.plan_ref;
    if remaining = 1 then
      raise exception 'Only one seat remains. Request a seat for yourself.'
        using errcode = 'check_violation';
    end if;
  elsif new.companion_name is not null or new.companion_phone is not null then
    raise exception 'Companion details require a two-person request.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function private.validate_event_booking_details() from public, anon, authenticated;
drop trigger if exists plan_requests_validate_booking_details on public.plan_requests;
create trigger plan_requests_validate_booking_details
before insert or update of status, party_size, icebreaker, companion_name, companion_phone
on public.plan_requests for each row execute function private.validate_event_booking_details();
