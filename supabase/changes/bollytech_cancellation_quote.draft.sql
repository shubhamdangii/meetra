-- Phase 3B.2a, draft only. Install with proof, math, assent and future
-- settlement/UI in a single reviewed release, never activate separately.
-- Guest sees a server quote; cancellation recomputes it under the event lock.
-- Unknown credit remains pending. No transfer or payment approval occurs here.
alter table private.manual_booking_receipts add column verified_actual_credit_at timestamptz;
-- A new tier receipt must originate in a future reviewed staff RPC that supplies
-- actual bank credit timing. Existing confirmation endpoints cannot silently
-- substitute review time; legacy receipts and other events are unchanged.
create function private.guard_bollytech_verified_credit() returns trigger
language plpgsql security definer set search_path='' as $$
declare a private.bollytech_refund_policy_acceptances%rowtype;
begin
 if tg_op<>'INSERT' then
   if exists(select 1 from private.bollytech_refund_policy_acceptances where request_id=old.request_id) then
     raise exception 'Tier booking bank receipt is immutable' using errcode='42501';
   end if;
   if tg_op='DELETE' then return old; end if;
 end if;
 select * into a from private.bollytech_refund_policy_acceptances where request_id=new.request_id;
 if found and (new.amount is distinct from a.expected_amount_paise or new.verified_actual_credit_at is null
   or not isfinite(new.verified_actual_credit_at) or new.verified_actual_credit_at<a.accepted_at
   or new.verified_actual_credit_at>clock_timestamp() or new.upi_reference is null or new.screenshot_review is distinct from false) then
   raise exception 'Tier payment requires exact verified actual bank credit time and reference' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function private.guard_bollytech_verified_credit() from public,anon,authenticated,service_role;
create trigger guard_bollytech_verified_credit before insert or update or delete on private.manual_booking_receipts
for each row execute function private.guard_bollytech_verified_credit();

create table private.bollytech_tier_cancellations (
 request_id bigint primary key references private.bollytech_refund_policy_acceptances(request_id),
 cancelled_at timestamptz not null check(isfinite(cancelled_at)),
 quote jsonb not null,
 recorded_by uuid,
 check(quote->>'version'='bollytech-tier-v1')
);
alter table private.bollytech_tier_cancellations enable row level security;
revoke all on private.bollytech_tier_cancellations from public,anon,authenticated,service_role;
create trigger immutable_bollytech_tier_cancellations before update or delete on private.bollytech_tier_cancellations
for each row execute function private.reject_bollytech_policy_history_mutation();

-- Private calculation accepts only rows already locked by the caller.
-- Do not surface private receipt reference, proof hash or identity in the quote.
create function private.bollytech_cancellation_details(r public.plan_requests,e public.custom_plans,
 t timestamptz,organizer boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a private.bollytech_refund_policy_acceptances%rowtype;
 i private.manual_seat_payment_intents%rowtype; m private.manual_booking_receipts%rowtype;
 evidence text; conflict boolean; rejected boolean; credit bigint; actual timestamptz; state text;
 deduction_pct integer; deduction_amount bigint; refund_amount bigint; result jsonb; token text;
begin
 select * into strict a from private.bollytech_refund_policy_acceptances where request_id=r.id;
 if r.is_complimentary or r.plan_ref is distinct from 'x1139-bhilwara-20261226' or e.plan_ref is distinct from r.plan_ref
   or r.bollytech_refund_policy_version is distinct from a.policy_version or t<a.accepted_at then
   raise exception 'Booking policy is unavailable' using errcode='22023';
 end if;
 select * into i from private.manual_seat_payment_intents where request_id=r.id;
 select * into m from private.manual_booking_receipts where request_id=r.id;
 select unique_hash into evidence from private.seat_proof where request_id=r.id;
 rejected:=coalesce(private.bollytech_proof_rejected(r.id),false);
 conflict:=exists(select 1 from public.payments p where p.request_id=r.id
    or (p.user_id=r.user_id and p.plan_ref=r.plan_ref));
 if not conflict and m.request_id is not null and m.amount=a.expected_amount_paise
    and r.paid_at is not null and r.paid_amount=m.amount and m.verified_actual_credit_at between a.accepted_at and t
    and m.upi_reference is not null and m.screenshot_review=false then
   state:='credit_verified'; credit:=m.amount; actual:=m.verified_actual_credit_at;
 elsif not conflict and m.request_id is null and r.paid_at is null and r.paid_amount is null
    and r.refund_status is null and i.sent_at is null and i.reported_at is null and i.unmatched_at is null and evidence is null and not rejected then
   state:='no_credit_expected'; credit:=0;
 else
   state:='review_required';
 end if;
 if credit is not null then
   select deduction_percent,deduction_paise,refund_paise into strict deduction_pct,deduction_amount,refund_amount from private.bollytech_refund_policy_quote_window(
     r.plan_ref,a.policy_version,credit,actual,t,organizer,a.listed_at,a.starts_at);
 end if;
 result:=jsonb_build_object('version',a.policy_version,'request_id',r.id,
   'state',state,'expected_paise',a.expected_amount_paise,'verified_paise',credit,
   'actual_credit_at',actual,'organizer_cancelled',organizer,
   'deduction_percent',deduction_pct,
   'deduction_paise',deduction_amount,
   'refund_paise',refund_amount);
 -- The time itself is intentionally not hashed: within a tier, equivalent quotes
 -- remain valid. The current calculated tier, amount and evidence ARE hashed.
 token:=encode(sha256(convert_to(jsonb_build_object('quote',result,'status',r.status,
   'paid_at',r.paid_at,'paid_amount',r.paid_amount,'refund_status',r.refund_status,
   'event_status',e.status,'intent_amount',i.amount,'sent_at',i.sent_at,'reported_at',i.reported_at,
   'unmatched_at',i.unmatched_at,'receipt_reference',m.upi_reference,'receipt_amount',m.amount,
   'receipt_actual_time',m.verified_actual_credit_at,'proof_hash',evidence,'rejected',rejected,
   'online_conflict',conflict)::text,'UTF8')),'hex');
 return result||jsonb_build_object('token',token);
end $$;
revoke all on function private.bollytech_cancellation_details(public.plan_requests,public.custom_plans,timestamptz,boolean) from public,anon,authenticated,service_role;

-- Locks in the same order as the payment/proof functions. NOWAIT on the
-- event row avoids deadlock with an event editor that holds the row first.
create function private.bollytech_cancellation_booking(p_id bigint) returns public.plan_requests
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; who uuid:=private.current_user_id();
begin
 if who is null then raise exception 'Booking unavailable' using errcode='42501'; end if;
 select * into r from public.plan_requests where id=p_id and user_id=who
  and not is_complimentary and plan_ref='x1139-bhilwara-20261226' and bollytech_refund_policy_version='bollytech-tier-v1';
 if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
 perform private.lock_event_seats(r.plan_ref,true);
 select * into r from public.plan_requests where id=p_id and user_id=who
  and not is_complimentary and plan_ref='x1139-bhilwara-20261226' and bollytech_refund_policy_version='bollytech-tier-v1' for update;
 if not found then raise exception 'Booking unavailable' using errcode='42501'; end if;
 if r.status not in ('pending','waitlisted','approved') or exists(select 1 from private.bollytech_tier_cancellations where request_id=r.id) then
   raise exception 'This booking cannot be cancelled again' using errcode='22023';
 end if;
 return r;
end $$;
revoke all on function private.bollytech_cancellation_booking(bigint) from public,anon,authenticated,service_role;

create function public.bollytech_cancellation_quote(p_id bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype;
begin
 r:=private.bollytech_cancellation_booking(p_id);
 select * into strict e from public.custom_plans where plan_ref=r.plan_ref for share nowait;
 return private.bollytech_cancellation_details(r,e,clock_timestamp(),coalesce(e.status='cancelled',false));
end $$;
revoke all on function public.bollytech_cancellation_quote(bigint) from public,anon,authenticated,service_role;
grant execute on function public.bollytech_cancellation_quote(bigint) to authenticated;

create function public.bollytech_cancel_with_quote(p_id bigint,p_token text,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; e public.custom_plans%rowtype; t timestamptz; q jsonb;
begin
 r:=private.bollytech_cancellation_booking(p_id);
 select * into strict e from public.custom_plans where plan_ref=r.plan_ref for share nowait;
 t:=clock_timestamp();
 q:=private.bollytech_cancellation_details(r,e,t,coalesce(e.status='cancelled',false));
 if p_token is distinct from q->>'token' then
   return jsonb_build_object('cancelled',false,'quote_changed',true,'quote',q);
 end if;
 insert into private.bollytech_tier_cancellations(request_id,cancelled_at,quote,recorded_by)
 values(r.id,t,q,auth.uid());
 update public.plan_requests set status='cancelled',cancellation_reason=p_reason where id=r.id returning * into r;
 if not found or r.status<>'cancelled' then raise exception 'Booking changed before cancellation' using errcode='40001'; end if;
 return jsonb_build_object('cancelled',true,'quote',q,'cancelled_at',t);
end $$;
revoke all on function public.bollytech_cancel_with_quote(bigint,text,text) from public,anon,authenticated,service_role;
grant execute on function public.bollytech_cancel_with_quote(bigint,text,text) to authenticated;

-- Direct row writer already holds the row: never wait on the event lock.
-- Guest cancellation may only use the atomic quote RPC; trusted organizer
-- cancellation and unopened system expiry retain their existing pathways.
create function private.guard_bollytech_tier_cancellation() returns trigger
language plpgsql security definer set search_path='' as $$
declare e public.custom_plans%rowtype; t timestamptz; q jsonb; organizer boolean;
begin
 if old.bollytech_refund_policy_version is null or new.status not in ('cancelled','declined') or old.status in ('cancelled','declined') then return new; end if;
 perform private.lock_event_seats(old.plan_ref,false);
 if exists(select 1 from private.bollytech_tier_cancellations where request_id=old.id) then return new; end if;
 select * into strict e from public.custom_plans where plan_ref=old.plan_ref for share nowait;
 if auth.uid() is not null and old.user_id=private.current_user_id() then
   raise exception 'Review your current refund quote before cancelling' using errcode='42501';
 end if;
 organizer:=coalesce(e.status='cancelled',false) or (auth.uid() is not null and (coalesce(private.can_manage_plan(old.plan_ref),false) or coalesce(private.is_plan_host(old.plan_ref),false))
    and private.current_user_id() is distinct from old.user_id);
 t:=clock_timestamp();
 q:=private.bollytech_cancellation_details(old,e,t,organizer);
 if not organizer and not (auth.uid() is null and new.auto_closed_at is not null and q->>'state'='no_credit_expected') then
   raise exception 'A verified cancellation quote is required' using errcode='42501';
 end if;
 insert into private.bollytech_tier_cancellations(request_id,cancelled_at,quote,recorded_by)
 values(old.id,t,q,auth.uid());
 return new;
end $$;
revoke all on function private.guard_bollytech_tier_cancellation() from public,anon,authenticated,service_role;
create trigger a3_guard_bollytech_tier_cancellation before update of status on public.plan_requests
for each row execute function private.guard_bollytech_tier_cancellation();

-- Review rows may be created by existing cancellation trigger using transaction
-- start time. Record the authoritative cancellation time once, at insertion.
create function private.stamp_bollytech_tier_cancel_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare t timestamptz;
begin
 select cancelled_at into t from private.bollytech_tier_cancellations where request_id=new.request_id;
 if found then new.cancelled_at:=t; end if;
 return new;
end $$;
revoke all on function private.stamp_bollytech_tier_cancel_review() from public,anon,authenticated,service_role;
create trigger stamp_bollytech_tier_cancel_review before insert on private.bollytech_cancellation_reviews
for each row execute function private.stamp_bollytech_tier_cancel_review();

-- If evidence exists without the usual sent/reported flag, the existing review
-- trigger may not have inserted a row. Preserve that evidence for staff instead
-- of treating this cancellation as no credit. Runs after the existing trigger.
create function private.ensure_bollytech_tier_cancel_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare q jsonb; city text; recipient uuid;
begin
 if new.bollytech_refund_policy_version is null or new.status not in ('cancelled','declined') or old.status in ('cancelled','declined') then return new; end if;
 select quote into q from private.bollytech_tier_cancellations where request_id=new.id;
 if coalesce(q->>'state','') not in ('review_required','credit_verified') then return new; end if;
 insert into private.bollytech_cancellation_reviews(request_id) values(new.id) on conflict do nothing;
 if found then
   select city_slug into city from public.custom_plans where plan_ref=new.plan_ref;
   for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=city loop
     perform private.notify(recipient,'team_seat_review','BollyTech cancellation: payment review',
       'Check booking #'||new.id||' and reconcile the bank credit before any refund.','/admin/');
   end loop;
 end if;
 return new;
end $$;
revoke all on function private.ensure_bollytech_tier_cancel_review() from public,anon,authenticated,service_role;
create trigger zz_ensure_bollytech_tier_cancel_review after update of status on public.plan_requests
for each row execute function private.ensure_bollytech_tier_cancel_review();

-- A whole-event organizer cancellation currently marks manual refunds pending
-- without rewriting individual booking statuses. Preserve that architecture:
-- snapshot every still-open tier attempt and retain review evidence, including
-- attended attempts. An already-cancelled guest's historical quote is immutable.
-- The event editor holds the event row first, so never wait for the seat lock.
create function private.snapshot_bollytech_event_cancellation() returns trigger
language plpgsql security definer set search_path='' as $$
declare r public.plan_requests%rowtype; t timestamptz; q jsonb; recipient uuid;
begin
 if new.plan_ref is distinct from 'x1139-bhilwara-20261226' or new.status is distinct from 'cancelled'
     or old.status='cancelled' then return new; end if;
 perform private.lock_event_seats(new.plan_ref,false);
 t:=clock_timestamp();
 for r in select b.* from public.plan_requests b where b.plan_ref=new.plan_ref
   and not b.is_complimentary and b.bollytech_refund_policy_version='bollytech-tier-v1' and b.status not in ('cancelled','declined')
   and not exists(select 1 from private.bollytech_tier_cancellations c where c.request_id=b.id)
   order by b.id for update nowait
 loop
   q:=private.bollytech_cancellation_details(r,new,t,true);
   insert into private.bollytech_tier_cancellations(request_id,cancelled_at,quote,recorded_by)
     values(r.id,t,q,auth.uid());
   if q->>'state' in ('review_required','credit_verified') then
     insert into private.bollytech_cancellation_reviews(request_id) values(r.id) on conflict do nothing;
     if found then
       for recipient in select private.main_admin_ids() union select ca.user_id from public.city_admins ca where ca.city_slug=new.city_slug loop
         perform private.notify(recipient,'team_seat_review','BollyTech organizer cancellation: payment review',
           'Reconcile booking #'||r.id||' for a full verified-credit refund.','/admin/');
       end loop;
     end if;
   end if;
 end loop;
 return new;
end $$;
revoke all on function private.snapshot_bollytech_event_cancellation() from public,anon,authenticated,service_role;
-- Before the existing flag_manual_event_refunds AFTER-status trigger.
create trigger a0_snapshot_bollytech_event_cancellation after update of status on public.custom_plans
for each row execute function private.snapshot_bollytech_event_cancellation();
