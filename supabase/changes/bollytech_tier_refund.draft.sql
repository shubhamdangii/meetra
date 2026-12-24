-- BollyTech ONLY. Phase 3A arithmetic draft; DO NOT apply to production.
-- No guest RPC, data writes, or changes to existing payment/refund behavior here.
-- Inputs amount/time must originate from verified bank evidence; NULL amount
-- means review is unresolved, NOT zero. Legacy (NULL policy) keeps the
-- previously advertised full verified-credit refund, not the prospective tiers.
-- The caller must obtain the immutable accepted policy and enforce ownership,
-- event/booking locks, proof/reconciliation safeguards and quote freshness.
create function private.bollytech_refund_policy_quote_window(
  p_plan_ref text, p_policy_version text, p_verified_amount_paise bigint,
  p_actual_credit_at timestamptz, p_cancelled_at timestamptz,
  p_organizer_cancelled boolean, p_listed_at timestamptz, p_starts_at timestamptz
) returns table(deduction_percent integer, deduction_paise bigint, refund_paise bigint)
language plpgsql immutable security invoker set search_path=''
as $function$
declare
  v_elapsed numeric;
  v_duration numeric;
begin
  if p_plan_ref is distinct from 'x1139-bhilwara-20261226'
    or (p_policy_version is not null and p_policy_version <> 'bollytech-tier-v1')
    or p_verified_amount_paise is null or p_verified_amount_paise < 0
    or p_cancelled_at is null or not isfinite(p_cancelled_at)
    or p_listed_at is null or p_starts_at is null or not isfinite(p_listed_at) or not isfinite(p_starts_at)
    or p_starts_at<=p_listed_at or p_cancelled_at < p_listed_at or p_organizer_cancelled is null then
    raise exception 'Invalid or unresolved BollyTech refund quote inputs' using errcode='22023';
  end if;
  if p_verified_amount_paise=0 then
    if p_actual_credit_at is not null then
      raise exception 'Zero credit cannot have a verified credit timestamp' using errcode='22023';
    end if;
    deduction_percent:=0;
  else
    if p_actual_credit_at is not null and
      (not isfinite(p_actual_credit_at) or p_actual_credit_at < p_listed_at
       or p_actual_credit_at > p_cancelled_at) then
      raise exception 'Verified credit timing requires reconciliation' using errcode='22023';
    end if;
    -- Do not retroactively reduce the promised full refund. Organizer
    -- cancellation is always full; neither needs a verified arrival timestamp
    -- to calculate the amount, but both still require a verified credit amount.
    if p_policy_version is null or p_organizer_cancelled then
      deduction_percent:=0;
    else
      if p_actual_credit_at is null then
        raise exception 'Verified actual credit time required' using errcode='22023';
      end if;
      v_elapsed:=extract(epoch from p_cancelled_at-p_listed_at);
      v_duration:=extract(epoch from p_starts_at-p_listed_at);
      deduction_percent:=case
        when p_cancelled_at>=p_starts_at then 100
        when p_cancelled_at-p_actual_credit_at<=interval '60 minutes' then 0
        when v_elapsed*4<v_duration then 0
        when v_elapsed*2<v_duration then 25
        when v_elapsed*4<v_duration*3 then 50
        else 75 end;
    end if;
  end if;
  -- Round deduction to nearest paise, half-up; the refund is the remainder.
  deduction_paise:=round(p_verified_amount_paise::numeric*deduction_percent/100)::bigint;
  refund_paise:=p_verified_amount_paise-deduction_paise;
  return next;
end;
$function$;
revoke all on function private.bollytech_refund_policy_quote_window(text,text,bigint,timestamptz,timestamptz,boolean,timestamptz,timestamptz) from public,anon,authenticated,service_role;

-- Fixed-window wrapper retains the original audited arithmetic contract.
create function private.bollytech_refund_policy_quote(
  p_plan_ref text,p_policy_version text,p_verified_amount_paise bigint,
  p_actual_credit_at timestamptz,p_cancelled_at timestamptz,p_organizer_cancelled boolean
) returns table(deduction_percent integer,deduction_paise bigint,refund_paise bigint)
language sql immutable security invoker set search_path='' as $$
 select * from private.bollytech_refund_policy_quote_window(p_plan_ref,p_policy_version,p_verified_amount_paise,
   p_actual_credit_at,p_cancelled_at,p_organizer_cancelled,'2026-12-23 09:20:40.197974+00'::timestamptz,'2026-12-26 13:30:00+00'::timestamptz)
$$;
revoke all on function private.bollytech_refund_policy_quote(text,text,bigint,timestamptz,timestamptz,boolean) from public,anon,authenticated,service_role;

