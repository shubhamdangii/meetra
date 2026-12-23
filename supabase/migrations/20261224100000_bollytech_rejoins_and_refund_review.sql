-- BollyTech-only cancellations, independent rejoin attempts, and manual refund review.
-- Do not initiate or claim a bank transfer. The admin records actual incoming and outgoing references.
begin;
set local lock_timeout='5s';

-- Preserve uniqueness for every other plan. BollyTech may retain two cancelled attempts
-- plus the current attempt, with at most one non-cancelled booking.
alter table public.plan_requests drop constraint plan_requests_one_per_user;
create unique index plan_requests_other_event_once on public.plan_requests(plan_ref,user_id)
 where plan_ref<>'x1139-bhilwara-20261226';
create unique index plan_requests_bollytech_one_open on public.plan_requests(plan_ref,user_id)
 where plan_ref='x1139-bhilwara-20261226' and status<>'cancelled';

create table private.bollytech_cancellation_reviews (
 request_id bigint primary key references public.plan_requests(id),
 cancelled_at timestamptz not null default now(),
 no_payment_at timestamptz,
 reviewed_by uuid
);
alter table private.bollytech_cancellation_reviews enable row level security;
revoke all on private.bollytech_cancellation_reviews from public,anon,authenticated;

create or replace function private.guard_event_signup() returns trigger
language plpgsql security definer set search_path='' as $$
declare email_list text[];
begin
  if new.plan_ref='x1139-bhilwara-20261226' then
    -- Each attempt has its own booking ID, receipt, door token and refund record.
    if tg_op='INSERT' then
      perform private.lock_event_seats(new.plan_ref,false);
      if (select count(*) from public.plan_requests r where r.plan_ref=new.plan_ref and r.user_id=new.user_id)>=3 then
        raise exception 'You have used both rejoin attempts for this event';
      end if;
      if exists(select 1 from public.payments p where p.user_id=new.user_id and p.plan_ref=new.plan_ref) then
        raise exception 'An earlier online payment needs reconciliation before rejoining';
      end if;
    elsif old.status='cancelled' and (new.status<>'cancelled' or new.party_size is distinct from old.party_size or new.bollytech_pass_size is distinct from old.bollytech_pass_size) then
      raise exception 'Start a new booking for this event. The cancelled booking is kept for refund history.';
    end if;
  end if;
  if tg_op='UPDATE' and old.status<>'cancelled' then
    if new.bollytech_pass_size is distinct from old.bollytech_pass_size
      or (old.bollytech_pass_size is not null and new.party_size is distinct from old.party_size) then
      raise exception 'The selected pass cannot change on an active booking';
    end if;
    return new;
  end if;
  if new.status not in ('pending','waitlisted') then return new; end if;
  if tg_op='UPDATE' and old.status=new.status then return new; end if;
  if new.plan_ref='x1139-bhilwara-20261226' and new.bollytech_pass_size is null then
    raise exception 'Choose one of the three BollyTech passes on the event page';
  end if;
  select i.emails into email_list from private.invite_events i join public.custom_plans p on p.id=i.plan_id
  where p.plan_ref=new.plan_ref;
  if found and not exists(
    select 1 from public.users u join auth.users a on a.id=u.auth_id
    where u.id=new.user_id and a.email_confirmed_at is not null and lower(a.email)=any(email_list)
  ) then raise exception 'This event is invite only. Sign in with your invited email.' using errcode='42501'; end if;
  return new;
end $$;

create function private.bollytech_flag_refund() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.plan_ref='x1139-bhilwara-20261226' and new.status='cancelled' and old.status<>'cancelled'
   and new.paid_at is not null and new.refund_status is null
   and exists(select 1 from private.manual_booking_receipts where request_id=new.id) then
   new.refund_status:='pending';
 end if;
 return new;
end $$;
revoke all on function private.bollytech_flag_refund() from public,anon,authenticated;
create trigger bollytech_flag_refund before update of status on public.plan_requests
for each row execute function private.bollytech_flag_refund();

create function private.bollytech_cancelled_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid; city text;
begin
 if new.plan_ref<>'x1139-bhilwara-20261226' or new.status<>'cancelled' or old.status='cancelled' then return new; end if;
 if new.refund_status='pending' or exists(select 1 from private.manual_seat_payment_intents
    where request_id=new.id and (sent_at is not null or reported_at is not null)) then
   insert into private.bollytech_cancellation_reviews(request_id) values(new.id) on conflict do nothing;
   select city_slug into city from public.custom_plans where plan_ref=new.plan_ref;
   for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=city loop
     perform private.notify(recipient,'team_seat_review','BollyTech cancellation: payment review','Check booking #'||new.id||' and resolve any eligible refund within 24 hours of cancellation.','/admin/');
   end loop;
 end if;
 return new;
end $$;
revoke all on function private.bollytech_cancelled_review() from public,anon,authenticated;
create trigger bollytech_cancelled_review after update of status on public.plan_requests
for each row execute function private.bollytech_cancelled_review();

CREATE OR REPLACE FUNCTION public.manual_seat_payment(p_id bigint, p_action text DEFAULT 'read'::text, p_reference text DEFAULT NULL::text, p_paise integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 who uuid:=private.current_user_id(); r public.plan_requests%rowtype; e public.custom_plans%rowtype;
 intent private.manual_seat_payment_intents%rowtype; receipt private.manual_booking_receipts%rowtype;
 is_staff boolean; staff_action boolean; available boolean; conflict boolean; refund_due boolean; total bigint;
 ref text:=upper(trim(p_reference)); recipient uuid; verified_email text; warn text; state text; onsite boolean; review_open boolean; cancellation private.bollytech_cancellation_reviews%rowtype;
begin
 if who is null then raise exception 'Sign in first' using errcode='42501'; end if;
 if p_action is null or p_action not in ('read','read_admin','prepare','sent','report','confirm','review_image','unmatched','refund','open_qr','confirm_cancelled','close_unpaid') then
   raise exception 'Invalid payment action' using errcode='22023'; end if;
 select * into r from public.plan_requests where id=p_id;
 if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
 is_staff:=coalesce(private.can_manage_plan(r.plan_ref),false);
 staff_action:=p_action in ('read_admin','prepare','sent','confirm','review_image','unmatched','refund','confirm_cancelled','close_unpaid');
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
 onsite:=e.plan_ref='x1139-bhilwara-20261226';
 select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 select * into receipt from private.manual_booking_receipts where request_id=r.id;
 if onsite then select * into cancellation from private.bollytech_cancellation_reviews where request_id=r.id; end if;
 conflict:=exists(select 1 from public.payments p where (p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref))
   and p.status in ('created','paid','refund_pending','refund_failed','partially_refunded'));
 total:=coalesce(receipt.amount,intent.amount,private.bollytech_price(r.bollytech_pass_size),e.price::bigint*100*r.party_size);
 refund_due:=receipt.request_id is not null and r.refund_status in ('pending','failed') and (r.status in ('cancelled','declined') or e.status='cancelled');
 available:=coalesce(r.status='approved' and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null
   and e.price>0 and e.price_type<>'free' and private.event_ready(e)
   and now()<least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at)
   and not conflict and total between 1 and 2147483647
   and (intent.request_id is null or (intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at)),false);
 review_open:=coalesce(onsite and staff_action and intent.reported_at is not null and r.status='approved'
   and r.paid_at is null and r.auto_closed_at is null and r.refund_status is null and not conflict
   and intent.party_size=r.party_size and intent.approval_at is not distinct from r.decided_at
   and private.event_ready(e) and now()<e.ends_at,false);
 warn:=case when conflict and r.paid_at is null then 'An earlier online payment needs reconciliation. Do not pay again; contact Minglos.'
   when not (available or review_open) and r.paid_at is null then 'Payment is not available. If you already paid, contact Minglos; do not pay again.'
   when r.paid_at is not null and (r.status not in ('approved','attended') or r.refund_status is not null) then 'Booking is closed. Review payment or refund status with Minglos.'
   else null end;
 if staff_action then
   select a.email into verified_email from public.users u join auth.users a on a.id=u.auth_id
   where u.id=r.user_id and a.email_confirmed_at is not null and a.email is not null
     and a.email not like '%@whatsapp.meetra.invalid' and a.email not like '%@example.invalid';
 end if;
 if p_action not in ('read','read_admin') then
   if p_action in ('confirm_cancelled','close_unpaid') then
     if not onsite or not is_staff or r.user_id=who or r.status<>'cancelled' or cancellation.request_id is null
       or cancellation.no_payment_at is not null or receipt.request_id is not null or r.paid_at is not null or conflict then
       raise exception 'This cancellation is not eligible for payment reconciliation';
     end if;
     if p_action='close_unpaid' then
       update private.bollytech_cancellation_reviews set no_payment_at=now(),reviewed_by=auth.uid() where request_id=r.id;
       perform private.log('cancelled_payment_not_found','seat_request',r.id::text,'No bank credit matched',jsonb_build_object('plan_ref',r.plan_ref));
       perform private.notify(r.user_id,'payment_review','Cancellation payment review complete','No payment was matched for booking #'||r.id||'. Contact support if a debit appears in your account.','/saved/');
       return jsonb_build_object('onsite',true,'state','no_payment','paise',total,'available',false);
     end if;
     if intent.request_id is null or ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
       raise exception 'Enter the actual received bank reference and exact amount for this cancelled booking';
     end if;
     insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
     values(r.id,intent.amount,ref,auth.uid());
     -- The booking remains cancelled. No entry pass can be issued for it.
     update public.plan_requests set paid_at=now(),paid_amount=intent.amount,refund_status='pending' where id=r.id;
     update private.bollytech_cancellation_reviews set reviewed_by=auth.uid() where request_id=r.id;
     perform private.log('cancelled_payment_verified','seat_request',r.id::text,'Bank credit matched, refund pending',jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount));
     perform private.notify(r.user_id,'payment_review','Refund pending','Payment verified for cancelled booking #'||r.id||'. Minglos will arrange your eligible refund.','/saved/');
     return jsonb_build_object('onsite',true,'state','refund_due','paise',intent.amount,'available',false,'refund_due',true,
       'refund_deadline',cancellation.cancelled_at+interval '24 hours');
   end if;
   if p_action='refund' then
     if not coalesce(refund_due,false) or ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from receipt.amount then
       raise exception 'This manual refund is not eligible or the returned amount/reference does not match';
     end if;
     insert into private.manual_seat_refunds(request_id,amount,refund_reference,recorded_by)
     values(r.id,receipt.amount,ref,auth.uid());
     update public.plan_requests set refund_status='refunded' where id=r.id;
     perform private.log('manual_refund_recorded','seat_request',r.id::text,'Actual manual refund verified',jsonb_build_object('plan_ref',r.plan_ref,'amount',receipt.amount));
     perform private.notify(r.user_id,'payment_review','Refund recorded','Minglos recorded the returned payment for booking #'||r.id||'. Check your bank account.','/saved/');
     return jsonb_build_object('onsite',onsite,'state','refunded','paise',receipt.amount,'available',false);
   end if;
   if p_action='confirm' and r.status in ('approved','attended') and r.refund_status is null and receipt.request_id is not null and receipt.upi_reference=ref and receipt.amount=p_paise then
     return jsonb_build_object('state','confirmed','paise',receipt.amount,'available',false);
   end if;
   if not (available or (review_open and p_action in ('confirm','unmatched'))) then raise exception '%',coalesce(warn,'Payment is unavailable'); end if;
   if p_action='open_qr' then
     if not onsite or intent.request_id is null or intent.reported_at is not null
       or not exists(select 1 from private.bollytech_upi_qr where plan_id=e.id) then
       raise exception 'Payment QR is unavailable for this booking';
     end if;
     update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()) where request_id=r.id;
     return (select jsonb_build_object('image', replace(encode(jpeg,'base64'),chr(10),''), 'paise',intent.amount)
       from private.bollytech_upi_qr where plan_id=e.id);
   elsif p_action='prepare' then
     insert into private.manual_seat_payment_intents(request_id,amount,party_size,approval_at)
     values(r.id,total::integer,r.party_size,r.decided_at) on conflict(request_id) do nothing;
   else
     if intent.request_id is null then raise exception 'Wait for Minglos to prepare payment instructions'; end if;
     if p_action='sent' then
       update private.manual_seat_payment_intents set sent_at=coalesce(sent_at,now()),sent_by=coalesce(sent_by,who) where request_id=r.id;
     elsif p_action='report' then
       if (onsite or exists(select 1 from private.instant_events where plan_id=e.id)) and not exists(select 1 from private.seat_proof where request_id=r.id) then raise exception 'Attach your screenshot first'; end if;
       if intent.reported_at is null then
         select user_id into recipient from public.host_profiles where id=e.host_id and status='active' and deleted_at is null;
         if recipient is not null then perform private.notify(recipient,'host_seat_review','Payment reported','Booking #'||r.id||' is awaiting admin review.','/host/'); end if;
         update private.manual_seat_payment_intents set reported_at=now() where request_id=r.id;
         for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=e.city_slug loop
           perform private.notify(recipient,'team_seat_review','Guest reported a payment','Check bank credit for booking #'||r.id||'. A report is not proof of payment.','/admin/');
         end loop;
       end if;
     elsif p_action='unmatched' then
       update private.manual_seat_payment_intents set unmatched_at=now() where request_id=r.id;
       perform private.notify(r.user_id,'payment_review','Payment not yet matched','Minglos could not match your payment yet. Do not pay twice; reply to the team with your receipt if available.','/saved/');
     elsif p_action='review_image' then
       if onsite or r.user_id=who or p_paise is distinct from intent.amount or intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id and unique_hash=p_reference) then raise exception 'Review the current screenshot for another guest before approving'; end if;
       insert into private.manual_booking_receipts(request_id,amount,recorded_by,screenshot_review) values(r.id,intent.amount,auth.uid(),true);
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('screenshot_accepted','seat_request',r.id::text,'Pass released by screenshot review only',jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount));
       return jsonb_build_object('state','confirmed','paise',intent.amount,'available',false,'image_review',true);
     elsif p_action='confirm' then
       if r.user_id=who then raise exception 'A different authorized admin must verify your own payment' using errcode='42501'; end if;
       if ref is null or ref !~ '^[A-Z0-9]{10,32}$' or p_paise is distinct from intent.amount then
         raise exception 'Enter the actual bank transaction reference and exact received amount';
       end if;
       if onsite and (intent.reported_at is null or not exists(select 1 from private.seat_proof where request_id=r.id)) then
         raise exception 'Wait for the guest to submit their payment screenshot';
       end if;
       -- A reference can settle only one booking. No external payment API or fake gateway IDs.
       insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by)
       values(r.id,intent.amount,ref,auth.uid());
       update public.plan_requests set paid_amount=intent.amount,paid_at=now() where id=r.id;
       perform private.log('manual_payment_confirmed','seat_request',r.id::text,'Bank credit verified and booking confirmed',
         jsonb_build_object('plan_ref',r.plan_ref,'amount',intent.amount,'method','merchant_upi'));
       if onsite then
         perform private.notify(r.user_id,'payment_review','BollyTech payment verified','Your entry QR is ready in Your Plans.','/ticket/?id='||r.plan_ref);
       end if;
       return jsonb_build_object('onsite',onsite,'state','confirmed','paise',intent.amount,'available',false);
     end if;
   end if;
   select * into intent from private.manual_seat_payment_intents where request_id=r.id;
 end if;
 state:=case when r.refund_status='refunded' then 'refunded'
    when coalesce(refund_due,false) then 'refund_due'
    when onsite and r.status='cancelled' and cancellation.no_payment_at is not null then 'no_payment'
    when onsite and r.status='cancelled' and cancellation.request_id is not null and r.paid_at is null then 'refund_review'
    when onsite and r.status='cancelled' and r.paid_at is null then 'no_payment'
    when r.paid_at is not null and r.status in ('approved','attended') and r.refund_status is null then 'confirmed'
    when r.paid_at is not null then 'closed'
    when intent.unmatched_at is not null then 'unmatched'
    when intent.reported_at is not null then 'reported'
    when intent.sent_at is not null then 'instructions_shared'
    when intent.request_id is not null then 'ready'
    else 'awaiting_instructions' end;
 return jsonb_build_object('onsite',onsite,'qr_ready',onsite and exists(select 1 from private.bollytech_upi_qr where plan_id=e.id),'instant',exists(select 1 from private.instant_events where plan_id=e.id),'image_review',receipt.screenshot_review,'state',state,'paise',total,'available',available or review_open,
   'deadline',least(coalesce(e.booking_closes_at,e.starts_at),e.starts_at),
   'warning',case when onsite and r.status='cancelled' then null else warn end,
   'refund_deadline',case when cancellation.request_id is not null then cancellation.cancelled_at+interval '24 hours' end,
   'refund_due',coalesce(refund_due,false),'prepared',intent.request_id is not null,'sent_at',intent.sent_at,
   'reported_at',intent.reported_at,'email',case when staff_action then verified_email else null end);
exception when unique_violation then
 raise exception 'This payment reference is already recorded. Reconcile the transaction before continuing.';
end $function$
;

-- The same permission check as the existing reviewer. Keep cancelled proof accessible for refunds.
create or replace function public.review_seat_proof(p_id bigint) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('photo',replace(encode(p.jpeg,'base64'),chr(10),''),'token',p.unique_hash,'submitted',p.created_at)
 from private.seat_proof p join public.plan_requests r on r.id=p.request_id
 where r.id=p_id and private.can_manage_plan(r.plan_ref) and r.user_id<>private.current_user_id()
 and r.paid_at is null and (r.status='approved' or (r.plan_ref='x1139-bhilwara-20261226' and r.status='cancelled'
   and exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null)))
$$;

-- Add an explicit admin queue without altering existing status filters.
do $queue$
declare f text; before_f text;
begin
 f:=pg_get_functiondef('public.admin_seat_requests_page(date,date,text,text[],text,text,integer,text,text[],integer,integer)'::regprocedure);
 before_f:=f;
 f:=replace(f,'as manual_reported_at',
  'as manual_reported_at, exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null and (r.paid_at is null or r.refund_status in (''pending'',''failed''))) as bollytech_refund_review');
 if f=before_f then raise exception 'Admin payment projection changed'; end if;
 before_f:=f;
 f:=replace(f,'when ''payment_due'' then coalesce(needs_manual_payment,false)', 'when ''bollytech_refunds'' then bollytech_refund_review
 when ''payment_due'' then coalesce(needs_manual_payment,false)');
 if f=before_f then raise exception 'Admin payment filter changed'; end if;
 before_f:=f;
 f:=replace(f,'jsonb_build_object(''payment_due'',(select count(*) from matching where not expired and needs_manual_payment))',
  'jsonb_build_object(''payment_due'',(select count(*) from matching where not expired and needs_manual_payment),''bollytech_refunds'',(select count(*) from matching where bollytech_refund_review))');
 if f=before_f then raise exception 'Admin payment counts changed'; end if;
 execute f;
end $queue$;

commit;
