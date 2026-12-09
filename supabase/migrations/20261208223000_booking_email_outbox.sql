-- Opt in using a configured Gmail hook or the authorized Apps Script relay.
-- Existing bookings are not backfilled. The queue stores no email addresses.
begin;

create table private.booking_email_outbox (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.plan_requests(id) on delete cascade,
  booking_status text not null,
  kind text not null check (kind in ('requested', 'waitlisted', 'payment_pending', 'confirmed', 'declined', 'cancelled')),
  state text not null default 'pending' check (state in ('pending', 'sending', 'sent', 'skipped', 'failed', 'uncertain')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  claim_token uuid,
  outcome text
);
alter table private.booking_email_outbox enable row level security;
revoke all on private.booking_email_outbox from public, anon, authenticated;
create index booking_email_pending on private.booking_email_outbox (next_attempt_at, id) where state = 'pending';
create index booking_email_by_request on private.booking_email_outbox (request_id, id);

create function private.enqueue_booking_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  kind text;
  price_info record;
begin
  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status
      and (old.paid_at is not null or new.paid_at is null) then
      return new;
    end if;
    if old.status = 'attended' and new.status = 'approved' then return new; end if;
  end if;

  if not exists (select 1 from private.app_settings where key = 'booking_email_relay_enabled' and value = 'true')
     and (
       not exists (select 1 from private.app_settings where key = 'booking_email_url' and value <> '')
       or not exists (select 1 from private.app_settings where key = 'booking_email_hook_secret' and value <> '')
     ) then
    return new;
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
         and coalesce(price_info.price_type, 'reservation') <> 'free' then
        kind := 'payment_pending';
      else
        kind := 'confirmed';
      end if;
    when 'declined' then
      if tg_op = 'UPDATE' and old.status = 'declined' then return new; end if;
      kind := 'declined';
    when 'cancelled' then
      if tg_op = 'UPDATE' and old.status = 'cancelled' then return new; end if;
      kind := 'cancelled';
    else return new;
  end case;

  update private.booking_email_outbox set state = 'skipped', outcome = 'superseded'
  where request_id = new.id and state = 'pending';

  insert into private.booking_email_outbox (request_id, booking_status, kind)
  values (new.id, new.status, kind);
  return new;
end;
$$;
revoke all on function private.enqueue_booking_email() from public, anon, authenticated;

create trigger plan_requests_enqueue_booking_email
after insert or update of status, paid_at on public.plan_requests
for each row execute function private.enqueue_booking_email();

create function public.claim_booking_emails()
returns table (id text, token uuid, kind text, email text, title text)
language sql security definer set search_path = '' as $$
  with ready as (
    select q.id, private.clean_email(u.email) as email, r.plan_ref,
      r.status is distinct from q.booking_status
        or (q.kind = 'payment_pending' and r.paid_at is not null)
        or exists (
          select 1 from private.booking_email_outbox newer
          where newer.request_id = q.request_id and newer.id > q.id
        ) as stale
    from private.booking_email_outbox q
    join public.plan_requests r on r.id = q.request_id
    join public.users m on m.id = r.user_id
    left join auth.users u on u.id = m.auth_id and u.email_confirmed_at is not null and not m.is_banned
    where q.state = 'pending' and q.next_attempt_at <= now()
      and q.created_at > now() - interval '1 day'
      and not exists (
        select 1 from private.booking_email_outbox active
        where active.request_id = q.request_id and active.state = 'sending'
      )
    order by q.next_attempt_at, q.id
    limit 10
    for update of q skip locked
  ), claimed as (
    update private.booking_email_outbox q
    set state = case when ready.stale or nullif(trim(ready.email), '') is null then 'skipped' else 'sending' end,
        outcome = case when ready.stale then 'superseded'
                       when nullif(trim(ready.email), '') is null then 'no_verified_email' end,
        attempts = q.attempts + 1, claimed_at = now(), claim_token = gen_random_uuid()
    from ready where q.id = ready.id
    returning q.id, q.claim_token, q.kind, q.state, ready.email, ready.plan_ref
  )
  select c.id::text, c.claim_token, c.kind, c.email, private.plan_title(c.plan_ref)
  from claimed c where c.state = 'sending';
$$;
revoke all on function public.claim_booking_emails() from public, anon, authenticated;
grant execute on function public.claim_booking_emails() to service_role;

create function public.finish_booking_email(p_id bigint, p_token uuid, p_outcome text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome is null or p_outcome not in ('accepted', 'rate_limited', 'rejected', 'ambiguous', 'sender_unavailable') then
    raise exception 'Unrecognized email outcome';
  end if;
  update private.booking_email_outbox job
  set state = case
    when p_outcome = 'accepted' then 'sent'
    when p_outcome = 'ambiguous' then 'uncertain'
    when p_outcome in ('rate_limited', 'sender_unavailable') and exists (
      select 1 from private.booking_email_outbox newer
      where newer.request_id = job.request_id and newer.id > job.id
    ) then 'skipped'
    when p_outcome = 'sender_unavailable' or (p_outcome = 'rate_limited' and attempts < 5) then 'pending'
    else 'failed'
  end, outcome = p_outcome, claim_token = null,
    attempts = case when p_outcome = 'sender_unavailable' then greatest(0, attempts - 1) else attempts end,
    next_attempt_at = now() + case when p_outcome = 'sender_unavailable' then interval '15 minutes'
      else interval '2 minutes' * (2 ^ greatest(0, attempts - 1)) end
  where id = p_id and claim_token = p_token and state = 'sending';
  return found;
end;
$$;
revoke all on function public.finish_booking_email(bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.finish_booking_email(bigint, uuid, text) to service_role;

create function private.dispatch_booking_emails()
returns void language plpgsql security definer set search_path = '' as $$
declare
  endpoint text;
  hook_secret text;
begin
  update private.booking_email_outbox set state = 'uncertain', outcome = 'claim_expired', claim_token = null
    where state = 'sending' and claimed_at < now() - interval '10 minutes';
  update private.booking_email_outbox set state = 'skipped', outcome = 'too_old'
    where state = 'pending' and created_at <= now() - interval '1 day';
  delete from private.booking_email_outbox where created_at < now() - interval '30 days';

  if not exists (select 1 from private.booking_email_outbox where state = 'pending' and next_attempt_at <= now()) then
    return;
  end if;
  select value into endpoint from private.app_settings where key = 'booking_email_url';
  select value into hook_secret from private.app_settings where key = 'booking_email_hook_secret';
  if nullif(endpoint, '') is null or nullif(hook_secret, '') is null then return; end if;

  perform net.http_post(url := endpoint, body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Booking-Email-Secret', hook_secret),
    timeout_milliseconds := 25000);
end;
$$;
revoke all on function private.dispatch_booking_emails() from public, anon, authenticated;

select cron.schedule('meetra-booking-emails', '* * * * *', 'select private.dispatch_booking_emails()');

commit;
