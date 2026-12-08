-- PREPARE ONLY. Enforcement remains OFF until both main admins enroll and activation is explicitly approved.
-- All security decisions use server-side auth.uid(), signed JWT claims and private DB state.
begin;
create table private.admin_security_config (
  singleton boolean primary key default true check(singleton),
  enforced boolean not null default false
);
insert into private.admin_security_config(singleton,enforced) values(true,false);
create table private.admin_identity_bindings (
  email text primary key references public.main_admin_emails(email) on delete cascade,
  auth_id uuid unique not null references auth.users(id) on delete cascade
);
-- Bind existing confirmed identities; never auto-bind a future account with the same email.
insert into private.admin_identity_bindings(email,auth_id)
select m.email,a.id from public.main_admin_emails m
join auth.users a on lower(a.email)=m.email and a.email_confirmed_at is not null
join public.users u on u.auth_id=a.id and not u.is_banned;
do $$ begin
  if (select count(*) from private.admin_identity_bindings) <> (select count(*) from public.main_admin_emails)
     or (select count(*) from private.admin_identity_bindings) < 2 then
    raise exception 'Both main admin identities must exist and be confirmed before preparation';
  end if;
end $$;
create table private.admin_security_sessions (
  session_id uuid primary key,
  auth_id uuid not null references auth.users(id) on delete cascade,
  verified_at timestamptz not null,
  first_verified_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index on private.admin_security_sessions(auth_id);
create table private.admin_security_events (
  id bigint generated always as identity primary key,
  auth_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid,
  action text not null check(action in ('new_session','verified','locked','revoked')),
  created_at timestamptz not null default now()
);
create index on private.admin_security_events(auth_id,created_at desc);
alter table private.admin_security_config enable row level security;
alter table private.admin_identity_bindings enable row level security;
alter table private.admin_security_sessions enable row level security;
alter table private.admin_security_events enable row level security;
revoke all on private.admin_security_config,private.admin_identity_bindings,private.admin_security_sessions,private.admin_security_events from public,anon,authenticated;

create function private.admin_security_enforced() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((select enforced from private.admin_security_config where singleton),true)
$$;
create function private.admin_main_identity() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.users u join auth.users a on a.id=u.auth_id
    join private.admin_identity_bindings b on b.auth_id=a.id and b.email=lower(a.email)
    join public.main_admin_emails m on m.email=b.email
    where a.id=auth.uid() and not u.is_banned and a.email_confirmed_at is not null)
$$;
create function private.admin_team_identity() returns boolean
language sql stable security definer set search_path='' as $$
  select private.admin_main_identity() or exists(
    select 1 from public.city_admins ca join public.users u on u.id=ca.user_id
    join auth.users a on a.id=u.auth_id
    where a.id=auth.uid() and not u.is_banned and a.email_confirmed_at is not null)
$$;
create function private.admin_session_id() returns uuid
language sql stable set search_path='' as $$
  select case when coalesce(auth.jwt()->>'session_id','') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then (auth.jwt()->>'session_id')::uuid else null end
$$;
create function private.admin_totp_at() returns timestamptz
language sql stable set search_path='' as $$
  select max(to_timestamp((v->>'timestamp')::double precision))
  from jsonb_array_elements(case when jsonb_typeof(auth.jwt()->'amr')='array' then auth.jwt()->'amr' else '[]'::jsonb end) v
  where v->>'method'='totp' and coalesce(v->>'timestamp','') ~ '^[0-9]{1,11}$'
$$;
create function private.admin_verified_session() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(auth.jwt()->>'aal'='aal2',false)
    and exists(select 1 from auth.sessions s where s.id=private.admin_session_id() and s.user_id=auth.uid())
    and exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.factor_type='totp' and f.status='verified')
    and exists(select 1 from private.admin_security_sessions s
      where s.session_id=private.admin_session_id() and s.auth_id=auth.uid() and s.revoked_at is null
        and s.verified_at > now()-interval '30 minutes'
        and s.verified_at <= now()+interval '5 seconds'
        and private.admin_totp_at() >= s.verified_at)
$$;
create function private.admin_recent_verification() returns boolean
language sql stable security definer set search_path='' as $$
  select not private.admin_security_enforced() or (private.admin_verified_session() and exists(
    select 1 from private.admin_security_sessions s where s.session_id=private.admin_session_id()
      and s.auth_id=auth.uid() and s.verified_at > now()-interval '5 minutes'))
$$;

-- No client-supplied identity, time or assurance level. Registration cannot renew from a stale token.
create function public.admin_security_unlock() returns boolean
language plpgsql security definer set search_path='' as $$
declare sid uuid:=private.admin_session_id(); t timestamptz:=private.admin_totp_at(); oldrow private.admin_security_sessions; was_new boolean;
begin
  if not private.admin_team_identity() or coalesce(auth.jwt()->>'aal','') <> 'aal2'
     or sid is null or t is null or t <= now()-interval '2 minutes' or t > now()+interval '5 seconds'
     or not exists(select 1 from auth.sessions where id=sid and user_id=auth.uid())
     or not exists(select 1 from auth.mfa_factors where user_id=auth.uid() and factor_type='totp' and status='verified') then
    raise exception 'Fresh authenticator verification required' using errcode='insufficient_privilege';
  end if;
  -- Serialize unlock/revoke for this session; replay cannot extend its expiry.
  perform pg_advisory_xact_lock(hashtextextended(sid::text,0));
  select * into oldrow from private.admin_security_sessions where session_id=sid for update;
  was_new:=not found;
  if not was_new and (oldrow.auth_id<>auth.uid() or oldrow.revoked_at is not null) then
    raise exception 'Session revoked. Sign in again.' using errcode='insufficient_privilege';
  end if;
  if not was_new and t <= oldrow.verified_at then return private.admin_verified_session(); end if;
  insert into private.admin_security_sessions(session_id,auth_id,verified_at) values(sid,auth.uid(),t)
    on conflict(session_id) do update set verified_at=excluded.verified_at;
  insert into private.admin_security_events(auth_id,session_id,action) values(auth.uid(),sid,case when was_new then 'new_session' else 'verified' end);
  if was_new then
    insert into public.admin_notifications(user_id,kind,title,body,link)
      values(private.current_user_id(),'admin_security','Admin session verified','A new admin session was verified. If this was not you, revoke it and secure your account.','/admin/');
  end if;
  return true;
end $$;

create function public.admin_security_status() returns table(eligible boolean, unlocked boolean, enforced boolean, expires_at timestamptz, recent boolean)
language sql stable security definer set search_path='' as $$
  select private.admin_team_identity(), private.admin_team_identity() and private.admin_verified_session(),
    private.admin_security_enforced(),
    case when private.admin_team_identity() and private.admin_verified_session() then
      (select s.verified_at+interval '30 minutes' from private.admin_security_sessions s where s.session_id=private.admin_session_id()) end,
    private.admin_team_identity() and private.admin_verified_session() and exists(select 1 from private.admin_security_sessions s where s.session_id=private.admin_session_id() and s.verified_at>now()-interval '5 minutes')
$$;
create function public.admin_security_sessions() returns table(session_id uuid, verified_at timestamptz, current_session boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.admin_team_identity() or not private.admin_verified_session() then raise exception 'Verify admin session first' using errcode='insufficient_privilege'; end if;
  return query select s.session_id,s.verified_at,s.session_id=private.admin_session_id()
  from private.admin_security_sessions s join auth.sessions a on a.id=s.session_id and a.user_id=s.auth_id
  where s.auth_id=auth.uid() and s.revoked_at is null and s.verified_at>now()-interval '30 minutes' order by s.verified_at desc;
end $$;
create function public.admin_security_revoke(p_session_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  -- A current session can lock itself even after expiry. Revoking other sessions needs fresh verified access.
  if not private.admin_team_identity() or (p_session_id is distinct from private.admin_session_id() and not (private.admin_verified_session() and exists(select 1 from private.admin_security_sessions s where s.session_id=private.admin_session_id() and s.auth_id=auth.uid() and s.verified_at>now()-interval '5 minutes'))) then
    raise exception 'Verify admin session first' using errcode='insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_session_id::text,0));
  update private.admin_security_sessions set revoked_at=now() where session_id=p_session_id and auth_id=auth.uid() and revoked_at is null;
  if found then insert into private.admin_security_events(auth_id,session_id,action) values(auth.uid(),p_session_id,case when p_session_id=private.admin_session_id() then 'locked' else 'revoked' end); end if;
  return true;
end $$;
create function public.admin_security_history() returns table(action text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.admin_team_identity() or not private.admin_verified_session() then raise exception 'Verify admin session first' using errcode='insufficient_privilege'; end if;
  return query select e.action,e.created_at from private.admin_security_events e where e.auth_id=auth.uid() order by e.created_at desc limit 30;
end $$;
revoke all on function private.admin_security_enforced(),private.admin_main_identity(),private.admin_team_identity(),private.admin_session_id(),private.admin_totp_at(),private.admin_verified_session(),private.admin_recent_verification() from public,anon,authenticated;
revoke all on function public.admin_security_status(),public.admin_security_unlock(),public.admin_security_sessions(),public.admin_security_revoke(uuid),public.admin_security_history() from public,anon,authenticated;
grant execute on function public.admin_security_status(),public.admin_security_unlock(),public.admin_security_sessions(),public.admin_security_revoke(uuid),public.admin_security_history() to authenticated;

-- Core permission helpers: rollout flag intentionally false in this migration.
create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path='' as $$
  select case when private.admin_security_enforced() then private.admin_main_identity() and private.admin_verified_session()
  else exists(select 1 from public.users u join auth.users au on au.id=u.auth_id
  where u.auth_id=auth.uid() and not u.is_banned and au.email_confirmed_at is not null
  and lower(au.email) in (select m.email from public.main_admin_emails m)) end
$$;
create or replace function private.is_city_admin(p_city text) returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_admin() or ( (not private.admin_security_enforced() or private.admin_verified_session()) and exists(
    select 1 from public.city_admins ca join public.users u on u.id=ca.user_id join auth.users a on a.id=u.auth_id
    where u.auth_id=auth.uid() and not u.is_banned and ca.city_slug=p_city
      and (not private.admin_security_enforced() or a.email_confirmed_at is not null)))
$$;
create or replace function private.is_team() returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_admin() or ((not private.admin_security_enforced() or private.admin_verified_session()) and exists(
    select 1 from public.city_admins ca join public.users u on u.id=ca.user_id join auth.users a on a.id=u.auth_id
    where u.auth_id=auth.uid() and not u.is_banned and (not private.admin_security_enforced() or a.email_confirmed_at is not null)))
$$;
-- Membership metadata only, not authorization: keeps admin navigation visible before enrollment.
create or replace function public.my_team_access() returns table(is_super boolean,cities text[])
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and exists(select 1 from public.sub_admin_invites i join auth.users a on lower(a.email)=i.email where a.id=auth.uid()) then
    perform private.claim_sub_admin_invites(auth.uid());
  end if;
  return query select private.admin_main_identity(),
    case when private.admin_main_identity() then (select coalesce(array_agg(c.slug order by c.slug),'{}') from public.cities c)
      else (select coalesce(array_agg(ca.city_slug order by ca.city_slug),'{}') from public.city_admins ca join public.users u on u.id=ca.user_id
        join auth.users a on a.id=u.auth_id where a.id=auth.uid() and a.email_confirmed_at is not null and not u.is_banned) end;
end $$;

create or replace function public.admin_submit_request(p_entity text, p_action text, p_target bigint, p_payload jsonb, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); r public.admin_requests; ev public.custom_plans; h public.host_profiles; lbl text; oldv jsonb; newv jsonb := coalesce(p_payload, '{}'::jsonb); a uuid;
begin
  if (p_entity = 'team') and not private.admin_recent_verification() then raise exception 'Recent authenticator verification required. Verify again in Admin security.' using errcode='insufficient_privilege'; end if;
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
  if (true) and not private.admin_recent_verification() then raise exception 'Recent authenticator verification required. Verify again in Admin security.' using errcode='insufficient_privilege'; end if;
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
  if (true) and not private.admin_recent_verification() then raise exception 'Recent authenticator verification required. Verify again in Admin security.' using errcode='insufficient_privilege'; end if;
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
    r.target_label || ': ' || case when p_approve then 'approved ✓' else 'rejected' end,
    '"' || r.target_label || '"' || case when not p_approve then ': ' || trim(p_remark)
                                         when r.entity = 'refund' then ' is approved and sent to Razorpay.'
                                         else ' is now live.' end,
    private.request_link(r.req_no));
  return case when p_approve then 'approved' else 'rejected' end;
end $$;

create or replace function public.admin_recheck_refund(p_refund bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.refunds; url text; secret text;
begin
  if (true) and not private.admin_recent_verification() then raise exception 'Recent authenticator verification required. Verify again in Admin security.' using errcode='insufficient_privilege'; end if;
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

create or replace function public.admin_resubmit_request(p_id bigint, p_payload jsonb default null, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); r public.admin_requests; ev public.custom_plans; newv jsonb; a uuid;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into r from public.admin_requests where id = p_id for update;
  if not found then raise exception 'Request not found' using errcode = 'no_data_found'; end if;
  if r.entity in ('team','refund') and not private.admin_recent_verification() then raise exception 'Recent authenticator verification required. Verify again in Admin security.' using errcode='insufficient_privilege'; end if;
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

create or replace function public.admin_plan_ideas()
returns table (id bigint, city_slug text, title text, description text, best_time text, status text, member_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_team()
    then raise exception 'Team only' using errcode = 'insufficient_privilege'; end if;
  return query select i.id, i.city_slug, i.title, i.description, i.best_time, i.status,
    case when i.user_id is null then null else private.user_name(i.user_id) end, i.created_at
  from public.plan_ideas i where private.is_admin() or private.is_city_admin(i.city_slug)
  order by (i.status in ('planned', 'declined')), i.created_at desc limit 500;
end $$;
-- Admin FYI recipients must also be pinned identities after activation.
create or replace function private.main_admin_ids()
returns setof uuid language sql stable security definer set search_path='' as $$
  select u.id from public.users u join auth.users a on a.id=u.auth_id
  join public.main_admin_emails m on m.email=lower(a.email)
  where not u.is_banned and a.email_confirmed_at is not null
    and (not private.admin_security_enforced() or exists(select 1 from private.admin_identity_bindings b where b.auth_id=a.id and b.email=m.email))
$$;
-- Security alerts stay readable by the affected account even when its grant expires.
-- Operational notification details require MFA.
drop policy if exists admin_notif_read on public.admin_notifications;
create policy admin_notif_read on public.admin_notifications for select to authenticated
  using (user_id = (select private.current_user_id()) and (kind='admin_security' or private.is_team()));
create or replace function public.admin_notifications_mark_read(p_ids bigint[] default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.admin_notifications set read_at=now()
  where user_id=private.current_user_id() and read_at is null and (p_ids is null or id=any(p_ids))
    and (kind='admin_security' or private.is_team());
end $$;
commit;
