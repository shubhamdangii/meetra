-- Main admins are independent (owner's decision, 30 Nov 2026).
-- Every admin change (events, hosts, team, refunds) is applied the moment one main admin makes it.
-- The request row is still written (status 'approved', checker = maker) so Approvals/Activity keep the full history,
-- and the other main admin gets an FYI notification (kind 'info'), not an approval request.
-- Old requests that are still pending can be approved or rejected by any main admin (the maker too);
-- withdraw / edit & resubmit stay with the admin who made them.
-- Rollback: re-run admin_submit_request + admin_resubmit_request (20261123000000), admin_start_refund + admin_decide_request (20261129040000),
--           add the constraint back: alter table public.admin_requests add constraint admin_requests_no_self_check
--           check (checker_id is null or checker_id <> maker_id) not valid;

alter table public.admin_requests drop constraint if exists admin_requests_no_self_check;

create or replace function private.approve_now(r public.admin_requests)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); ev public.custom_plans; a uuid;
begin
  if r.entity = 'event' and r.action in ('create', 'update') then
    select * into ev from public.custom_plans where id = r.target_id;
    if coalesce((r.new_value ->> 'starts_at')::timestamptz, ev.starts_at) <= now() then
      raise exception 'This event''s start time has already passed. Pick a later date or time.';
    end if;
  end if;
  perform private.apply_request(r);
  update public.admin_requests set status = 'approved', checker_id = me, decided_at = now() where id = r.id;
  if r.entity <> 'refund' then   -- refunds are logged by the refund_request_closed trigger
  perform private.log('approved', 'request', r.req_no,
    r.req_no || ' done: ' || r.action || ' ' || r.entity || ' "' || r.target_label || '" (one main admin)',
    jsonb_build_object('maker', private.user_name(me)));
  end if;
  for a in select * from private.main_admin_ids() loop
    if a <> me then
      perform private.notify(a, 'info', 'FYI ' || r.req_no || ': ' || coalesce(private.user_name(me), 'An admin') || ' made a change',
        replace(r.action, '_', ' ') || ' ' || r.entity || ' "' || r.target_label || '"' ||
        case when r.entity = 'refund' then ' · sent to Razorpay' else ' · live now' end,
        private.request_link(r.req_no));
    end if;
  end loop;
end $$;
revoke all on function private.approve_now(public.admin_requests) from public, anon, authenticated;

create or replace function public.admin_submit_request(p_entity text, p_action text, p_target bigint, p_payload jsonb, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); r public.admin_requests; ev public.custom_plans; h public.host_profiles; lbl text; oldv jsonb; newv jsonb := coalesce(p_payload, '{}'::jsonb); a uuid;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  if p_entity = 'event' then
    select * into ev from public.custom_plans where id = p_target;
    if not found or ev.deleted_at is not null then raise exception 'Event not found' using errcode = 'no_data_found'; end if;
    lbl := ev.title;
    if p_action = 'create' then
      if ev.status <> 'draft' then raise exception 'Only drafts can be sent for approval (this one is %)', ev.status; end if;
      newv := private.event_fields(ev); oldv := null;
    elsif p_action = 'update' then
      newv := newv - 'host_name';
      oldv := (select jsonb_object_agg(k, private.event_fields(ev) -> k) from jsonb_object_keys(newv) k);
      if private.jsonb_diff(oldv, newv) = '{}'::jsonb then raise exception 'Nothing changed'; end if;
    elsif p_action in ('cancel', 'delete') then
      oldv := jsonb_build_object('status', ev.status);
      if p_action = 'cancel' and char_length(trim(coalesce(newv ->> 'reason', ''))) < 3 then raise exception 'Write a reason for cancelling'; end if;
      if p_action = 'delete' and exists (select 1 from public.plan_requests pr where pr.plan_ref = ev.plan_ref and pr.status in ('approved', 'attended')) then
        raise exception 'This event has confirmed bookings, so it can''t be deleted. Cancel it instead.' using errcode = 'check_violation';
      end if;
    else raise exception 'Unknown action'; end if;
  elsif p_entity = 'host' then
    if p_action = 'create' then
      lbl := coalesce(trim(newv ->> 'name'), 'New host');
    else
      select * into h from public.host_profiles where id = p_target;
      if not found or h.deleted_at is not null then raise exception 'Host not found' using errcode = 'no_data_found'; end if;
      lbl := h.name;
      if p_action = 'update' then
        oldv := (select jsonb_object_agg(k, private.host_fields(h) -> k) from jsonb_object_keys(newv) k);
        if private.jsonb_diff(oldv, newv) = '{}'::jsonb then raise exception 'Nothing changed'; end if;
      else oldv := jsonb_build_object('status', h.status); end if;
    end if;
  elsif p_entity = 'team' then
    lbl := coalesce(newv ->> 'email', newv ->> 'name', 'Sub-admin') || ' · ' || coalesce(newv ->> 'city', '');
  else raise exception 'Unknown entity'; end if;

  if p_target is not null and exists (select 1 from public.admin_requests x where x.entity = p_entity and x.target_id = p_target and x.status = 'pending') then
    raise exception 'There is already a pending request for this %. Wait for it to be approved or rejected.', p_entity;
  end if;

  r.entity := p_entity; r.action := p_action; r.target_id := p_target; r.new_value := newv;
  perform private.dry_run(r);   -- raises the real problem (dates, overlap, …) right away

  insert into public.admin_requests (entity, action, target_id, target_label, old_value, new_value, maker_id, maker_note)
  values (p_entity, p_action, p_target, lbl, oldv, newv, me, nullif(trim(p_note), ''))
  returning * into r;
  if p_entity = 'event' and p_action = 'create' then update public.custom_plans set status = 'pending' where id = p_target; end if;

  perform private.log('submitted', 'request', r.req_no, r.req_no || ' submitted: ' || p_action || ' ' || p_entity || ' "' || lbl || '"',
                      jsonb_build_object('old', oldv, 'new', newv, 'target_id', p_target, 'entity', p_entity));
  perform private.approve_now(r);   -- main admins are independent: live at once, the other admin gets an FYI
  return r.req_no;
end $$;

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
  perform private.approve_now(r);   -- sent to Razorpay at once (owner's decision, 30 Nov); the other admin gets an FYI
  return r.req_no;
end $$;

create or replace function public.admin_decide_request(p_id bigint, p_approve boolean, p_remark text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); r public.admin_requests; ev public.custom_plans;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into r from public.admin_requests where id = p_id for update;
  if not found then raise exception 'Request not found' using errcode = 'no_data_found'; end if;
  if r.status <> 'pending' then raise exception '% is already %', r.req_no, r.status; end if;
  -- old requests from the maker-checker days: any main admin may decide them now, the maker too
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

create or replace function public.admin_resubmit_request(p_id bigint, p_payload jsonb default null, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); r public.admin_requests; ev public.custom_plans; newv jsonb; a uuid;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into r from public.admin_requests where id = p_id for update;
  if not found then raise exception 'Request not found' using errcode = 'no_data_found'; end if;
  if r.maker_id <> me then raise exception 'Only the admin who made this request can resubmit it' using errcode = 'insufficient_privilege'; end if;
  if r.status <> 'rejected' then raise exception 'Only rejected requests can be resubmitted'; end if;
  if r.target_id is not null and exists (select 1 from public.admin_requests x where x.entity = r.entity and x.target_id = r.target_id and x.status = 'pending') then
    raise exception 'There is already a pending request for this %', r.entity;
  end if;
  newv := coalesce(p_payload, r.new_value);
  if r.entity = 'event' and r.action = 'create' then
    -- the draft itself holds the new values
    select * into ev from public.custom_plans where id = r.target_id;
    ev := private.event_merge(ev, newv);
    update public.custom_plans set title = ev.title, category = ev.category, city_slug = ev.city_slug, host_id = ev.host_id,
      starts_at = ev.starts_at, ends_at = ev.ends_at, booking_closes_at = ev.booking_closes_at, area = ev.area, price = ev.price,
      price_type = ev.price_type, seats = ev.seats, emoji = ev.emoji, blurb = ev.blurb, steps = ev.steps, tags = ev.tags
    where id = r.target_id;
    select * into ev from public.custom_plans where id = r.target_id;
    newv := private.event_fields(ev);
  end if;
  r.new_value := newv;
  perform private.dry_run(r);
  update public.admin_requests set new_value = newv, status = 'pending', checker_id = null, decided_at = null,
    maker_note = coalesce(nullif(trim(p_note), ''), maker_note), resubmits = resubmits + 1,
    target_label = case when r.entity = 'event' and newv ? 'title' then newv ->> 'title' when r.entity = 'host' and newv ? 'name' then newv ->> 'name' else target_label end
  where id = p_id;
  if r.entity = 'event' and r.action = 'create' then update public.custom_plans set status = 'pending' where id = r.target_id; end if;
  perform private.log('resubmitted', 'request', r.req_no, r.req_no || ' edited and resubmitted', jsonb_build_object('new', newv));
  select * into r from public.admin_requests where id = p_id;
  perform private.approve_now(r);   -- an edited old request goes live at once too
  return r.req_no;
end $$;

revoke all on function public.admin_submit_request(text, text, bigint, jsonb, text) from public, anon;
grant execute on function public.admin_submit_request(text, text, bigint, jsonb, text) to authenticated;
revoke all on function public.admin_start_refund(bigint, int, text) from public, anon;
grant execute on function public.admin_start_refund(bigint, int, text) to authenticated;
revoke all on function public.admin_decide_request(bigint, boolean, text) from public, anon;
grant execute on function public.admin_decide_request(bigint, boolean, text) to authenticated;
