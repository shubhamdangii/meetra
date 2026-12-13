-- Gate only new member-created requests and re-requests after cancellation.
-- Existing records, approvals, payments, cancellations and service jobs remain unchanged.
create or replace function private.guard_booking_contact()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.user_id is distinct from private.current_user_id() then
    return new;
  end if;
  if new.status not in ('pending', 'waitlisted') then return new; end if;
  if tg_op = 'UPDATE' then
    if old.status <> 'cancelled' then return new; end if;
  end if;
  if not exists (
    select 1 from public.user_private p
    where p.user_id = new.user_id
      and p.phone ~ '^\+91[6-9][0-9]{9}$'
      and p.email is not null
      and p.email_verified_at is not null
  ) then
    raise exception 'Add a valid WhatsApp number and verify your email before requesting a seat.' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.guard_booking_contact() from public, anon, authenticated;
drop trigger if exists zz_booking_contact on public.plan_requests;
create trigger zz_booking_contact before insert or update of status on public.plan_requests
for each row execute function private.guard_booking_contact();
