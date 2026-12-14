-- Direct member-to-host promotion by a recently verified main admin.
-- All changes and the member's single in-app notice commit atomically.
-- External channels remain OFF until their own tested sender is configured.
begin;
set local lock_timeout='5s';

alter table private.booking_whatsapp_subscriptions add column host_updates_opted_in_at timestamptz;
create function private.reset_host_whatsapp_consent() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.subscription_id is distinct from old.subscription_id then
    new.host_updates_opted_in_at:=null;
  end if;
  return new;
end $$;
create trigger reset_host_whatsapp_consent before update of subscription_id on private.booking_whatsapp_subscriptions
for each row execute function private.reset_host_whatsapp_consent();
revoke all on function private.reset_host_whatsapp_consent() from public,anon,authenticated;

-- Booking consent did not cover a change of account role. Explicit separate opt-in;
-- disconnecting or replacing the verified subscription also revokes this consent.
create function public.my_host_whatsapp_preference() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((select host_updates_opted_in_at is not null
    from private.booking_whatsapp_subscriptions where user_id=private.current_user_id()),false)
$$;
create function public.set_host_whatsapp_preference(p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid:=private.current_user_id();
begin
  if me is null or p_enabled is null then raise exception 'Sign in first' using errcode='42501'; end if;
  update private.booking_whatsapp_subscriptions
  set host_updates_opted_in_at=case when p_enabled then coalesce(host_updates_opted_in_at,now()) end
  where user_id=me;
  if not found then raise exception 'Connect and verify WhatsApp first'; end if;
  return p_enabled;
end $$;
revoke all on function public.my_host_whatsapp_preference(),public.set_host_whatsapp_preference(boolean) from public,anon;
grant execute on function public.my_host_whatsapp_preference(),public.set_host_whatsapp_preference(boolean) to authenticated;

create table private.host_promotion_outbox (
  id bigint generated always as identity primary key,
  host_id bigint not null references public.host_profiles(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  auth_id uuid not null,
  channel text not null check(channel in ('email','whatsapp')),
  subscription_id uuid, host_consent_at timestamptz,
  state text not null check(state in ('pending','sending','sent','accepted','delivered','read','skipped','disabled','failed','uncertain')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz, claim_token uuid, outcome text,
  provider_message_id text unique,
  unique(host_id,channel)
);
alter table private.host_promotion_outbox enable row level security;
revoke all on private.host_promotion_outbox from public,anon,authenticated;
create index host_promotion_pending on private.host_promotion_outbox(channel,next_attempt_at,id) where state='pending';

create function private.host_promotion_channel_on(p_channel text) returns boolean
language sql stable security definer set search_path='' as $$
  select case p_channel when 'email' then exists(select 1 from private.app_settings where key='host_promotion_email_enabled' and value='true')
    when 'whatsapp' then private.booking_whatsapp_enabled() and exists(select 1 from private.app_settings where key='host_promotion_whatsapp_enabled' and value='true')
    else false end
$$;

-- Current recipient is never taken from the admin/browser or a mutable public profile.
-- A phone subscription must still be the original, separately opted-in subscription.
create function private.host_promotion_recipient(p_job private.host_promotion_outbox) returns text
language sql stable security definer set search_path='' as $$
  select case p_job.channel
    when 'email' then private.clean_email(a.email)
    when 'whatsapp' then s.phone end
  from public.host_profiles h
  join public.users u on u.id=h.user_id and not u.is_banned and u.auth_id=p_job.auth_id
  join auth.users a on a.id=u.auth_id and a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until<=now())
  left join private.booking_whatsapp_subscriptions s on s.user_id=u.id and s.subscription_id=p_job.subscription_id
    and s.host_updates_opted_in_at=p_job.host_consent_at
  where h.id=p_job.host_id and h.user_id=p_job.user_id and h.status='active' and h.deleted_at is null
    and not h.account_reapproval_required
$$;

create function public.admin_promote_user_to_host(p_user_id uuid,p_auth_id uuid,p_city text,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u public.users; a auth.users; h public.host_profiles; app public.host_applications;
  sid uuid; consent_at timestamptz; em text; email_state text; wa_state text; nid bigint;
begin
  if not private.is_admin() then raise exception 'Main admin required' using errcode='42501'; end if;
  if not private.admin_recent_verification() then raise exception 'Recent authenticator verification required. Verify again in Admin security.' using errcode='42501'; end if;
  if length(trim(coalesce(p_note,''))) not between 3 and 500 then raise exception 'Enter a reason (3 to 500 characters)' using errcode='22023'; end if;
  -- Serialise same-user promotions and the existing account deletion/restore flow.
  select * into u from public.users where id=p_user_id and auth_id=p_auth_id and not is_banned for update;
  if not found then raise exception 'Eligible member account not found' using errcode='42501'; end if;
  select * into a from auth.users where id=u.auth_id and email_confirmed_at is not null and (banned_until is null or banned_until<=now());
  if not found then raise exception 'Verified, active login required' using errcode='42501'; end if;
  select * into h from public.host_profiles where user_id=u.id and deleted_at is null;
  if found then
    if h.status<>'active' or h.account_reapproval_required then raise exception 'Use Manage hosts or Restore previous host access'; end if;
    return jsonb_build_object('created',false,'host_id',h.id);
  end if;
  if not exists(select 1 from public.cities where slug=p_city and is_live) then raise exception 'Choose an active host city' using errcode='22023'; end if;
  if char_length(trim(u.display_name))<2 then raise exception 'The member needs a valid public display name'; end if;
  em:=private.clean_email(a.email);
  -- Direct promotion must never bypass revoked-account reapproval or a pending invitation.
  if exists(select 1 from public.host_profiles x where x.deleted_at is null
    and (lower(x.email)=lower(a.email) or x.account_reapproval_email=lower(a.email))) then
    raise exception 'An existing host record matches this login. Review it in Manage hosts or Restore previous host access.';
  end if;
  -- Keep a pre-existing application consistent, without assigning its requested event.
  select * into app from public.host_applications where user_id=u.id
    and status in ('applied','shortlisted','call_scheduled','trial','waitlisted') for update;
  if exists(select 1 from public.admin_requests r where r.entity='host' and r.action='create' and r.status='pending'
    and (r.new_value->>'user_id'=u.id::text or lower(r.new_value->>'email')=lower(a.email) or r.new_value->>'application_id'=app.id::text)) then
    raise exception 'A host approval is already pending. Resolve it in Approvals first.';
  end if;

  -- Use the existing member-visible approval kind. If there is an open application,
  -- its existing trigger sees this just-created notice and suppresses a duplicate.
  perform private.notify(u.id,'host_app_approved','Congratulations! You’re a Minglos Host 🎉',
    'The Minglos Team has made you a host. Welcome to the team! Your Host desk is ready.','/host/');
  nid:=private.apply_host('create',null,jsonb_build_object(
    'name',trim(u.display_name),'city_slug',p_city,'bio',left(coalesce(u.bio,''),400),
    'photo_url',u.avatar_url,'email',em,'gallery','[]'::jsonb,'user_id',u.id,
    'application_id',app.id,'event_choice','none'));
  select subscription_id,host_updates_opted_in_at into sid,consent_at from private.booking_whatsapp_subscriptions
    where user_id=u.id and host_updates_opted_in_at is not null;
  email_state:=case when em is null then 'skipped' when private.host_promotion_channel_on('email') then 'pending' else 'disabled' end;
  wa_state:=case when not private.host_promotion_channel_on('whatsapp') then 'disabled' when sid is null then 'skipped' else 'pending' end;
  insert into private.host_promotion_outbox(host_id,user_id,auth_id,channel,subscription_id,host_consent_at,state,outcome)
  values(nid,u.id,a.id,'email',null,null,email_state,case when em is null then 'no_verified_email' end),
    (nid,u.id,a.id,'whatsapp',sid,consent_at,wa_state,case when wa_state='skipped' then 'no_host_update_consent' end);
  perform private.log('approved','host',nid::text,'Member promoted directly to host',
    jsonb_build_object('user_id',u.id,'city',p_city,'reason',trim(p_note),'application_id',app.id,'email',email_state,'whatsapp',wa_state));
  return jsonb_build_object('created',true,'host_id',nid,'email',email_state,'whatsapp',wa_state);
end $$;
revoke all on function public.admin_promote_user_to_host(uuid,uuid,text,text) from public,anon;
grant execute on function public.admin_promote_user_to_host(uuid,uuid,text,text) to authenticated;

-- Service-only queue; disabled promotions are never replayed or backfilled.
create function public.claim_host_promotion_notifications(p_channel text)
returns table(id text,token uuid,recipient text,name text)
language plpgsql security definer set search_path='' as $$
begin
  if not private.host_promotion_channel_on(p_channel) then return; end if;
  update private.host_promotion_outbox q set state='uncertain',outcome='claim_expired',claim_token=null
    where q.channel=p_channel and q.state='sending' and q.claimed_at<now()-interval '10 minutes';
  update private.host_promotion_outbox q set state='skipped',outcome='expired'
    where q.channel=p_channel and q.state='pending' and q.created_at<=now()-interval '1 day';
  return query
  with ready as (
    select q.id,private.host_promotion_recipient(q) as destination,h.name as host_name
    from private.host_promotion_outbox q join public.host_profiles h on h.id=q.host_id
    where q.channel=p_channel and q.state='pending' and q.next_attempt_at<=now() and q.created_at>now()-interval '1 day'
    order by q.next_attempt_at,q.id limit 3 for update of q skip locked
  ), claimed as (
    update private.host_promotion_outbox q set state=case when ready.destination is null then 'skipped' else 'sending' end,
      outcome=case when ready.destination is null then 'no_current_recipient' end, attempts=q.attempts+1,claimed_at=now(),claim_token=gen_random_uuid()
    from ready where q.id=ready.id
    returning q.id,q.claim_token,q.state,ready.destination,ready.host_name
  ) select c.id::text,c.claim_token,c.destination,c.host_name from claimed c where c.state='sending';
end $$;
create function public.host_promotion_notification_current(p_id bigint,p_token uuid,p_recipient text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.host_promotion_outbox q where q.id=p_id and q.claim_token=p_token and q.state='sending'
    and private.host_promotion_channel_on(q.channel) and private.host_promotion_recipient(q)=p_recipient)
$$;
create function public.finish_host_promotion_notification(p_id bigint,p_token uuid,p_outcome text,p_message_id text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_outcome is null or p_outcome not in ('accepted','skipped','rejected','ambiguous','rate_limited','unconfigured') then raise exception 'Invalid delivery outcome'; end if;
  if p_outcome='accepted' and p_message_id is not null then
    if length(p_message_id)>512 then raise exception 'Invalid message id'; end if;
    perform pg_advisory_xact_lock(hashtextextended(p_message_id,0));
  end if;
  update private.host_promotion_outbox q set
    state=case when p_outcome='accepted' and q.channel='email' then 'sent'
      when p_outcome='accepted' and p_message_id is not null then coalesce((select state from private.booking_whatsapp_receipts where message_id=p_message_id),'accepted')
      when p_outcome='accepted' then 'uncertain' when p_outcome='ambiguous' then 'uncertain' when p_outcome='skipped' then 'skipped'
      when p_outcome='unconfigured' or (p_outcome='rate_limited' and q.attempts<5) then 'pending' else 'failed' end,
    outcome=p_outcome,claim_token=null,provider_message_id=case when p_outcome='accepted' and q.channel='whatsapp' then p_message_id end,
    attempts=case when p_outcome='unconfigured' then greatest(0,q.attempts-1) else q.attempts end,
    next_attempt_at=now()+case when p_outcome='unconfigured' then interval '15 minutes' else interval '2 minutes'*(2^greatest(0,q.attempts-1)) end
  where q.id=p_id and q.claim_token=p_token and q.state='sending';
  return found;
end $$;

-- The signed WhatsApp webhook already stores opaque provider receipts. Reuse
-- those receipts rather than modifying the existing booking delivery logic.
create function private.host_promotion_whatsapp_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update private.host_promotion_outbox set state=new.state where channel='whatsapp'
    and provider_message_id=new.message_id and state in ('accepted','delivered','read','failed');
  return new;
end $$;
create trigger host_promotion_whatsapp_receipt after insert or update of state on private.booking_whatsapp_receipts
for each row execute function private.host_promotion_whatsapp_receipt();

-- A separate, explicitly configured worker. No request is issued when OFF.
create function private.dispatch_host_promotion_whatsapp() returns void
language plpgsql security definer set search_path='' as $$
declare endpoint text; hook_secret text;
begin
  update private.host_promotion_outbox set state='uncertain',outcome='claim_expired',claim_token=null
    where channel='whatsapp' and state='sending' and claimed_at<now()-interval '10 minutes';
  update private.host_promotion_outbox set state='skipped',outcome='expired'
    where channel='whatsapp' and state='pending' and created_at<=now()-interval '1 day';
  if not private.host_promotion_channel_on('whatsapp') or not exists(select 1 from private.host_promotion_outbox
    where channel='whatsapp' and state='pending' and next_attempt_at<=now() and created_at>now()-interval '1 day') then return; end if;
  select value into endpoint from private.app_settings where key='host_promotion_whatsapp_worker_url';
  select value into hook_secret from private.app_settings where key='booking_whatsapp_hook_secret';
  if nullif(endpoint,'') is null or nullif(hook_secret,'') is null then return; end if;
  perform net.http_post(url:=endpoint,body:='{}'::jsonb,
    headers:=jsonb_build_object('Content-Type','application/json','X-Booking-WhatsApp-Secret',hook_secret),timeout_milliseconds:=25000);
end $$;
revoke all on function private.host_promotion_channel_on(text),private.host_promotion_recipient(private.host_promotion_outbox),
 private.host_promotion_whatsapp_receipt(),private.dispatch_host_promotion_whatsapp() from public,anon,authenticated;
revoke all on function public.claim_host_promotion_notifications(text),public.host_promotion_notification_current(bigint,uuid,text),
 public.finish_host_promotion_notification(bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.claim_host_promotion_notifications(text),public.host_promotion_notification_current(bigint,uuid,text),
 public.finish_host_promotion_notification(bigint,uuid,text,text) to service_role;
select cron.schedule('minglos-host-promotion-whatsapp','* * * * *','select private.dispatch_host_promotion_whatsapp()');
commit;
