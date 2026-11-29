-- Rollback for 20261129040000_payment_refund_management.sql
-- Puts back the functions as they were (20261123000000 / 20261125050000) and drops what the migration added.
-- Refund history in public.refunds is lost. Run only if no refund is "processing" (check: select * from public.refunds where status = 'processing').

begin;

drop trigger if exists admin_requests_refund_closed on public.admin_requests;
drop function if exists private.refund_request_closed();

create or replace function private.apply_request(r public.admin_requests)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if r.entity = 'event' then perform private.apply_event(r.action, r.target_id, r.new_value);
  elsif r.entity = 'host' then perform private.apply_host(r.action, r.target_id, r.new_value);
  elsif r.entity = 'team' then perform private.apply_team(r.action, r.new_value);
  end if;
end $$;
drop function if exists private.apply_refund(public.admin_requests);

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
    '"' || r.target_label || '"' || case when p_approve then ' is now live.' else ': ' || trim(p_remark) end,
    private.request_link(r.req_no));
  return case when p_approve then 'approved' else 'rejected' end;
end $$;

create or replace function private.refund_on_decline()
returns trigger language plpgsql security definer set search_path = '' as $$
declare url text; secret text;
begin
  if new.status is not distinct from old.status or new.paid_at is null or new.refund_status is not null then return new; end if;
  if not (new.status = 'declined' or (new.status = 'cancelled' and old.status in ('pending', 'waitlisted'))) then return new; end if;
  select value into url from private.app_settings where key = 'pay_refund_url';
  select value into secret from private.app_settings where key = 'admin_push_secret';
  if url is null or secret is null then return new; end if;
  update public.payments set status = 'refund_pending' where request_id = new.id and status = 'paid';
  update public.plan_requests set refund_status = 'pending' where id = new.id;
  perform net.http_post(url := url, body := jsonb_build_object('request_id', new.id),
                        headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
                        timeout_milliseconds := 8000);
  return new;
exception when others then
  return new;   -- never block the seat decision; the team can retry from the Razorpay dashboard
end $$;

drop function if exists public.admin_start_refund(bigint, int, text);
drop function if exists public.admin_payments(int);
drop function if exists public.admin_refunds(int);
drop function if exists public.admin_payments_summary();
drop function if exists public.admin_recheck_refund(bigint);

drop trigger if exists refunds_sync on public.refunds;
drop function if exists private.refunds_sync();
drop function if exists private.refundable(bigint);
drop table if exists public.refunds;
-- refund requests go too (the old constraints don't allow entity 'refund')
delete from public.admin_requests where entity = 'refund';
drop table if exists public.payment_events;

alter table public.admin_requests drop constraint if exists admin_requests_entity_check;
alter table public.admin_requests add constraint admin_requests_entity_check check (entity in ('event', 'host', 'team'));
alter table public.admin_requests drop constraint if exists admin_requests_action_check;
alter table public.admin_requests add constraint admin_requests_action_check
  check (action in ('create', 'update', 'cancel', 'delete', 'activate', 'deactivate', 'add_sub_admin', 'remove_sub_admin'));

-- NOTE: a partly refunded payment becomes 'refunded' (the old table has no partial state), so a later decline won't refund the rest
update public.payments set status = 'refunded' where status = 'partially_refunded';
alter table public.payments drop constraint if exists payments_refund_cap;
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check check (status in ('created', 'paid', 'refund_pending', 'refunded', 'refund_failed', 'failed'));
alter table public.payments drop column if exists refunded_amount;
alter table public.payments drop column if exists error_reason;
alter table public.payments drop column if exists rzp_contact;
alter table public.payments drop column if exists rzp_email;
alter table public.payments drop column if exists method;

commit;
