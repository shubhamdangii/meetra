-- Extend the existing notification mechanism; no notification backfill or live sends on migration.
set local lock_timeout = '5s';
create or replace function private.notify_event_time_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; was text; now_ text;
begin
  if new.deleted_at is not null or new.status <> 'approved' or old.status <> 'approved' then return new; end if;
  if new.starts_at is not distinct from old.starts_at and new.ends_at is not distinct from old.ends_at then return new; end if;
  was := coalesce(to_char(old.starts_at at time zone 'Asia/Kolkata','Dy FMDD Mon, FMHH12:MI am'),'TBD') || ' to ' || coalesce(to_char(old.ends_at at time zone 'Asia/Kolkata','Dy FMDD Mon, FMHH12:MI am'),'TBD');
  now_ := coalesce(to_char(new.starts_at at time zone 'Asia/Kolkata','Dy FMDD Mon, FMHH12:MI am'),'TBD') || ' to ' || coalesce(to_char(new.ends_at at time zone 'Asia/Kolkata','Dy FMDD Mon, FMHH12:MI am'),'TBD');
  for r in select distinct user_id from public.plan_requests where plan_ref = new.plan_ref and status in ('pending','approved','waitlisted','attended') loop
    perform private.notify(r.user_id,'event_moved','Updated schedule: ' || new.title,
      'New schedule (IST): ' || now_ || '. Previous: ' || was || '. Open the event to check the details.','/event/?id=' || new.plan_ref);
  end loop;
  return new;
end $$;

create or replace function private.notify_event_cancelled()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if old.status <> 'approved' or new.status <> 'cancelled' then return new; end if;
  for r in select distinct user_id from public.plan_requests where plan_ref = new.plan_ref and status in ('pending','approved','waitlisted','attended') loop
    perform private.notify(r.user_id,'event_cancelled','Event cancelled: ' || new.title,
      'This event will not take place. Check Your plans for booking and payment details.','/saved/');
  end loop;
  return new;
end $$;
revoke all on function private.notify_event_cancelled() from public,anon,authenticated;
create trigger custom_plans_notify_cancelled after update of status on public.custom_plans
for each row execute function private.notify_event_cancelled();

-- Payment confirmation is sent only after the approved booking has a recorded payment.
create or replace function private.notify_booking_payment_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t text := private.plan_title(new.plan_ref);
begin
  if old.paid_at is null and new.paid_at is not null and new.status = 'approved' and new.refund_status is null then
    perform private.notify(new.user_id,'payment_confirmed','Payment confirmed',
      'Your payment for ' || t || ' is confirmed. Check Your plans for your pass.','/saved/');
  end if;
  if new.refund_status is distinct from old.refund_status then
    if new.refund_status = 'refunded' then
      perform private.notify(new.user_id,'refund_confirmed','Refund processed','Your refund for ' || t || ' has been processed. Check Your plans.','/saved/');
    elsif new.refund_status = 'failed' then
      perform private.notify(new.user_id,'refund_attention','Refund needs attention','We could not confirm your refund for ' || t || '. Contact support for help.','/saved/');
    end if;
  end if;
  return new;
end $$;
revoke all on function private.notify_booking_payment_change() from public,anon,authenticated;
create trigger plan_requests_notify_payment_change after update of paid_at,refund_status on public.plan_requests
for each row execute function private.notify_booking_payment_change();
