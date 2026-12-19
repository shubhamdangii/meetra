CREATE OR REPLACE FUNCTION private.enqueue_booking_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  kind text;
  price_info record;
  prior_email record;
begin
  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status and (old.paid_at is not null or new.paid_at is null) then return new; end if;
    if old.status = 'attended' and new.status = 'approved' then return new; end if;
  end if;
  if not exists (select 1 from private.app_settings where key = 'booking_email_relay_enabled' and value = 'true')
     and (
       not exists (select 1 from private.app_settings where key = 'booking_email_url' and value <> '')
       or not exists (select 1 from private.app_settings where key = 'booking_email_hook_secret' and value <> '')
     ) then return new;
  end if;
  case new.status
    when 'pending' then
      if tg_op = 'UPDATE' and old.status = 'pending' then return new; end if;
      kind := 'requested';
    when 'waitlisted' then
      if tg_op = 'UPDATE' and old.status = 'waitlisted' then return new; end if;
      kind := 'waitlisted';
    when 'approved' then
      select * into price_info from private.plan_price(new.plan_ref);
      if new.paid_at is null and coalesce(price_info.price, 1) > 0
         and coalesce(price_info.price_type, 'reservation') <> 'free' then kind := 'payment_pending';
      else kind := 'confirmed'; end if;
    when 'declined' then
      if tg_op = 'UPDATE' and old.status = 'declined' then return new; end if;
      kind := 'declined';
    when 'cancelled' then
      if tg_op = 'UPDATE' and old.status = 'cancelled' then return new; end if;
      kind := 'cancelled';
    else return new;
  end case;
  -- A repeated update must not send the same status again. A genuine new
  -- status transition, or a definitive delivery failure, remains eligible.
  select q.kind, q.booking_status, q.state, q.created_at into prior_email
    from private.booking_email_outbox q
    where q.request_id = new.id order by q.id desc limit 1;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status
    and found and prior_email.kind = kind and prior_email.booking_status = new.status
    and (prior_email.state in ('sent','sending','uncertain')
      or (prior_email.state = 'pending' and prior_email.created_at > now() - interval '1 day')) then
    return new;
  end if;
  update private.booking_email_outbox set state = 'skipped', outcome = 'superseded'
    where request_id = new.id and state = 'pending';
  insert into private.booking_email_outbox (request_id, booking_status, kind) values (new.id, new.status, kind);
  return new;
end;
$function$
;
