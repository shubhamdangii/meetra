-- Disposable fixture only. These 11 production function bodies and attributes
-- were verified by read-only pg_get_functiondef on Dec 26, 2026.
-- Two parameter names follow the historical synthetic fixture names.
CREATE OR REPLACE FUNCTION private.admin_main_identity()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.users u join auth.users a on a.id=u.auth_id
    join private.admin_identity_bindings b on b.auth_id=a.id and b.email=lower(a.email)
    join public.main_admin_emails m on m.email=b.email
    where a.id=auth.uid() and not u.is_banned and a.email_confirmed_at is not null)
$function$;
CREATE OR REPLACE FUNCTION private.admin_security_enforced()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select enforced from private.admin_security_config where singleton),true)
$function$;
CREATE OR REPLACE FUNCTION private.admin_session_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select case when coalesce(auth.jwt()->>'session_id','') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then (auth.jwt()->>'session_id')::uuid else null end
$function$;
CREATE OR REPLACE FUNCTION private.admin_totp_at()
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select max(to_timestamp((v->>'timestamp')::double precision))
  from jsonb_array_elements(case when jsonb_typeof(auth.jwt()->'amr')='array' then auth.jwt()->'amr' else '[]'::jsonb end) v
  where v->>'method'='totp' and coalesce(v->>'timestamp','') ~ '^[0-9]{1,11}$'
$function$;
CREATE OR REPLACE FUNCTION private.admin_verified_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(auth.jwt()->>'aal'='aal2',false)
    and exists(select 1 from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id
      where s.id=private.admin_session_id() and s.user_id=auth.uid() and f.user_id=auth.uid()
        and f.factor_type='totp' and f.status='verified')
    and exists(select 1 from private.admin_security_sessions s
      where s.session_id=private.admin_session_id() and s.auth_id=auth.uid() and s.revoked_at is null
        and s.verified_at > now()-interval '30 minutes'
        and s.verified_at <= now()+interval '5 seconds'
        and private.admin_totp_at() >= s.verified_at)
$function$;
CREATE OR REPLACE FUNCTION private.current_user_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select u.id from public.users u where u.auth_id = auth.uid() and not u.is_banned
$function$;
CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when private.admin_security_enforced() then private.admin_main_identity() and private.admin_verified_session()
  else exists(select 1 from public.users u join auth.users au on au.id=u.auth_id
  where u.auth_id=auth.uid() and not u.is_banned and au.email_confirmed_at is not null
  and lower(au.email) in (select m.email from public.main_admin_emails m)) end
$function$;
CREATE OR REPLACE FUNCTION private.is_city_admin(p_city text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_admin() or ( (not private.admin_security_enforced() or private.admin_verified_session()) and exists(
    select 1 from public.city_admins ca join public.users u on u.id=ca.user_id join auth.users a on a.id=u.auth_id
    where u.auth_id=auth.uid() and not u.is_banned and ca.city_slug=p_city
      and (not private.admin_security_enforced() or a.email_confirmed_at is not null)))
$function$;
CREATE OR REPLACE FUNCTION private.is_team()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_admin() or ((not private.admin_security_enforced() or private.admin_verified_session()) and exists(
    select 1 from public.city_admins ca join public.users u on u.id=ca.user_id join auth.users a on a.id=u.auth_id
    where u.auth_id=auth.uid() and not u.is_banned and (not private.admin_security_enforced() or a.email_confirmed_at is not null)))
$function$;
CREATE OR REPLACE FUNCTION private.plan_city(ref text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select substring(ref from '-([a-z]+)-[0-9]{8}$')
$function$;
CREATE OR REPLACE FUNCTION private.can_manage_plan(ref text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_city_admin(private.plan_city(ref))
$function$;
