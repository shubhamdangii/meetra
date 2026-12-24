-- Preserve all existing requests, receipts and refunds. No data rows are changed.
-- An active BollyTech attempt is neither declined nor cancelled.
begin;
set local lock_timeout='5s';

drop index public.plan_requests_bollytech_one_open;
create unique index plan_requests_bollytech_one_open on public.plan_requests(plan_ref,user_id)
 where plan_ref='x1139-bhilwara-20261226' and status not in ('cancelled','declined');

-- Evaluate the booking's member, not the person performing an admin action.
-- Role membership is independent of the admin's current MFA session.
create function private.guard_guest_booking_eligibility() returns trigger
language plpgsql security definer set search_path='' as $$
declare new_attempt boolean;
begin
 if tg_op='INSERT' then
   new_attempt:=true;
 else
   -- Closed BollyTech attempts keep their original IDs, pass and status.
   if old.plan_ref='x1139-bhilwara-20261226' and old.status in ('cancelled','declined')
      and (new.status is distinct from old.status
        or new.party_size is distinct from old.party_size
        or new.bollytech_pass_size is distinct from old.bollytech_pass_size
        or new.user_id is distinct from old.user_id or new.plan_ref is distinct from old.plan_ref) then
     raise exception 'This booking is closed. Start a new booking for this event instead.' using errcode='42501';
   end if;
   new_attempt:=new.user_id is distinct from old.user_id or new.plan_ref is distinct from old.plan_ref
     or (old.status in ('cancelled','declined') and new.status not in ('cancelled','declined'));
 end if;
 if new_attempt and (exists(select 1 from public.city_admins ca where ca.user_id=new.user_id)
   or exists(select 1 from public.users u join auth.users a on a.id=u.auth_id
     join public.main_admin_emails m on m.email=lower(a.email)
     where u.id=new.user_id and a.email_confirmed_at is not null)) then
   raise exception 'Admin accounts cannot join events as guests. Use Admin Desk.' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function private.guard_guest_booking_eligibility() from public,anon,authenticated;
create trigger a0_guard_guest_booking_eligibility
 before insert or update of status,party_size,bollytech_pass_size,user_id,plan_ref on public.plan_requests
 for each row execute function private.guard_guest_booking_eligibility();
commit;
