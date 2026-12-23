-- DRAFT: pure refund arithmetic for BollyTech policy v1. Not a migration.
-- Server-side booking RPC must validate event scope, policy acceptance, payment
-- credit and payment timestamp, ownership, and lock the booking before using it.
-- Never classify an unresolved screenshot as an unpaid or verified payment.
-- Keep original listing/start, consideration, cancellation timestamp and quote immutable.
create or replace function private.bollytech_refund_quote_v1(
  p_amount_paise bigint, p_listed_at timestamptz, p_starts_at timestamptz,
  p_paid_at timestamptz, p_cancelled_at timestamptz, p_organizer_cancelled boolean
) returns table(deduction_percent integer, deduction_paise bigint, refund_paise bigint)
language plpgsql immutable security invoker set search_path = ''
as $$
declare
  v_elapsed numeric;
  v_duration numeric;
  v_percent integer;
begin
  if p_amount_paise is null or p_amount_paise < 0
      or p_listed_at is null or p_starts_at is null or p_cancelled_at is null
      or not isfinite(p_listed_at) or not isfinite(p_starts_at)
      or not isfinite(p_cancelled_at)
      or p_starts_at <= p_listed_at or p_cancelled_at < p_listed_at
      or p_organizer_cancelled is null then
    raise exception 'Invalid refund quote inputs';
  end if;
  if p_amount_paise = 0 then
    return query select 0, 0::bigint, 0::bigint;
    return;
  end if;
  if p_paid_at is null or not isfinite(p_paid_at)
      or p_paid_at < p_listed_at or p_paid_at > p_cancelled_at then
    raise exception 'Verified payment time required for refund quote';
  end if;
  v_elapsed := extract(epoch from p_cancelled_at - p_listed_at);
  v_duration := extract(epoch from p_starts_at - p_listed_at);
  v_percent := case
    when p_organizer_cancelled then 0
    when p_cancelled_at >= p_starts_at then 100
    when p_cancelled_at - p_paid_at <= interval '1 hour' then 0
    when v_elapsed * 4 < v_duration then 0
    when v_elapsed * 2 < v_duration then 25
    when v_elapsed * 4 < v_duration * 3 then 50
    else 75
  end;
  -- Round the deduction to nearest paise (half-up), refund the remainder.
  -- This keeps the sum equal to the original verified receipt exactly.
  deduction_percent := v_percent;
  deduction_paise := round(p_amount_paise::numeric * v_percent / 100)::bigint;
  refund_paise := p_amount_paise - deduction_paise;
  return next;
end;
$$;
revoke all on function private.bollytech_refund_quote_v1(bigint,timestamptz,timestamptz,timestamptz,timestamptz,boolean) from public, anon, authenticated;

-- Disposable isolated DB test only; do not run on production. The following
-- assertions can be separated or run with the draft in a disposable database.
do $test$
declare
  t timestamptz := '2026-12-23 00:00:00+00';
  s timestamptz := t + interval '4 days';
  a bigint;
  c timestamptz;
  paid timestamptz;
  q record;
  expect_percent integer;
begin
  for a in select unnest(array[99900,499900,999900,101]::bigint[]) loop
    for c,expect_percent in
      select * from (values
        (t,0),(t+interval '1 day'-interval '1 microsecond',0),
        (t+interval '1 day',25),(t+interval '1 day'+interval '1 microsecond',25),
        (t+interval '2 days'-interval '1 microsecond',25),(t+interval '2 days',50),
        (t+interval '2 days'+interval '1 microsecond',50),
        (t+interval '3 days'-interval '1 microsecond',50),(t+interval '3 days',75),
        (t+interval '3 days'+interval '1 microsecond',75),
        (s-interval '1 microsecond',75),(s,100),(s+interval '1 microsecond',100)
      ) as cases(cancel_at,percent)
    loop
      select * into strict q from private.bollytech_refund_quote_v1(a,t,s,t,c,false);
      if q.deduction_percent <> expect_percent or
          q.deduction_paise <> round(a::numeric*expect_percent/100)::bigint or
          q.refund_paise + q.deduction_paise <> a then
        raise exception 'Boundary test failed: %, %, %',a,c,q;
      end if;
    end loop;
    c := t+interval '3 days';
    for paid,expect_percent in
      select * from (values
        (c-interval '59 minutes 59 seconds',0),
        (c-interval '60 minutes',0),
        (c-interval '60 minutes 1 second',75)
      ) as cases(paid_at,percent)
    loop
      select * into strict q from private.bollytech_refund_quote_v1(a,t,s,paid,c,false);
      if q.deduction_percent <> expect_percent then raise exception 'Grace test failed'; end if;
    end loop;
    select * into strict q from private.bollytech_refund_quote_v1(a,t,s,s-interval '1 minute',s,false);
    if q.refund_paise <> 0 then raise exception 'Event starts override failed'; end if;
    select * into strict q from private.bollytech_refund_quote_v1(a,t,s,t,s,true);
    if q.refund_paise <> a then raise exception 'Organizer cancellation failed'; end if;
  end loop;
  select * into strict q from private.bollytech_refund_quote_v1(0,t,s,null,s,false);
  if q.refund_paise <> 0 or q.deduction_paise <> 0 then raise exception 'Unpaid cancellation failed'; end if;
  begin
    perform private.bollytech_refund_quote_v1(99900,t,s,null,t+interval '2 days',false);
    raise exception 'Missing verified time was accepted' using errcode='XX000';
  exception when raise_exception then null;
  end;
end;
$test$;
