-- Payment & Refund Management (admin "Payments" tab).
--  * Reuses public.payments (one row per Razorpay order) and the maker-checker table public.admin_requests.
--  * public.refunds: one row per refund (dashboard, automatic on decline/cancel, or made in the Razorpay dashboard).
--    Status: pending_approval -> processing -> processed | failed; or rejected.
--  * Dashboard refunds: one main admin starts (admin_start_refund), the OTHER approves in Approvals
--    (admin_decide_request -> apply_request -> apply_refund -> edge function pay-refund -> Razorpay Refund API).
--  * Webhook (edge function razorpay-webhook) syncs payment and refund status; events kept in public.payment_events.
--  * Refunds can never add up to more than the captured amount (checked at start, and again by a trigger).
--  * The Razorpay key secret stays in the edge function secrets only.

-- 1. payments: more detail + partial refunds
alter table public.payments add column if not exists method text;
alter table public.payments add column if not exists rzp_email text;
alter table public.payments add column if not exists rzp_contact text;
alter table public.payments add column if not exists error_reason text check (char_length(error_reason) <= 300);
alter table public.payments add column if not exists refunded_amount int not null default 0 check (refunded_amount >= 0);
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check check (status in
  ('created', 'paid', 'refund_pending', 'partially_refunded', 'refunded', 'refund_failed', 'failed'));
alter table public.payments drop constraint if exists payments_refund_cap;
alter table public.payments add constraint payments_refund_cap check (refunded_amount <= amount);

-- 2. refunds (one row per refund)
create table if not exists public.refunds (
  id               bigint generated always as identity primary key,
  payment_id       bigint not null references public.payments (id) on delete restrict,
  amount           int not null check (amount > 0),                 -- paise
  reason           text not null check (char_length(reason) between 3 and 300),
  source           text not null default 'dashboard' check (source in ('dashboard', 'auto', 'razorpay')),
  status           text not null default 'pending_approval'
                   check (status in ('pending_approval', 'processing', 'processed', 'failed', 'rejected')),
  admin_request_id bigint references public.admin_requests (id),
  rzp_refund_id    text unique,
  rzp_status       text,
  error            text check (char_length(error) <= 300),
  requested_by     uuid references public.users (id) on delete set null,
  decided_by       uuid references public.users (id) on delete set null,
  decided_note     text check (char_length(decided_note) <= 500),
  created_at       timestamptz not null default now(),
  decided_at       timestamptz,
  sent_at          timestamptz,
  processed_at     timestamptz,
  updated_at       timestamptz not null default now()
);
create index if not exists refunds_payment_idx on public.refunds (payment_id, created_at desc);
create unique index if not exists refunds_one_open on public.refunds (payment_id) where status in ('pending_approval', 'processing');
drop trigger if exists refunds_set_updated_at on public.refunds;
create trigger refunds_set_updated_at before update on public.refunds for each row execute function private.set_updated_at();
alter table public.refunds enable row level security;
revoke all on public.refunds from anon, authenticated;   -- read only through the admin functions below

-- 3. webhook events (idempotency + audit)
create table if not exists public.payment_events (
  event_id    text primary key,
  event       text not null,
  payload     jsonb not null,
  received_at timestamptz not null default now()
);
alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon, authenticated;

-- 4. maker-checker: refund requests
alter table public.admin_requests drop constraint if exists admin_requests_entity_check;
alter table public.admin_requests add constraint admin_requests_entity_check check (entity in ('event', 'host', 'team', 'refund'));
alter table public.admin_requests drop constraint if exists admin_requests_action_check;
alter table public.admin_requests add constraint admin_requests_action_check
  check (action in ('create', 'update', 'cancel', 'delete', 'activate', 'deactivate', 'add_sub_admin', 'remove_sub_admin', 'refund'));

-- 5. what can still be refunded (captured amount minus waiting, in-progress and done refunds)
create or replace function private.refundable(p_payment bigint)
returns int language sql stable security definer set search_path = '' as $$
  select p.amount - coalesce((select sum(r.amount) from public.refunds r
           where r.payment_id = p.id and r.status in ('pending_approval', 'processing', 'processed')), 0)::int
  from public.payments p where p.id = p_payment
$$;

-- keep payments.refunded_amount / status in step with the refunds, and block over-refunds for good
create or replace function private.refunds_sync()
returns trigger language plpgsql security definer set search_path = '' as $$
declare p public.payments; done int; open_amt int; busy boolean;
begin
  select * into p from public.payments where id = new.payment_id for update;
  select coalesce(sum(amount) filter (where status = 'processed'), 0),
         coalesce(sum(amount) filter (where status in ('pending_approval', 'processing', 'processed')), 0),
         coalesce(bool_or(status = 'processing'), false)
    into done, open_amt, busy from public.refunds where payment_id = new.payment_id;
  if open_amt > p.amount then raise exception 'Refunds can''t add up to more than the amount paid' using errcode = 'check_violation'; end if;
  update public.payments set refunded_amount = done,
    status = case when done >= p.amount then 'refunded'
                  when done > 0 then 'partially_refunded'
                  when busy then 'refund_pending'
                  when new.status = 'failed' then 'refund_failed'
                  when p.status = 'refund_pending' then 'paid'
                  else p.status end,
    refunded_at = case when done > 0 and new.status = 'processed' then coalesce(new.processed_at, now()) else p.refunded_at end
  where id = p.id;
  -- fully refunded: the seat shows "refunded" (only if no other paid payment is on that seat)
  if done >= p.amount and p.request_id is not null and not exists (
      select 1 from public.payments q where q.request_id = p.request_id and q.id <> p.id and q.status in ('paid', 'partially_refunded')) then
    update public.plan_requests set refund_status = 'refunded' where id = p.request_id and refund_status is distinct from 'refunded';
  end if;
  -- an automatic refund that Razorpay later fails: the seat shows "Refund failed" (pay-refund may have said "refunded" on acceptance)
  if tg_op = 'UPDATE' and new.status = 'failed' and new.source = 'auto' and p.request_id is not null then
    update public.plan_requests set refund_status = 'failed' where id = p.request_id and refund_status in ('pending', 'refunded');
  end if;
  return new;
end $$;
drop trigger if exists refunds_sync on public.refunds;
create trigger refunds_sync after insert or update of status, amount on public.refunds
  for each row execute function private.refunds_sync();

-- 6. maker: start a refund (full or partial). Returns the Request ID.
create or replace function public.admin_start_refund(p_payment bigint, p_amount int, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); p public.payments; bal int; rid bigint; r public.admin_requests; lbl text; a uuid;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'Payment not found' using errcode = 'no_data_found'; end if;
  if p.status not in ('paid', 'partially_refunded', 'refund_failed') or p.rzp_payment_id is null or p.paid_at is null then
    raise exception 'Only captured payments can be refunded (this one is %)', replace(p.status, '_', ' '); end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write a reason (at least 3 characters)'; end if;
  if char_length(trim(p_reason)) > 300 then raise exception 'Keep the reason under 300 characters'; end if;
  if exists (select 1 from public.refunds x where x.payment_id = p.id and x.status in ('pending_approval', 'processing')) then
    raise exception 'A refund for this payment is already waiting for approval or in progress'; end if;
  bal := private.refundable(p.id);
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount above 0'; end if;
  if p_amount > bal then raise exception 'Only Rs % can still be refunded', to_char(bal / 100.0, 'FM999999990.00'); end if;
  lbl := 'Rs ' || to_char(p_amount / 100.0, 'FM999999990.00') || ' to ' || coalesce(private.user_name(p.user_id), 'member')
         || ' · ' || coalesce(private.plan_title(p.plan_ref), p.plan_ref);
  insert into public.refunds (payment_id, amount, reason, requested_by) values (p.id, p_amount, trim(p_reason), me) returning id into rid;
  insert into public.admin_requests (entity, action, target_id, target_label, old_value, new_value, maker_id, maker_note)
  values ('refund', 'refund', p.id, lbl,
          jsonb_build_object('paid', p.amount, 'refunded', p.amount - bal),
          jsonb_build_object('refund_id', rid, 'amount', p_amount, 'balance_after', bal - p_amount, 'payment', p.rzp_payment_id, 'reason', trim(p_reason)),
          me, trim(p_reason))
  returning * into r;
  update public.refunds set admin_request_id = r.id where id = rid;
  perform private.log('submitted', 'refund', rid::text, r.req_no || ' refund started: ' || lbl,
    jsonb_build_object('payment_id', p.id, 'rzp_payment_id', p.rzp_payment_id, 'amount', p_amount, 'reason', trim(p_reason), 'req_no', r.req_no));
  for a in select * from private.main_admin_ids() loop
    if a <> me then perform private.notify(a, 'approval', 'Refund approval needed: ' || r.req_no,
      coalesce(private.user_name(me), 'An admin') || ' wants to refund ' || lbl, private.request_link(r.req_no)); end if;
  end loop;
  return r.req_no;
end $$;

-- 7. checker approved -> send to Razorpay (through the pay-refund edge function, after this transaction commits)
create or replace function private.apply_refund(r public.admin_requests)
returns void language plpgsql security definer set search_path = '' as $$
declare rid bigint := (r.new_value ->> 'refund_id')::bigint; url text; secret text;
begin
  select value into url from private.app_settings where key = 'pay_refund_url';
  select value into secret from private.app_settings where key = 'admin_push_secret';
  if url is null or secret is null then raise exception 'Refunds are not set up yet (pay_refund_url missing)'; end if;
  update public.refunds set status = 'processing', decided_by = private.current_user_id(), decided_at = now()
  where id = rid and status = 'pending_approval';
  if not found then raise exception 'This refund is no longer waiting for approval'; end if;
  perform net.http_post(url := url, body := jsonb_build_object('refund_id', rid),
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret), timeout_milliseconds := 8000);
end $$;

create or replace function private.apply_request(r public.admin_requests)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if r.entity = 'event' then perform private.apply_event(r.action, r.target_id, r.new_value);
  elsif r.entity = 'host' then perform private.apply_host(r.action, r.target_id, r.new_value);
  elsif r.entity = 'team' then perform private.apply_team(r.action, r.new_value);
  elsif r.entity = 'refund' then perform private.apply_refund(r);
  end if;
end $$;

-- 8. rejected / withdrawn -> refund row rejected; a rejected refund can't be resubmitted (start a new one)
create or replace function private.refund_request_closed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.entity <> 'refund' or new.status is not distinct from old.status then return new; end if;
  if new.status = 'pending' then
    raise exception 'A rejected refund can''t be sent again. Start a new refund instead.'; end if;
  if new.status in ('rejected', 'withdrawn') then
    update public.refunds set status = 'rejected', decided_by = coalesce(new.checker_id, new.maker_id), decided_at = now(),
      decided_note = case when new.status = 'withdrawn' then 'Withdrawn by the admin who started it' else new.checker_remark end
    where id = (new.new_value ->> 'refund_id')::bigint and status = 'pending_approval';
    if not found then return new; end if;   -- e.g. "Drop it" on an already rejected refund: nothing new to log
    perform private.log(case when new.status = 'withdrawn' then 'withdrawn' else 'rejected' end, 'refund', new.new_value ->> 'refund_id',
      new.req_no || ' refund ' || new.status || ': ' || new.target_label, jsonb_build_object('remark', new.checker_remark));
  elsif new.status = 'approved' then
    perform private.log('approved', 'refund', new.new_value ->> 'refund_id',
      new.req_no || ' refund approved, sent to Razorpay: ' || new.target_label, jsonb_build_object('remark', new.checker_remark));
  end if;
  return new;
end $$;
drop trigger if exists admin_requests_refund_closed on public.admin_requests;
create trigger admin_requests_refund_closed after update of status on public.admin_requests
  for each row execute function private.refund_request_closed();

-- 9. checker: same as 20261123000000, only the maker's notification text is refund-aware
create or replace function public.admin_decide_request(p_id bigint, p_approve boolean, p_remark text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); r public.admin_requests; ev public.custom_plans;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into r from public.admin_requests where id = p_id for update;
  if not found then raise exception 'Request not found' using errcode = 'no_data_found'; end if;
  if r.status <> 'pending' then raise exception '% is already %', r.req_no, r.status; end if;
  if r.maker_id = me then raise exception 'You can''t approve or reject your own request. The other admin has to check it.' using errcode = 'insufficient_privilege'; end if;
  if not p_approve and char_length(trim(coalesce(p_remark, ''))) < 3 then raise exception 'Write a reason for rejecting (at least 3 characters)'; end if;

  if p_approve then
    if r.entity = 'event' and r.action in ('create', 'update') then
      select * into ev from public.custom_plans where id = r.target_id;
      if coalesce((r.new_value ->> 'starts_at')::timestamptz, ev.starts_at) <= now() then
        raise exception 'This event''s start time has already passed. Reject it so the maker can pick a new date.';
      end if;
    end if;
    perform private.apply_request(r);
    update public.admin_requests set status = 'approved', checker_id = me, checker_remark = nullif(trim(p_remark), ''), decided_at = now() where id = p_id;
  else
    update public.admin_requests set status = 'rejected', checker_id = me, checker_remark = trim(p_remark), decided_at = now() where id = p_id;
    if r.entity = 'event' and r.action = 'create' then update public.custom_plans set status = 'draft' where id = r.target_id and status = 'pending'; end if;
  end if;
  perform private.log(case when p_approve then 'approved' else 'rejected' end, 'request', r.req_no,
    r.req_no || ' ' || case when p_approve then 'approved' else 'rejected' end || ': ' || r.action || ' ' || r.entity || ' "' || r.target_label || '"',
    jsonb_build_object('remark', p_remark, 'maker', private.user_name(r.maker_id)));
  perform private.notify(r.maker_id, case when p_approve then 'approved' else 'rejected' end,
    r.req_no || ' ' || case when p_approve then 'approved ✓' else 'rejected' end,
    '"' || r.target_label || '"' || case when not p_approve then ': ' || trim(p_remark)
                                         when r.entity = 'refund' then ' is approved and sent to Razorpay.'
                                         else ' is now live.' end,
    private.request_link(r.req_no));
  return case when p_approve then 'approved' else 'rejected' end;
end $$;

-- 10. automatic refunds (declined, or cancelled before approval) also write refunds rows
create or replace function private.refund_on_decline()
returns trigger language plpgsql security definer set search_path = '' as $$
declare url text; secret text;
begin
  if new.status is not distinct from old.status or new.paid_at is null or new.refund_status is not null then return new; end if;
  if not (new.status = 'declined' or (new.status = 'cancelled' and old.status in ('pending', 'waitlisted'))) then return new; end if;
  select value into url from private.app_settings where key = 'pay_refund_url';
  select value into secret from private.app_settings where key = 'admin_push_secret';
  if url is null or secret is null then return new; end if;
  insert into public.refunds (payment_id, amount, reason, source, status, decided_at)
  select p.id, private.refundable(p.id), case when new.status = 'declined' then 'Seat declined' else 'Cancelled before approval' end, 'auto', 'processing', now()
  from public.payments p
  where p.request_id = new.id and p.status in ('paid', 'partially_refunded', 'refund_failed') and private.refundable(p.id) > 0
    and not exists (select 1 from public.refunds x where x.payment_id = p.id and x.status in ('pending_approval', 'processing'));
  if not found then return new; end if;
  update public.plan_requests set refund_status = 'pending' where id = new.id;
  perform net.http_post(url := url, body := jsonb_build_object('request_id', new.id),
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret), timeout_milliseconds := 8000);
  return new;
exception when others then
  return new;   -- never block the seat decision; an admin can refund from the Payments tab
end $$;

-- 10b. "Check again" for a refund stuck in Processing (edge function was down, Razorpay timed out, ...).
--      Only for an approved refund that Razorpay has not confirmed yet. pay-refund first looks for a Razorpay refund
--      with this row's id in its notes, so checking again can never refund twice. No new approval is needed.
create or replace function public.admin_recheck_refund(p_refund bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.refunds; url text; secret text;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into r from public.refunds where id = p_refund for update;
  if not found then raise exception 'Refund not found' using errcode = 'no_data_found'; end if;
  if r.status <> 'processing' or r.rzp_refund_id is not null then raise exception 'Only a refund still waiting for Razorpay can be checked again'; end if;
  if r.updated_at > now() - interval '2 minutes' then raise exception 'Give Razorpay 2 minutes, then check again'; end if;
  select value into url from private.app_settings where key = 'pay_refund_url';
  select value into secret from private.app_settings where key = 'admin_push_secret';
  if url is null or secret is null then raise exception 'Refunds are not set up yet (pay_refund_url missing)'; end if;
  update public.refunds set sent_at = null, error = null where id = r.id;
  perform private.log('rechecked', 'refund', r.id::text, 'Refund #' || r.id || ' checked again with Razorpay', '{}'::jsonb);
  perform net.http_post(url := url, body := jsonb_build_object('refund_id', r.id),
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret), timeout_milliseconds := 8000);
end $$;

-- 10c. payments refunded before this migration get their refunds row (so balances and totals are right)
insert into public.refunds (payment_id, amount, reason, source, status, rzp_refund_id, rzp_status, decided_at, sent_at, processed_at)
select p.id, p.amount, 'Refunded before refund tracking', 'auto', 'processed', p.refund_id, 'processed', p.refunded_at, p.refunded_at, coalesce(p.refunded_at, now())
from public.payments p
where p.status = 'refunded' and not exists (select 1 from public.refunds x where x.payment_id = p.id);
insert into public.refunds (payment_id, amount, reason, source, status, decided_at)
select p.id, p.amount, 'Refund started before refund tracking', 'auto', 'processing', now()
from public.payments p
where p.status = 'refund_pending' and not exists (select 1 from public.refunds x where x.payment_id = p.id);

-- 11. admin lists + analytics (main admins only)
create or replace function public.admin_payments(p_limit int default 500)
returns table (id bigint, created_at timestamptz, paid_at timestamptz, amount int, refunded_amount int, refundable int, status text,
               method text, rzp_order_id text, rzp_payment_id text, request_id bigint, plan_ref text, plan_title text,
               user_id uuid, customer_name text, customer_email text, customer_phone text, error_reason text, open_refund text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  return query
  select p.id, p.created_at, p.paid_at, p.amount, p.refunded_amount, greatest(private.refundable(p.id), 0), p.status, p.method,
         p.rzp_order_id, p.rzp_payment_id, p.request_id, p.plan_ref, private.plan_title(p.plan_ref), p.user_id,
         private.user_name(p.user_id), coalesce(up.email, p.rzp_email), coalesce(up.phone, p.rzp_contact), p.error_reason,
         (select x.status from public.refunds x where x.payment_id = p.id and x.status in ('pending_approval', 'processing') limit 1)
  from public.payments p left join public.user_private up on up.user_id = p.user_id
  order by p.created_at desc limit least(greatest(p_limit, 1), 2000);
end $$;

create or replace function public.admin_refunds(p_limit int default 500)
returns table (id bigint, payment_id bigint, rzp_payment_id text, amount int, reason text, source text, status text,
               rzp_refund_id text, rzp_status text, error text, req_no text, requested_by text, decided_by text, decided_note text,
               customer_name text, plan_title text, created_at timestamptz, decided_at timestamptz, processed_at timestamptz, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  return query
  select r.id, r.payment_id, p.rzp_payment_id, r.amount, r.reason, r.source, r.status, r.rzp_refund_id, r.rzp_status, r.error,
         q.req_no, private.user_name(r.requested_by), private.user_name(r.decided_by), r.decided_note,
         private.user_name(p.user_id), private.plan_title(p.plan_ref), r.created_at, r.decided_at, r.processed_at,
         coalesce(r.requested_by = private.current_user_id(), false)
  from public.refunds r join public.payments p on p.id = r.payment_id left join public.admin_requests q on q.id = r.admin_request_id
  order by r.created_at desc limit least(greatest(p_limit, 1), 2000);
end $$;

create or replace function public.admin_payments_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare got bigint; back bigint;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select coalesce(sum(amount), 0) into got from public.payments where paid_at is not null;
  select coalesce(sum(amount), 0) into back from public.refunds where status = 'processed';
  return jsonb_build_object(
    'collected', got,
    'successful', (select count(*) from public.payments where paid_at is not null),
    'failed', (select count(*) from public.payments where status = 'failed'),
    'refunded', back,
    'refunds_done', (select count(*) from public.refunds where status = 'processed'),
    'pending_refunds', (select count(*) from public.refunds where status in ('pending_approval', 'processing')),
    'pending_amount', (select coalesce(sum(amount), 0) from public.refunds where status in ('pending_approval', 'processing')),
    'net', got - back);
end $$;

revoke all on function public.admin_start_refund(bigint, int, text) from public, anon;
revoke all on function public.admin_payments(int) from public, anon;
revoke all on function public.admin_refunds(int) from public, anon;
revoke all on function public.admin_payments_summary() from public, anon;
revoke all on function public.admin_recheck_refund(bigint) from public, anon;
grant execute on function public.admin_start_refund(bigint, int, text) to authenticated;
grant execute on function public.admin_payments(int) to authenticated;
grant execute on function public.admin_refunds(int) to authenticated;
grant execute on function public.admin_payments_summary() to authenticated;
grant execute on function public.admin_recheck_refund(bigint) to authenticated;
