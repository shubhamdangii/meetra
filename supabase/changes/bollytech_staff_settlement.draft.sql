-- Phase 3B.2b, QA draft only. No bank operation or activation here.
-- Authoritative staff-recorded bank credit and actual return, same ledgers and
-- event lock. An exact-but-late or wrong-amount closed credit is not a valid
-- paid pass: record the actual amount separately as an exception, never invent
-- a tier deduction. Only a verified full return of that actual credit closes it.
alter table private.manual_booking_receipts add column bollytech_credit_kind text
 check (bollytech_credit_kind in ('matched','exception'));

create or replace function private.guard_bollytech_verified_credit() returns trigger
language plpgsql security definer set search_path='' as $$
declare a private.bollytech_refund_policy_acceptances%rowtype;
 c private.bollytech_tier_cancellations%rowtype; old_tier boolean;
begin
 if tg_op<>'INSERT' then
   old_tier:=exists(select 1 from private.bollytech_refund_policy_acceptances where request_id=old.request_id);
   if old_tier then raise exception 'Tier booking bank receipt is immutable' using errcode='42501'; end if;
   if tg_op='DELETE' then return old; end if;
 end if;
 select * into a from private.bollytech_refund_policy_acceptances where request_id=new.request_id;
 if not found then
   if new.bollytech_credit_kind is not null then raise exception 'Not a tier receipt' using errcode='22023'; end if;
   return new;
 end if;
 select * into c from private.bollytech_tier_cancellations where request_id=new.request_id;
 if new.verified_actual_credit_at is null or not isfinite(new.verified_actual_credit_at)
   or new.verified_actual_credit_at<a.accepted_at or new.verified_actual_credit_at>clock_timestamp()
   or new.upi_reference is null or new.upi_reference!~'^[A-Z0-9]{10,32}$'
   or new.screenshot_review is distinct from false
   or new.bollytech_credit_kind is distinct from
     (case when c.request_id is not null and
         (new.amount is distinct from a.expected_amount_paise or new.verified_actual_credit_at>c.cancelled_at)
       then 'exception' else 'matched' end)
   or (c.request_id is null and new.amount is distinct from a.expected_amount_paise)
 then raise exception 'Tier payment requires verified actual bank credit time, reference and eligible amount' using errcode='22023'; end if;
 if tg_op='UPDATE' then raise exception 'Tier booking bank receipt is immutable' using errcode='42501'; end if;
 return new;
end $$;

create table private.bollytech_tier_financial_decisions (
 request_id bigint primary key references private.bollytech_tier_cancellations(request_id),
 verified_paise integer not null check(verified_paise>0),
 basis text not null check(basis in ('tier','organizer','exception_full_return')),
 deduction_percent integer check(deduction_percent in (0,25,50,75,100)),
 deduction_paise integer not null check(deduction_paise>=0),
 refund_paise integer not null check(refund_paise>=0),
 check(verified_paise=deduction_paise+refund_paise),
 check((basis='exception_full_return' and deduction_percent is null and deduction_paise=0)
   or (basis<>'exception_full_return' and deduction_percent is not null)),
 decided_at timestamptz not null default clock_timestamp()
);
alter table private.bollytech_tier_financial_decisions enable row level security;
revoke all on private.bollytech_tier_financial_decisions from public,anon,authenticated,service_role;
create trigger immutable_bollytech_financial_decisions before update or delete on private.bollytech_tier_financial_decisions
for each row execute function private.reject_bollytech_policy_history_mutation();

create table private.bollytech_tier_no_refunds (
 request_id bigint primary key references private.bollytech_tier_financial_decisions(request_id),
 recorded_by uuid not null, recorded_at timestamptz not null default clock_timestamp()
);
alter table private.bollytech_tier_no_refunds enable row level security;
revoke all on private.bollytech_tier_no_refunds from public,anon,authenticated,service_role;
create trigger immutable_bollytech_tier_no_refunds before update or delete on private.bollytech_tier_no_refunds
for each row execute function private.reject_bollytech_policy_history_mutation();

-- Only under the shared event+booking lock. Frozen snapshot and receipt, never
-- caller-chosen amounts or the time the admin happened to open the review.
create function private.record_bollytech_tier_financial_decision(p_id bigint) returns void
language plpgsql security definer set search_path='' as $$
declare a private.bollytech_refund_policy_acceptances%rowtype;
 c private.bollytech_tier_cancellations%rowtype; m private.manual_booking_receipts%rowtype;
 q record; org boolean; 
begin
 select * into strict a from private.bollytech_refund_policy_acceptances where request_id=p_id;
 select * into strict c from private.bollytech_tier_cancellations where request_id=p_id;
 select * into strict m from private.manual_booking_receipts where request_id=p_id;
 if m.bollytech_credit_kind='exception' then
   insert into private.bollytech_tier_financial_decisions(request_id,verified_paise,basis,deduction_percent,deduction_paise,refund_paise)
   values(p_id,m.amount,'exception_full_return',null,0,m.amount);
 elsif m.bollytech_credit_kind='matched' then
   org:=(c.quote->>'organizer_cancelled')::boolean;
   select * into strict q from private.bollytech_refund_policy_quote_window(
    'x1139-bhilwara-20261226',a.policy_version,m.amount,m.verified_actual_credit_at,c.cancelled_at,org,a.listed_at,a.starts_at);
   if c.quote->>'state'='credit_verified' and
      (q.refund_paise is distinct from (c.quote->>'refund_paise')::bigint or q.deduction_paise is distinct from (c.quote->>'deduction_paise')::bigint)
     then raise exception 'Verified cancellation quote differs from receipt' using errcode='22023'; end if;
   insert into private.bollytech_tier_financial_decisions(request_id,verified_paise,basis,deduction_percent,deduction_paise,refund_paise)
   values(p_id,m.amount,case when org then 'organizer' else 'tier' end,q.deduction_percent,q.deduction_paise,q.refund_paise);
 else raise exception 'Receipt kind is unresolved' using errcode='22023'; end if;
end $$;
revoke all on function private.record_bollytech_tier_financial_decision(bigint) from public,anon,authenticated,service_role;

-- A verified credit at cancellation already has authoritative money values.
-- Record the decision in the same transaction as the immutable snapshot.
create function private.record_bollytech_known_cancel_decision() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.quote->>'state'='credit_verified' then perform private.record_bollytech_tier_financial_decision(new.request_id); end if;
 return new;
end $$;
revoke all on function private.record_bollytech_known_cancel_decision() from public,anon,authenticated,service_role;
create trigger record_bollytech_known_cancel_decision after insert on private.bollytech_tier_cancellations
for each row execute function private.record_bollytech_known_cancel_decision();

-- Keep existing refund ledger and unique reference. Guard it even if another
-- staff pathway inserts directly. No zero-rupee fake transfer.
create function private.guard_bollytech_tier_refund_record() returns trigger
language plpgsql security definer set search_path='' as $$
declare d private.bollytech_tier_financial_decisions%rowtype;
begin
 if tg_op<>'INSERT' then
   if exists(select 1 from private.bollytech_refund_policy_acceptances where request_id=old.request_id) then
     raise exception 'Tier booking refund is immutable' using errcode='42501';
   end if;
   if tg_op='DELETE' then return old; end if;
 end if;
 if not exists(select 1 from private.bollytech_refund_policy_acceptances where request_id=new.request_id) then return new; end if;
 select * into d from private.bollytech_tier_financial_decisions where request_id=new.request_id;
 if tg_op='UPDATE' or d.request_id is null or d.refund_paise<=0 or new.amount is distinct from d.refund_paise
   or new.refund_reference!~'^[A-Z0-9]{10,32}$' then
   raise exception 'Actual returned amount and bank reference must match the tier decision' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function private.guard_bollytech_tier_refund_record() from public,anon,authenticated,service_role;
create trigger guard_bollytech_tier_refund_record before insert or update or delete on private.manual_seat_refunds
for each row execute function private.guard_bollytech_tier_refund_record();

-- Same-ledger unique constraints remain. Protect a tier reference in either
-- ledger against reuse by an older code path in the opposite ledger, without
-- altering previous non-tier records or imposing a new legacy-only policy.
-- Both write paths take the same reference lock; concurrent writers retry.
-- Force an old REPEATABLE READ snapshot to retry as well. The table contains
-- only a reference fingerprint, never raw bank details.
create table private.bollytech_bank_reference_locks (
 fingerprint text primary key, touched_at timestamptz not null
);
alter table private.bollytech_bank_reference_locks enable row level security;
revoke all on private.bollytech_bank_reference_locks from public,anon,authenticated,service_role;

create function private.guard_tier_cross_ledger_reference() returns trigger
language plpgsql security definer set search_path='' as $$
declare ref text; prior_ref text; is_tier boolean; conflict boolean;
begin
 if tg_table_name='manual_booking_receipts' then
   ref:=upper(trim(new.upi_reference));
   if tg_op='UPDATE' then prior_ref:=upper(trim(old.upi_reference)); end if;
 else
   ref:=upper(trim(new.refund_reference));
   if tg_op='UPDATE' then prior_ref:=upper(trim(old.refund_reference)); end if;
 end if;
 if ref is null or (tg_op='UPDATE' and new.request_id=old.request_id and ref is not distinct from prior_ref) then return new; end if;
 is_tier:=exists(select 1 from private.bollytech_refund_policy_acceptances where request_id=new.request_id);
 if not pg_try_advisory_xact_lock(hashtextextended('minglos:manual-bank-reference:'||ref,0)) then
   raise exception 'This bank reference is being reviewed. Retry after the current review.' using errcode='55P03';
 end if;
 insert into private.bollytech_bank_reference_locks(fingerprint,touched_at)
 values(encode(sha256(convert_to(ref,'UTF8')),'hex'),clock_timestamp())
 on conflict(fingerprint) do update set touched_at=excluded.touched_at;
 if tg_table_name='manual_booking_receipts' then
   conflict:=exists(select 1 from private.manual_seat_refunds f where upper(trim(f.refund_reference))=ref
     and (is_tier or exists(select 1 from private.bollytech_refund_policy_acceptances a where a.request_id=f.request_id)));
 else
   conflict:=exists(select 1 from private.manual_booking_receipts m where upper(trim(m.upi_reference))=ref
     and (is_tier or exists(select 1 from private.bollytech_refund_policy_acceptances a where a.request_id=m.request_id)));
 end if;
 if conflict then raise exception 'This bank reference is already recorded in the opposite ledger' using errcode='22023'; end if;
 return new;
end $$;
revoke all on function private.guard_tier_cross_ledger_reference() from public,anon,authenticated,service_role;
create trigger guard_tier_cross_ledger_credit before insert or update on private.manual_booking_receipts
for each row execute function private.guard_tier_cross_ledger_reference();
create trigger guard_tier_cross_ledger_refund before insert or update on private.manual_seat_refunds
for each row execute function private.guard_tier_cross_ledger_reference();

-- Authorized caller is verified outside this private projection. No bank ref,
-- proof bytes, recipient or staff identity gets exposed to the booking owner.
create function private.bollytech_closed_payment_state(p_id bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c private.bollytech_tier_cancellations%rowtype; d private.bollytech_tier_financial_decisions%rowtype;
 v private.bollytech_cancellation_reviews%rowtype; m private.manual_booking_receipts%rowtype;
 f private.manual_seat_refunds%rowtype; st text; a private.bollytech_refund_policy_acceptances%rowtype;
begin
 select * into strict c from private.bollytech_tier_cancellations where request_id=p_id;
 select * into strict a from private.bollytech_refund_policy_acceptances where request_id=p_id;
 select * into d from private.bollytech_tier_financial_decisions where request_id=p_id;
 select * into v from private.bollytech_cancellation_reviews where request_id=p_id;
 select * into m from private.manual_booking_receipts where request_id=p_id;
 select * into f from private.manual_seat_refunds where request_id=p_id;
 st:=case when d.request_id is not null and d.refund_paise>0 and f.amount=d.refund_paise then 'refunded'
   when d.request_id is not null and exists(select 1 from private.bollytech_tier_no_refunds where request_id=p_id) then 'no_refund'
   when d.request_id is not null and d.refund_paise=0 then 'no_refund_due'
   when d.request_id is not null then 'refund_due'
   when m.request_id is not null then 'refund_review'
   when v.no_payment_at is not null or c.quote->>'state'='no_credit_expected' then 'no_payment'
   else 'refund_review' end;
 return jsonb_build_object('onsite',true,'tier',a.policy_version,'state',st,'available',false,
   'refund_due',st='refund_due','paise',a.expected_amount_paise,'verified_paise',d.verified_paise,
   'refund_paise',case when st='no_payment' then 0 else d.refund_paise end,
   'deduction_paise',d.deduction_paise,'deduction_percent',d.deduction_percent,'refund_basis',d.basis,
   'refund_deadline',c.cancelled_at+interval '24 hours','cancelled_at',c.cancelled_at);
end $$;
revoke all on function private.bollytech_closed_payment_state(bigint) from public,anon,authenticated,service_role;

-- Staff MUST attest actual bank credit timing and amount. Closed exceptions
-- keep the booking closed even when the verified amount was not the pass price.
create function public.bollytech_staff_reconcile(p_id bigint,p_action text,p_reference text default null,
 p_paise integer default null,p_actual_credit_at timestamptz default null,p_proof_token text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
 a private.bollytech_refund_policy_acceptances%rowtype; i private.manual_seat_payment_intents%rowtype;
 c private.bollytech_tier_cancellations%rowtype; m private.manual_booking_receipts%rowtype;
 d private.bollytech_tier_financial_decisions%rowtype; v private.bollytech_cancellation_reviews%rowtype;
 who uuid:=private.current_user_id(); ref text:=upper(trim(p_reference)); current_proof text;
 kind text; t timestamptz; closed boolean;
begin
 if who is null or auth.uid() is null then raise exception 'Booking unavailable' using errcode='42501'; end if;
 if p_action is null or p_action not in ('confirm_active','confirm_closed','close_no_credit','record_refund','close_no_refund') then
   raise exception 'Invalid tier review action' using errcode='22023'; end if;
 select * into r from public.plan_requests where id=p_id and not is_complimentary and plan_ref='x1139-bhilwara-20261226'
  and bollytech_refund_policy_version='bollytech-tier-v1';
 if not found or r.user_id=who or not coalesce(private.can_manage_plan(r.plan_ref),false) then
   raise exception 'Booking unavailable' using errcode='42501'; end if;
 perform private.lock_event_seats(r.plan_ref,true);
 select * into strict r from public.plan_requests where id=p_id for update;
 if r.is_complimentary or r.user_id=who or not coalesce(private.can_manage_plan(r.plan_ref),false) then raise exception 'Booking unavailable' using errcode='42501'; end if;
 select * into strict e from public.custom_plans where plan_ref=r.plan_ref for share nowait;
 select * into strict a from private.bollytech_refund_policy_acceptances where request_id=p_id;
 select * into i from private.manual_seat_payment_intents where request_id=p_id;
 select * into c from private.bollytech_tier_cancellations where request_id=p_id;
 select * into m from private.manual_booking_receipts where request_id=p_id;
 select * into d from private.bollytech_tier_financial_decisions where request_id=p_id;
 select * into v from private.bollytech_cancellation_reviews where request_id=p_id;
 closed:=c.request_id is not null;
 t:=clock_timestamp();
 if exists(select 1 from public.payments p where p.request_id=r.id or (p.user_id=r.user_id and p.plan_ref=r.plan_ref)) then
   raise exception 'An earlier online payment needs reconciliation' using errcode='22023'; end if;
 if p_action in ('confirm_active','confirm_closed') then
   if m.request_id is not null or r.paid_at is not null or r.paid_amount is not null or r.refund_status is not null or p_paise is null or p_paise<=0 or ref is null or ref!~'^[A-Z0-9]{10,32}$'
      or p_actual_credit_at is null or not isfinite(p_actual_credit_at) or p_actual_credit_at<a.accepted_at or p_actual_credit_at>t then
     raise exception 'Enter the actual credited bank amount, reference and time; no receipt may be duplicated' using errcode='22023'; end if;
   select unique_hash into current_proof from private.seat_proof where request_id=p_id;
   if p_proof_token is distinct from current_proof then raise exception 'The reviewed screenshot changed. Reload the current receipt.' using errcode='22023'; end if;
   if exists(select 1 from private.manual_seat_refunds where refund_reference=ref) then raise exception 'This reference is already recorded as a return' using errcode='22023'; end if;
   if p_action='confirm_active' then
     if closed or r.status<>'approved' or r.auto_closed_at is not null or r.refund_status is not null
       or not coalesce(private.event_ready(e),false) or t>=e.ends_at
       or i.request_id is null or i.amount is distinct from a.expected_amount_paise
       or i.party_size is distinct from r.party_size or i.approval_at is distinct from r.decided_at
       or i.reported_at is null or current_proof is null or private.bollytech_proof_rejected(p_id) then
        raise exception 'Active booking is not eligible for bank verification; review the current screenshot' using errcode='22023'; end if;
     if p_paise<>a.expected_amount_paise then raise exception 'Credit does not match the selected pass. Reconcile the actual credit; do not release a pass.' using errcode='22023'; end if;
     kind:='matched';
   else
     if not closed or (r.status not in ('cancelled','declined') and e.status<>'cancelled') then
       raise exception 'A closed cancellation snapshot is required' using errcode='22023'; end if;
     kind:=case when p_paise<>a.expected_amount_paise or p_actual_credit_at>c.cancelled_at then 'exception' else 'matched' end;
     insert into private.bollytech_cancellation_reviews(request_id) values(p_id) on conflict do nothing;
   end if;
   insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by,verified_actual_credit_at,bollytech_credit_kind)
     values(p_id,p_paise,ref,auth.uid(),p_actual_credit_at,kind);
   update public.plan_requests set paid_at=t,paid_amount=p_paise,refund_status=case when closed then 'pending' else null end where id=p_id;
   if closed then
     perform private.record_bollytech_tier_financial_decision(p_id);
     update private.bollytech_cancellation_reviews set reviewed_by=auth.uid() where request_id=p_id and no_payment_at is null;
     perform private.log('tier_cancelled_credit_verified','seat_request',p_id::text,'Actual bank credit verified for closed booking',jsonb_build_object('amount',p_paise,'kind',kind));
     return private.bollytech_closed_payment_state(p_id);
   end if;
   perform private.log('tier_payment_verified','seat_request',p_id::text,'Actual bank credit verified',jsonb_build_object('amount',p_paise));
   perform private.notify(r.user_id,'payment_review','BollyTech payment verified','Your entry QR is ready in Your Plans.','/ticket/?id='||r.plan_ref);
   return jsonb_build_object('onsite',true,'tier',a.policy_version,'state','confirmed','paise',p_paise,'available',false);
 end if;
 if not closed or (r.status not in ('cancelled','declined') and e.status<>'cancelled') then
   raise exception 'A closed cancellation snapshot is required' using errcode='22023'; end if;
 if p_action='close_no_credit' then
   if m.request_id is not null or r.paid_at is not null or r.paid_amount is not null or r.refund_status is not null or d.request_id is not null or v.no_payment_at is not null
     or p_reference is not null or p_paise is not null or p_actual_credit_at is not null then
     raise exception 'No-credit disposition is not eligible' using errcode='22023'; end if;
   select unique_hash into current_proof from private.seat_proof where request_id=p_id;
   if p_proof_token is distinct from current_proof then raise exception 'The reviewed screenshot changed. Reload the current receipt.' using errcode='22023'; end if;
   insert into private.bollytech_cancellation_reviews(request_id) values(p_id) on conflict do nothing;
   update private.bollytech_cancellation_reviews set no_payment_at=t,reviewed_by=auth.uid() where request_id=p_id;
   perform private.log('tier_no_credit_verified','seat_request',p_id::text,'No bank credit matched at review',jsonb_build_object('reviewed_at',t));
 elsif p_action='record_refund' then
   if d.request_id is null or d.refund_paise<=0 or p_paise is distinct from d.refund_paise or ref is null or ref!~'^[A-Z0-9]{10,32}$'
     or p_actual_credit_at is not null or p_proof_token is not null or coalesce(r.refund_status,'') not in ('pending','failed')
     or exists(select 1 from private.manual_booking_receipts where upi_reference=ref) then
     raise exception 'Record the actual returned amount and unique bank reference matching the decision' using errcode='22023'; end if;
   insert into private.manual_seat_refunds(request_id,amount,refund_reference,recorded_by) values(p_id,p_paise,ref,auth.uid());
   update public.plan_requests set refund_status='refunded' where id=p_id;
   perform private.log('tier_actual_refund_recorded','seat_request',p_id::text,'Actual manual return verified',jsonb_build_object('amount',p_paise));
 elsif p_action='close_no_refund' then
   if d.request_id is null or d.refund_paise<>0 or p_reference is not null or p_paise is not null or p_actual_credit_at is not null
     or p_proof_token is not null or exists(select 1 from private.manual_seat_refunds where request_id=p_id) then
     raise exception 'This booking has an eligible return or no verified credit decision' using errcode='22023'; end if;
   insert into private.bollytech_tier_no_refunds(request_id,recorded_by) values(p_id,auth.uid());
   update public.plan_requests set refund_status=null where id=p_id;
   perform private.log('tier_no_refund_due','seat_request',p_id::text,'Verified credit with zero eligible refund; no transfer',jsonb_build_object('amount',d.verified_paise));
 end if;
 return private.bollytech_closed_payment_state(p_id);
exception when unique_violation then
 raise exception 'This reference or disposition is already recorded. Reload and reconcile.' using errcode='22023';
end $$;
revoke all on function public.bollytech_staff_reconcile(bigint,text,text,integer,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.bollytech_staff_reconcile(bigint,text,text,integer,timestamptz,text) to authenticated;

-- Old actions retain legacy promises but cannot bypass the audited tier review.
-- Preserve existing active guest payment/proof actions. Closed tier projection
-- replaces the misleading legacy full-price refund state.
do $patch$
declare f text; old_f text; anchor text;
begin
 f:=pg_get_functiondef('public.manual_seat_payment(bigint,text,text,integer)'::regprocedure);
 old_f:=f;
 anchor:='onsite:=e.plan_ref=''x1139-bhilwara-20261226'';';
 f:=replace(f,anchor,anchor||'
 if onsite and r.bollytech_refund_policy_version=''bollytech-tier-v1'' then
   if p_action in (''confirm'',''confirm_reviewed'',''confirm_cancelled'',''review_image'',''refund'',''close_unpaid'') then
     raise exception ''Tier payment requires verified actual bank credit time and the current settlement review'';
   end if;
   if exists(select 1 from private.bollytech_tier_cancellations where request_id=r.id) then
     if p_action not in (''read'',''read_admin'') then raise exception ''This cancellation is closed. Review any actual credit with Minglos.''; end if;
     return private.bollytech_closed_payment_state(r.id)||
        case when p_action=''read_admin'' and r.user_id is distinct from who then jsonb_build_object(
          ''proof_token'',(select unique_hash from private.seat_proof where request_id=r.id),
          ''no_credit_reviewed'',exists(select 1 from private.bollytech_cancellation_reviews where request_id=r.id and no_payment_at is not null))
        else ''{}''::jsonb end;
   end if;
 end if;');
 if f=old_f then raise exception 'Tier payment action guard anchor changed'; end if;
 old_f:=f;
 f:=replace(f, 'return jsonb_build_object(''onsite'',onsite,''qr_ready'',', 
   'return jsonb_build_object(''onsite'',onsite,''tier'',r.bollytech_refund_policy_version,''qr_ready'',');
 if f=old_f then raise exception 'Tier payment read projection anchor changed'; end if;
 execute f;
end $patch$;

-- After prospective activation, a prior unresolved BollyTech manual credit
-- blocks only a fresh attempt by that booking owner. Legacy full refund records
-- still clear the hold; no-evidence historical attempts do not cause a blanket ban.
create function private.guard_bollytech_rejoin_reconciliation() returns trigger
language plpgsql security definer set search_path='' as $$
declare p record; state text;
begin
 if new.is_complimentary or new.plan_ref is distinct from 'x1139-bhilwara-20261226' or new.bollytech_refund_policy_version is null then return new; end if;
 perform private.lock_event_seats(new.plan_ref,false);
 for p in select r.*,m.amount receipt_amount,f.amount returned_amount,v.no_payment_at,v.request_id review_id,
    i.sent_at,i.reported_at,i.unmatched_at,exists(select 1 from private.seat_proof s where s.request_id=r.id) proof_exists,
    exists(select 1 from private.bollytech_tier_cancellations c where c.request_id=r.id) tier_closed
   from public.plan_requests r
   left join private.manual_booking_receipts m on m.request_id=r.id
   left join private.manual_seat_refunds f on f.request_id=r.id
   left join private.bollytech_cancellation_reviews v on v.request_id=r.id
   left join private.manual_seat_payment_intents i on i.request_id=r.id
   where r.user_id=new.user_id and r.plan_ref=new.plan_ref and not r.is_complimentary and r.status in ('cancelled','declined')
 loop
   if p.tier_closed then
     state:=private.bollytech_closed_payment_state(p.id)->>'state';
     if state in ('no_payment','no_refund','refunded') then continue; end if;
   elsif p.receipt_amount is not null then
     if p.refund_status='refunded' and p.returned_amount=p.receipt_amount then continue; end if;
   elsif p.paid_at is null and p.paid_amount is null and p.refund_status is null and
     (p.no_payment_at is not null or (p.review_id is null and p.sent_at is null and p.reported_at is null
       and p.unmatched_at is null and not p.proof_exists and not private.bollytech_proof_rejected(p.id))) then continue;
   end if;
   raise exception 'An earlier BollyTech booking needs payment reconciliation before rejoining. Check Your Plans history.' using errcode='22023';
 end loop;
 return new;
end $$;
revoke all on function private.guard_bollytech_rejoin_reconciliation() from public,anon,authenticated,service_role;
create trigger a3_guard_bollytech_rejoin_reconciliation before insert on public.plan_requests
for each row execute function private.guard_bollytech_rejoin_reconciliation();

-- The older whole-event flagger is deliberately retained for legacy bookings.
-- A settled no-refund tier cancellation has NULL refund_status (no transfer).
-- Do not reopen it; only pending positive tier decisions get a pending flag.
create or replace function private.flag_manual_event_refunds() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='cancelled' and old.status is distinct from new.status then
   update public.plan_requests r set refund_status='pending'
   from private.manual_booking_receipts m where r.id=m.request_id and r.plan_ref=new.plan_ref and r.refund_status is null
   and (r.bollytech_refund_policy_version is null or exists(
      select 1 from private.bollytech_tier_financial_decisions d
      where d.request_id=r.id and d.refund_paise>0 and not exists(
        select 1 from private.manual_seat_refunds f where f.request_id=r.id)));
 end if;
 return new;
end $$;

-- A cancelled whole event with prospective tier snapshots is terminal. Old
-- captured passes must never become valid again due to an admin event edit.
create function private.guard_bollytech_cancelled_event_terminal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.plan_ref='x1139-bhilwara-20261226' and old.status='cancelled' and new.status is distinct from old.status
    and exists(select 1 from private.bollytech_tier_cancellations c join public.plan_requests r on r.id=c.request_id
      where r.plan_ref=old.plan_ref) then
   raise exception 'Cancelled BollyTech event with refund snapshots cannot reopen' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function private.guard_bollytech_cancelled_event_terminal() from public,anon,authenticated,service_role;
create trigger guard_bollytech_cancelled_event_terminal before update of status on public.custom_plans
for each row execute function private.guard_bollytech_cancelled_event_terminal();

-- Keep staff proof access scoped to authorized current booking review, including
-- a declined snapshot and later bank credit discovered after a no-credit review.
create or replace function public.review_seat_proof(p_id bigint) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('photo',replace(encode(p.jpeg,'base64'),chr(10),''),'token',p.unique_hash,'submitted',p.created_at)
 from private.seat_proof p join public.plan_requests r on r.id=p.request_id
 where r.id=p_id and private.can_manage_plan(r.plan_ref) and r.user_id<>private.current_user_id()
 and r.paid_at is null and not r.is_complimentary and (r.status='approved' or (r.plan_ref='x1139-bhilwara-20261226' and (
    (r.status='cancelled' and exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null))
    or exists(select 1 from private.bollytech_tier_cancellations c where c.request_id=r.id))))
$$;

-- Retain the existing admin queue but project current tier dispositions,
-- including late credit after an earlier no-credit review and zero refund due.
do $queue$
declare f text; old_f text;
begin
 f:=pg_get_functiondef('public.admin_seat_requests_page(date,date,text,text[],text,text,integer,text,text[],integer,integer)'::regprocedure);
 old_f:=f;
 f:=replace(f,'exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null and (r.paid_at is null or r.refund_status in (''pending'',''failed''))) as bollytech_refund_review',
   'case when exists(select 1 from private.bollytech_tier_cancellations c where c.request_id=r.id) then
      private.bollytech_closed_payment_state(r.id)->>''state'' in (''refund_review'',''refund_due'',''no_refund_due'')
    else exists(select 1 from private.bollytech_cancellation_reviews c where c.request_id=r.id and c.no_payment_at is null and (r.paid_at is null or r.refund_status in (''pending'',''failed''))) end as bollytech_refund_review, exists(select 1 from private.bollytech_tier_cancellations c where c.request_id=r.id) as bollytech_tier_closed');
 if f=old_f then raise exception 'Refund queue projection changed'; end if;
 old_f:=f;
 f:=replace(f, 'r.status=''approved'' and r.paid_at is null and not r.is_complimentary and r.auto_closed_at is null and cp.price>0',
  'r.status=''approved'' and r.paid_at is null and not r.is_complimentary and r.auto_closed_at is null and not exists(select 1 from private.bollytech_tier_cancellations c where c.request_id=r.id) and cp.price>0');
 if f=old_f then raise exception 'Payment due queue projection changed'; end if;
 old_f:=f;
 f:=replace(f, 'status in (''approved'',''attended'') and not coalesce(needs_manual_payment,false)',
  'status in (''approved'',''attended'') and not bollytech_tier_closed and not coalesce(needs_manual_payment,false)');
 if f=old_f then raise exception 'Confirmed seats queue projection changed'; end if;
 execute f;
end $queue$;

-- Owner-facing closure only, including whole-event snapshots where the historical
-- request status remains approved or attended. No staff identities, bank data,
-- proof hashes or other members' booking IDs are exposed.
create function public.my_bollytech_closed_attempts() returns bigint[]
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(r.id),'{}'::bigint[])
 from public.plan_requests r join private.bollytech_tier_cancellations c on c.request_id=r.id
 where r.user_id=private.current_user_id() and auth.uid() is not null
   and r.plan_ref='x1139-bhilwara-20261226' and not r.is_complimentary
$$;
revoke all on function public.my_bollytech_closed_attempts() from public,anon,authenticated,service_role;
grant execute on function public.my_bollytech_closed_attempts() to authenticated;
