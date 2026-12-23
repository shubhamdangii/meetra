-- Temporary merchant UPI collection. Existing captured gateway payments/refunds are NOT modified.
-- No member-supplied UTR is required; only the authorized finance/admin operator records bank credit.
begin;
set local lock_timeout = '5s';

alter table public.custom_plans alter column payment_mode set default 'whatsapp';
update public.custom_plans set payment_mode='whatsapp'
 where payment_mode='online' and price>0 and price_type<>'free' and deleted_at is null
   and status in ('approved','draft','pending') and starts_at>now();

-- Disable new online reservations, including retries from stale installed clients.
-- Do not disable legacy capture/webhook/refund reconciliation.
create or replace function public.payment_reserve_checkout(p_user uuid, p_ref text, p_request bigint default null, p_party integer default 1, p_ice text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 raise exception 'Online checkout is paused. Request your seat and follow official Minglos payment instructions.' using errcode='55000';
end $$;
revoke all on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) from public,anon,authenticated;
grant execute on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) to service_role;
-- An older gateway request might already have a provider order. Do not clear or fake it.
-- Also disable the staging-only QR RPC if it exists, since it used synthetic gateway captures.
do $$ begin
 if to_regprocedure('public.stg_upi(bigint,text,text,bigint)') is not null then
   execute 'revoke all on function public.stg_upi(bigint,text,text,bigint) from public,anon,authenticated';
 end if;
end $$;

-- Manual refunds are recorded only AFTER money has actually been returned outside the app.
create table private.manual_seat_refunds (
 request_id bigint primary key references private.manual_booking_receipts(request_id),
 amount integer not null check(amount>0),
 refund_reference text not null unique,
 recorded_by uuid not null,
 recorded_at timestamptz not null default now()
);
alter table private.manual_seat_refunds enable row level security;
revoke all on private.manual_seat_refunds from public,anon,authenticated;

create table private.manual_seat_payment_intents (
 request_id bigint primary key references public.plan_requests(id) on delete cascade,
 amount integer not null check(amount>0),
 party_size integer not null check(party_size between 1 and 2),
 approval_at timestamptz,
 prepared_at timestamptz not null default now(),
 sent_at timestamptz,
 sent_by uuid,
 reported_at timestamptz,
 unmatched_at timestamptz
);
alter table private.manual_seat_payment_intents enable row level security;
revoke all on private.manual_seat_payment_intents from public,anon,authenticated;

-- The admin/assigned host approval transaction reserves seats through existing capacity rules.
-- Snapshot the quote automatically on approval. Existing approved requests can be prepared by an admin.
create function private.prepare_manual_seat_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; total bigint;
begin
 if new.status<>'approved' or new.paid_at is not null or new.auto_closed_at is not null then return new; end if;
 select * into e from public.custom_plans where plan_ref=new.plan_ref;
 if not found or e.price_type='free' or e.price<=0 or not coalesce(private.event_ready(e),false)
    or now()>=least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at) then return new; end if;
 if exists(select 1 from public.payments p where (p.request_id=new.id or (p.user_id=new.user_id and p.plan_ref=new.plan_ref))
    and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded')) then return new; end if;
 total:=e.price::bigint*100*new.party_size;
 if total<=0 or total>2147483647 then return new; end if;
 insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
 values(new.id,total::integer,new.party_size,new.decided_at) on conflict(request_id) do nothing;
 return new;
end $$;
create trigger prepare_manual_seat_payment after insert or update of status on public.plan_requests
 for each row execute function private.prepare_manual_seat_payment();

-- Prevent converting a paid plan to a free plan while approved guests still owe payment.
create function private.guard_manual_price_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.price>0 and old.price_type<>'free' and (new.price<=0 or new.price_type='free')
    and exists(select 1 from public.plan_requests r where r.plan_ref=old.plan_ref and r.status='approved' and r.paid_at is null)
 then raise exception 'Resolve approved unpaid bookings before converting this event to free'; end if;
 return new;
end $$;
create trigger guard_manual_price_change before update of price,price_type on public.custom_plans
 for each row execute function private.guard_manual_price_change();

-- Rebooking the same request must not silently replace a quote that was shared or payment reported.
create function private.guard_manual_payment_restart() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status in ('cancelled','declined') and new.status in ('pending','waitlisted','approved') and exists(
   select 1 from private.manual_seat_payment_intents i where i.request_id=old.id and (i.sent_at is not null or i.reported_at is not null)
 ) then raise exception 'Contact Minglos to reconcile the previous payment instructions before rebooking'; end if;
 if old.status in ('cancelled','declined') and new.status in ('pending','waitlisted','approved') then
   delete from private.manual_seat_payment_intents where request_id=old.id and sent_at is null and reported_at is null;
 end if;
 return new;
end $$;
create trigger guard_manual_payment_restart before update of status on public.plan_requests
 for each row execute function private.guard_manual_payment_restart();

-- Team cancellation of a paid manual booking means refund review; a member's voluntary
-- cancellation keeps the existing non-refundable policy. Event cancellations flag all such receipts.
create function private.flag_manual_booking_refund() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status is distinct from new.status and new.status in ('cancelled','declined')
    and new.refund_status is null and new.paid_at is not null
    and private.current_user_id() is distinct from new.user_id
    and (auth.uid() is null or private.can_manage_plan(new.plan_ref) or private.is_plan_host(new.plan_ref))
    and exists(select 1 from private.manual_booking_receipts m where m.request_id=new.id)
 then new.refund_status:='pending'; end if;
 return new;
end $$;
create trigger flag_manual_booking_refund before update of status on public.plan_requests
 for each row execute function private.flag_manual_booking_refund();
create function private.flag_manual_event_refunds() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='cancelled' and old.status is distinct from new.status then
   update public.plan_requests r set refund_status='pending'
   from private.manual_booking_receipts m where r.id=m.request_id and r.plan_ref=new.plan_ref and r.refund_status is null;
 end if;
 return new;
end $$;
create trigger flag_manual_event_refunds after update of status on public.custom_plans
 for each row execute function private.flag_manual_event_refunds();

create function public.manual_seat_payment(p_id bigint,p_action text default 'read',p_reference text default null,p_paise integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 who uuid:=private.current_user_id(); r public.plan_requests%rowtype; e public.custom_plans%rowtype;
 intent private.manual_seat_payment_intents%rowtype; receipt private.manual_booking_receipts%rowtype;
 is_staff boolean; staff_action boolean; available boolean; conflict boolean; refund_due boolean; total bigint;
 ref text:=upper(trim(p_reference)); recipient uuid; verified_email text; warn text; state text;
begin
 if who is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_action is null or p_action not in ('read','read_admin','prepare','sent','report','confirm','unmatched','refund') then
   raise exception 'Invalid payment action' using errcode='22023'; end if;
 select * into r from public.plan_requests where id=p_id;
 if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
 is_staff:=coalesce(private.can_manage_plan(r.plan_ref),false);
 staff_action:=p_action in ('read_admin','prepare','sent','confirm','unmatched','refund');
 if (staff_action and not is_staff) or (not staff_action and r.user_id is distinct from who) then
   raise exception 'Booking unavailable' using errcode='42501'; end if;
 if p_action not in ('read','read_admin') then
   perform private.lock_event_seats(r.plan_ref,true);
   select * into r from public.plan_requests where id=p_id for update;
   if not found or (staff_action and not coalesce(private.can_manage_plan(r.plan_ref),false)) or
     (not staff_action and r.user_id is distinct from who) then raise exception 'Booking unavailable' using errcode='42501'; end if;
 end if;
 select * into e from public.custom_plans where plan_ref=r.plan_ref for share;
 if not found then raise exception 'Event unavailable'; end if;
 select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 select * into receipt from private.manual_booking_receipts where request_id=r.id;
 conflict:=exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
   and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded'));
 total:=coalesce(receipt.amount,intent.amount,e.price::bigint*100*r.party_size);
 refund_due:=receipt.request_id is not null and r.refund_status in ('pending','failed') and (r.status in ('cancelled','declined') or e.status='cancelled');
 available:=coalesce(r.status='approved' and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null
   and e.price>0 and e.price_type<>'free' and private.event_ready(e)
   and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
   and not conflict and total between 1 and 2147483647
   and (intent.request_id is null or (intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at)),false);
 warn:=case when conflict and r.paid_at is null then 'An earlier online payment needs reconciliation. Do not pay again; contact Minglos.'
   when not available and r.paid_at is null then 'Payment is not available. If you already paid, contact Minglos; do not pay again.'
   when r.paid_at is not null and (r.status not in ('approved','attended') or r.refund_status is not null) then 'Booking is closed. Review payment or refund status with Minglos.'
   else null end;
 if staff_action then
   select a.email into verified_email from public.users u join auth.users a on a.id=u.auth_id
   where u.id=r.user_id and a.email_confirmed_at is not null and a.email is not null
     and a.email not like '%@whatsapp.meetra.invalid' and a.email not like '%@example.invalid';
 end if;
 if p_action not in ('read','read_admin') then
   if p_action='refund' then
     if not coalesce(refund_due,false) or ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from receipt.amount then
       raise exception 'This manual refund is not eligible or the returned amount/reference does not match';
     end if;
     insert into private.manual_seat_refunds(request_id,amount,refund_reference,recorded_by)
     values(r.id,receipt.amount,ref,auth.uid());
     update public.plan_requests set refund_status='refunded' where id=r.id;
     perform private.log('manual_refund_recorded','seat_request',r.id::text,'Actual manual refund verified',jsonb_build_object('plan_ref',r.plan_ref,'amount',receipt.amount));
     perform private.notify(r.user_id,'payment_review','Refund recorded','Minglos recorded the returned payment for booking #'||r.id||'. Check your bank account.','/saved/');
     return jsonb_build_object('state','refunded','paise',receipt.amount,'available',false);
   end if;
   if p_action='confirm' and r.status in ('approved','attended') and r.refund_status is null and receipt.request_id is not null and receipt.upi_reference=ref and receipt.amount=p_paise then
     return jsonb_build_object('state','confirmed','paise',receipt.amount,'available',false);
   end if;
   if not available then raise exception '%',coalesce(warn,'Payment is unavailable'); end if;
   if p_action='prepare' then
     insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
     values(r.id,total::integer,r.party_size,r.decided_at) on conflict(request_id) do nothing;
   else
     if intent.request_id is null then raise exception 'Wait for Minglos to prepare payment instructions'; end if;
     if p_action='sent' then
       update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()),sent_by=coalesce(sent_by,who) where request_id=r.id;
     elsif p_action='report' then
       if intent.reported_at is null then
         update private.manual_seat_payment_intents set reported_at=now() where request_id=r.id;
         for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=e.city_slug loop
           perform private.notify(recipient,'team_seat_review','Guest reported a payment','Check bank credit for booking #'||r.id||'. A report is not proof of payment.','/admin/');
         end loop;
       end if;
     elsif p_action='unmatched' then
       update private.manual_seat_payment_intents set unmatched_at=now() where request_id=r.id;
       perform private.notify(r.user_id,'payment_review','Payment not yet matched','Minglos could not match your payment yet. Do not pay twice; reply to the team with your receipt if available.','/saved/');
     elsif p_action='confirm' then
       if r.user_id=who then raise exception 'A different authorized admin must verify your own payment' using errcode='42501'; end if;
       if ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
         raise exception 'Enter the actual bank transaction reference and exact received amount';
       end if;
       -- A reference can settle only one booking. No external payment API or fake gateway IDs.
       insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
       values(r.id,intent.amount,ref,auth.uid());
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('manual_payment_confirmed','seat_request',r.id::text,'Bank credit verified and booking confirmed',
         jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount,'method','merchant_upi'));
       return jsonb_build_object('state','confirmed','paise',intent.amount,'available',false);
     end if;
   end if;
   select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 end if;
 state:=case when r.refund_status='refunded' then 'refunded'
    when coalesce(refund_due,false) then 'refund_due'
    when r.paid_at is not null and r.status in ('approved','attended') and r.refund_status is null then 'confirmed'
    when r.paid_at is not null then 'closed'
    when intent.unmatched_at is not null then 'unmatched'
    when intent.reported_at is not null then 'reported'
    when intent.sent_at is not null then 'instructions_shared'
    when intent.request_id is not null then 'ready'
    else 'awaiting_instructions' end;
 return jsonb_build_object('state',state,'paise',total,'available',available,
   'deadline',least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at),
   'warning',warn,'refund_due',coalesce(refund_due,false),'prepared',intent.request_id is not null,'sent_at',intent.sent_at,
   'reported_at',intent.reported_at,'email',case when staff_action then verified_email else null end);
exception when unique_violation then
 raise exception 'This payment reference is already recorded. Reconcile the transaction before continuing.';
end $$;
revoke all on function public.manual_seat_payment(bigint,text,text,integer) from public,anon;
grant execute on function public.manual_seat_payment(bigint,text,text,integer) to authenticated;

-- Old admin clients must refresh; don't leave a bypass of quote and receipt verification.
revoke execute on function public.admin_record_whatsapp_payment(bigint,text,text) from authenticated,public,anon;
-- Keep the existing paginated admin list and add a real server-side payment queue.
-- The expected fragments are intentionally checked to avoid overwriting unrelated admin changes.
do $patch$
declare f text; before_f text;
begin
 f:=pg_get_functiondef('public.admin_seat_requests_page(date,date,text,text[],text,text,integer,text,text[],integer,integer)'::regprocedure);
 before_f:=f;
 f:=replace(f,'as expired, cp.title as event_title',
   'as expired, cp.title as event_title, (r.status=''approved'' and r.paid_at is null and r.auto_closed_at is null and cp.price>0 and cp.price_type<>''free'') as needs_manual_payment, (select i.reported_at from private.manual_seat_payment_intents i where i.request_id=r.id) as manual_reported_at');
 if f=before_f then raise exception 'Admin seat list changed: payment projection not applied'; end if;
 before_f:=f;
 f:=replace(f,'when ''confirmed_seats'' then status in (''approved'',''attended'')',
   'when ''payment_due'' then coalesce(needs_manual_payment,false)
 when ''confirmed_seats'' then status in (''approved'',''attended'') and not coalesce(needs_manual_payment,false)');
 if f=before_f then raise exception 'Admin seat list changed: payment filter not applied'; end if;
 before_f:=f;
 f:=replace(f,'''counts'',(select coalesce(jsonb_object_agg(status,n),''{}'') from (select status,count(*) n from matching where not expired group by status) a),',
   '''counts'',(select coalesce(jsonb_object_agg(status,n),''{}'') from (select status,count(*) n from matching where not expired group by status) a) || jsonb_build_object(''payment_due'',(select count(*) from matching where not expired and needs_manual_payment)),');
 if f=before_f then raise exception 'Admin seat list changed: payment count not applied'; end if;
 f:=replace(f,'from active where status in (''approved'',''attended''))','from active where status in (''approved'',''attended'') and not coalesce(needs_manual_payment,false))');
 execute f;
end $patch$;

notify pgrst,'reload schema';
commit;
