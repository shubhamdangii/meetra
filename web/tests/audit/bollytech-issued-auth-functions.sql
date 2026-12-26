-- Test-only function definitions read-only verified 26 Dec 2026; no deployment.
CREATE OR REPLACE FUNCTION auth.jwt()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
  select 
    coalesce(
        nullif(current_setting('request.jwt.claim', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')
    )::jsonb
$function$;

CREATE OR REPLACE FUNCTION auth.uid()
 RETURNS uuid
 LANGUAGE sql
 STABLE
AS $function$
  select 
  coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$function$;

CREATE OR REPLACE FUNCTION private.admin_team_identity()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.admin_main_identity() or exists(
    select 1 from public.city_admins ca join public.users u on u.id=ca.user_id
    join auth.users a on a.id=u.auth_id
    where a.id=auth.uid() and not u.is_banned and a.email_confirmed_at is not null)
$function$;

CREATE OR REPLACE FUNCTION public.admin_security_revoke(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- A current session can lock itself even after expiry. Revoking other sessions needs fresh verified access.
  if not private.admin_team_identity() or (p_session_id is distinct from private.admin_session_id() and not (private.admin_verified_session() and exists(select 1 from private.admin_security_sessions s where s.session_id=private.admin_session_id() and s.auth_id=auth.uid() and s.verified_at>now()-interval '5 minutes'))) then
    raise exception 'Verify admin session first' using errcode='insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_session_id::text,0));
  update private.admin_security_sessions set revoked_at=now() where session_id=p_session_id and auth_id=auth.uid() and revoked_at is null;
  if found then insert into private.admin_security_events(auth_id,session_id,action) values(auth.uid(),p_session_id,case when p_session_id=private.admin_session_id() then 'locked' else 'revoked' end); end if;
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_security_unlock()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;

revoke all on function private.admin_team_identity() from public,anon,authenticated,service_role;
revoke all on function public.admin_security_unlock() from public,anon;
revoke all on function public.admin_security_revoke(uuid) from public,anon;
grant execute on function public.admin_security_unlock(),public.admin_security_revoke(uuid) to authenticated,service_role;
grant usage on schema auth to anon,authenticated,service_role;

