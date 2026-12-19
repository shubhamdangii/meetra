alter table public.custom_plans add column if not exists payment_mode text not null default 'online' check (payment_mode in ('online','whatsapp'));
create table if not exists private.manual_booking_receipts (
 request_id bigint primary key references public.plan_requests(id),
 amount integer not null check(amount>0),
 upi_reference text not null unique,
 recorded_by uuid not null,
 recorded_at timestamptz not null default now()
);
alter table private.manual_booking_receipts enable row level security;
revoke all on private.manual_booking_receipts from public,anon,authenticated;

create or replace function public.admin_record_whatsapp_payment(p_id bigint,p_ref text,p_upi_reference text)
returns void language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; r public.plan_requests%rowtype; ref text := upper(trim(p_upi_reference)); total integer;
begin
 if auth.uid() is null or not coalesce(private.can_manage_plan(p_ref),false) then raise exception 'Verified event admin only' using errcode='42501'; end if;
 if ref is null or ref !~ '^[A-Z0-9]{10,32}$' then raise exception 'Enter the actual UPI transaction reference (10–32 letters/numbers)'; end if;
 perform private.lock_event_seats(p_ref,true);
 select * into e from public.custom_plans where plan_ref=p_ref for share;
 if not found or e.payment_mode<>'whatsapp' or e.price<=0 or e.price_type='free' or not private.event_ready(e) or now()>=e.booking_closes_at then raise exception 'Event is not ready for manual payment'; end if;
 select * into r from public.plan_requests where id=p_id and plan_ref=p_ref for update;
 if not found or r.status<>'approved' or r.paid_at is not null or r.auto_closed_at is not null or r.refund_status is not null then raise exception 'Request is not eligible for payment'; end if;
 if exists(select 1 from public.payments p where p.request_id=r.id and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded')) then raise exception 'Existing online payment must be reconciled first'; end if;
 total:=e.price*100*r.party_size;
 insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by) values(r.id,total,ref,auth.uid());
 update public.plan_requests set paid_amount=total,paid_at=now() where id=r.id;
end $$;
revoke all on function public.admin_record_whatsapp_payment(bigint,text,text) from public,anon;
grant execute on function public.admin_record_whatsapp_payment(bigint,text,text) to authenticated;

create or replace function private.guard_whatsapp_checkout() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.custom_plans where plan_ref=new.plan_ref and payment_mode='whatsapp') then
 raise exception 'This event uses WhatsApp payment. Contact the event team.' using errcode='check_violation';
 end if; return new;
end $$;
create trigger guard_whatsapp_checkout before insert on public.payments for each row execute function private.guard_whatsapp_checkout();

create or replace function private.guard_manual_paid_rebooking() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='cancelled' and new.status in ('pending','waitlisted') and exists(select 1 from private.manual_booking_receipts where request_id=old.id) then
 raise exception 'Contact Minglos to review the previous manual payment before booking again.';
 end if; return new;
end $$;
create trigger guard_manual_paid_rebooking before update of status on public.plan_requests for each row execute function private.guard_manual_paid_rebooking();
