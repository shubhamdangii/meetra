-- New guest attempts only: preserve existing bookings and all payment records.
begin;
set local lock_timeout='5s';
create function private.is_assigned_event_staff(p_ref text,p_member uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.custom_plans e join public.host_profiles h on h.id=e.host_id
   where e.plan_ref=p_ref and h.user_id=p_member and h.status='active' and h.deleted_at is null)
 or exists(select 1 from private.event_cohosts_active(p_ref,null) c
   join public.host_profiles h on h.id=c.cohost_id where h.user_id=p_member)
$$;
revoke all on function private.is_assigned_event_staff(text,uuid) from public,anon,authenticated;
create function public.my_event_staff(p_ref text) returns boolean
language sql stable security definer set search_path='' as $$
 select private.is_assigned_event_staff(p_ref,private.current_user_id())
$$;
revoke all on function public.my_event_staff(text) from public,anon,authenticated;
grant execute on function public.my_event_staff(text) to authenticated;
create function private.guard_host_guest_booking() returns trigger
language plpgsql security definer set search_path='' as $$
declare new_attempt boolean;
begin
 if tg_op='INSERT' then new_attempt:=true;
 else new_attempt:=new.user_id is distinct from old.user_id or new.plan_ref is distinct from old.plan_ref
   or (old.status in ('cancelled','declined') and new.status not in ('cancelled','declined'));
 end if;
 if new_attempt and private.is_assigned_event_staff(new.plan_ref,new.user_id) then
   raise exception 'Hosts cannot book their assigned event as guests. Open Host Desk.' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function private.guard_host_guest_booking() from public,anon,authenticated;
create trigger a1_guard_host_guest_booking before insert or update of status,user_id,plan_ref
 on public.plan_requests for each row execute function private.guard_host_guest_booking();

-- Only newly approved BollyTech holds. Existing payment instructions and proof
-- remain valid; other events keep their current policy.
alter table private.manual_seat_payment_intents add column hold_expires_at timestamptz;
create function private.set_bollytech_hold_deadline() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 select least(now()+interval '60 minutes',coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
 into new.hold_expires_at
 from public.plan_requests r join public.custom_plans e on e.plan_ref=r.plan_ref
 where r.id=new.request_id and r.plan_ref='x1139-bhilwara-20261226'
   and r.status='approved' and r.paid_at is null and r.decided_at=now() and new.approval_at=now();
 return new;
end $$;
revoke all on function private.set_bollytech_hold_deadline() from public,anon,authenticated;
create trigger set_bollytech_hold_deadline before insert on private.manual_seat_payment_intents
 for each row execute function private.set_bollytech_hold_deadline();

-- Prevent late first QR presentation even between scheduled expiry runs.
-- The existing payment RPC serializes QR opening with the event seat lock.
create function private.guard_bollytech_hold_qr() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.hold_expires_at is not null and old.hold_expires_at<=now()
   and old.sent_at is null and new.sent_at is not null and old.reported_at is null
   and not exists(select 1 from private.seat_proof where request_id=old.request_id)
   and not exists(select 1 from private.manual_booking_receipts where request_id=old.request_id) then
   raise exception 'Your payment window has expired. Refresh to check whether you can rejoin.';
 end if;
 return new;
end $$;
revoke all on function private.guard_bollytech_hold_qr() from public,anon,authenticated;
create trigger guard_bollytech_hold_qr before update of sent_at on private.manual_seat_payment_intents
 for each row execute function private.guard_bollytech_hold_qr();

create function public.my_booking_hold_deadline(p_id bigint) returns timestamptz
language sql stable security definer set search_path='' as $$
 select i.hold_expires_at from private.manual_seat_payment_intents i
 join public.plan_requests r on r.id=i.request_id
 where r.id=p_id and r.user_id=private.current_user_id() and r.status='approved'
   and r.paid_at is null and i.sent_at is null and i.reported_at is null
   and not exists(select 1 from private.seat_proof where request_id=r.id)
$$;
revoke all on function public.my_booking_hold_deadline(bigint) from public,anon,authenticated;
grant execute on function public.my_booking_hold_deadline(bigint) to authenticated;

create function private.expire_bollytech_unopened_holds() returns integer
language plpgsql security definer set search_path='' as $$
declare n integer:=0; r record;
begin
 if not exists(select 1 from private.manual_seat_payment_intents i
   where i.hold_expires_at<=now() and i.sent_at is null and i.reported_at is null) then return 0; end if;
 if not pg_try_advisory_xact_lock(hashtext('plan:x1139-bhilwara-20261226')) then return 0; end if;
 perform private.lock_event_seats('x1139-bhilwara-20261226',true);
 for r in
   select p.id,p.user_id from public.plan_requests p
   join private.manual_seat_payment_intents i on i.request_id=p.id
   where p.plan_ref='x1139-bhilwara-20261226' and p.status='approved' and p.paid_at is null
     and p.refund_status is null and i.hold_expires_at<=now() and i.sent_at is null and i.reported_at is null
     and not exists(select 1 from private.seat_proof s where s.request_id=p.id)
     and not exists(select 1 from private.manual_booking_receipts m where m.request_id=p.id)
     and not exists(select 1 from public.payments pay where pay.request_id=p.id or (pay.user_id=p.user_id and pay.plan_ref=p.plan_ref))
   for update of p skip locked
 loop
   update public.plan_requests set status='cancelled',auto_closed_at=now() where id=r.id and status='approved' and paid_at is null;
   if found then
     n:=n+1;
     perform private.notify(r.user_id,'payment_review','Payment window expired','Your unpaid BollyTech seat has been released. If seats are available, you can join again from the event page.','/saved/');
   end if;
 end loop;
 return n;
end $$;
revoke all on function private.expire_bollytech_unopened_holds() from public,anon,authenticated;
select cron.schedule('minglos-bollytech-unopened-holds','* * * * *','select private.expire_bollytech_unopened_holds()');
commit;
