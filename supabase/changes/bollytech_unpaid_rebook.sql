-- Reviewed change draft. Apply as a new migration only after isolated QA and approval.
-- A QR view is not a payment. A guest may explicitly attest that no transfer
-- was made; actual or reported payments still require staff reconciliation.
create or replace function public.bollytech_unpaid_rebook(p_id bigint, p_confirm_no_payment boolean default false)
returns text language plpgsql security definer set search_path to '' as $$
declare r public.plan_requests%rowtype; i private.manual_seat_payment_intents%rowtype; who uuid := private.current_user_id();
begin
 if auth.uid() is null or who is null then raise exception 'Sign in first' using errcode='42501'; end if;
 perform private.lock_event_seats('x1139-bhilwara-20261226',true);
 select * into r from public.plan_requests where id=p_id and user_id=who and plan_ref='x1139-bhilwara-20261226' for update;
 if not found or r.status<>'cancelled' then raise exception 'Cancelled booking unavailable' using errcode='42501'; end if;
 select * into i from private.manual_seat_payment_intents where request_id=r.id for update;
 if r.paid_at is not null or r.paid_amount is not null or r.refund_status is not null
    or i.reported_at is not null or exists(select 1 from private.seat_proof where request_id=r.id)
    or exists(select 1 from private.manual_booking_receipts where request_id=r.id)
    or exists(select 1 from public.payments where request_id=r.id)
 then return 'review_required'; end if;
 if i.sent_at is null then return 'ready'; end if;
 if not coalesce(p_confirm_no_payment,false) then return 'qr_only'; end if;
 perform private.log('bollytech_unpaid_qr_rebook','seat_request',r.id::text,
  'Guest attested no transfer after QR view; no payment or proof recorded',
  jsonb_build_object('plan_ref',r.plan_ref,'previous_qr_view_at',i.sent_at,'previous_quote_paise',i.amount,'guest_attested_no_transfer',true));
 update private.manual_seat_payment_intents set sent_at=null,sent_by=null where request_id=r.id;
 return 'ready';
end;
$$;
revoke all on function public.bollytech_unpaid_rebook(bigint,boolean) from public,anon;
grant execute on function public.bollytech_unpaid_rebook(bigint,boolean) to authenticated;
