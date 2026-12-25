-- Isolated database assertions. Never part of production migrations.
do $test$
declare
  v_listed constant timestamptz:='2026-12-23 09:20:40.197974+00';
  v_start constant timestamptz:='2026-12-26 13:30:00+00';
  -- First representable microsecond at/after each exact mathematical boundary.
  q1 constant timestamptz:='2026-12-24 04:23:00.148481+00';
  q2 constant timestamptz:='2026-12-24 23:25:20.098987+00';
  q3 constant timestamptz:='2026-12-25 18:27:40.049494+00';
  ref constant text:='x1139-bhilwara-20261226';
  ver constant text:='bollytech-tier-v1';
  a bigint; c timestamptz; paid timestamptz; expected integer; quote record;
begin
  for a in select unnest(array[99900,499900,999900,101,102]::bigint[]) loop
    for c,expected in select * from (values
      (v_listed,0),
      (q1-interval '1 microsecond',0),(q1,25),(q1+interval '1 microsecond',25),
      (q2-interval '1 microsecond',25),(q2,50),(q2+interval '1 microsecond',50),
      (q3-interval '1 microsecond',50),(q3,75),(q3+interval '1 microsecond',75),
      (v_start-interval '1 microsecond',75),(v_start,100),(v_start+interval '1 microsecond',100)
    ) cases(cancel_at,percent) loop
      select * into strict quote from private.bollytech_refund_policy_quote(ref,ver,a,v_listed,c,false);
      if quote.deduction_percent<>expected or
         quote.deduction_paise<>round(a::numeric*expected/100)::bigint or
         quote.refund_paise+quote.deduction_paise<>a then
        raise exception 'Frozen boundary failed: %, %, %',a,c,quote;
      end if;
    end loop;
    c:=q3+interval '2 hours';
    for paid,expected in select * from (values
      (c-interval '59 minutes 59 seconds',0),(c-interval '60 minutes',0),
      (c-interval '60 minutes 1 microsecond',75),(c-interval '60 minutes 1 second',75)
    ) cases(paid_at,percent) loop
      select * into strict quote from private.bollytech_refund_policy_quote(ref,ver,a,paid,c,false);
      if quote.deduction_percent<>expected then raise exception 'Grace boundary failed'; end if;
    end loop;
    select * into strict quote from private.bollytech_refund_policy_quote(ref,ver,a,v_start-interval '1 second',v_start,false);
    if quote.refund_paise<>0 then raise exception 'Event start overrides grace'; end if;
    select * into strict quote from private.bollytech_refund_policy_quote(ref,ver,a,null,v_start,true);
    if quote.refund_paise<>a then raise exception 'Organizer full refund failed'; end if;
    select * into strict quote from private.bollytech_refund_policy_quote(ref,null,a,null,v_start,false);
    if quote.refund_paise<>a then raise exception 'Existing full-refund promise changed'; end if;
  end loop;
  select * into strict quote from private.bollytech_refund_policy_quote(ref,ver,0,null,v_start,false);
  if quote.refund_paise<>0 or quote.deduction_paise<>0 then raise exception 'Unpaid cancellation charged'; end if;
  -- Unresolved credit, invalid timestamps, unknown policy, and other event must refuse.
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,null,null,q2,false);
    raise exception 'Unresolved credit accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,99900,null,q2,false);
    raise exception 'Missing credit time accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,99900,q3,q2,false);
    raise exception 'Future relative credit accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote('unrelated-event',ver,99900,v_listed,q2,false);
    raise exception 'Other event accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,'unrecognized',99900,v_listed,q2,false);
    raise exception 'Unknown version accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,0,v_listed,q2,false);
    raise exception 'Zero verified credit with timestamp accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,-1,null,q2,false);
    raise exception 'Negative credit accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,99900,v_listed,'infinity'::timestamptz,false);
    raise exception 'Infinite cancellation accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,0,null,v_listed-interval '1 microsecond',false);
    raise exception 'Cancellation before publication accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,99900,'infinity'::timestamptz,q2,false);
    raise exception 'Infinite credit time accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform private.bollytech_refund_policy_quote(ref,ver,99900,v_listed,q2,null);
    raise exception 'Missing cancellation actor type accepted';
  exception when invalid_parameter_value then null; end;
end;
$test$;
