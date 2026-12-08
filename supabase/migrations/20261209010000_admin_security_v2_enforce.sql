-- APPLY ONLY AFTER preparation, frontend deployment and both main admins' enrollment are verified.
begin;
do $$ begin
  if (select count(*) from private.admin_identity_bindings) < 2 or exists (
    select 1 from public.main_admin_emails m
    left join private.admin_identity_bindings b on b.email=m.email
    where b.auth_id is null
      or not exists(select 1 from auth.users a join public.users u on u.auth_id=a.id where a.id=b.auth_id and lower(a.email)=b.email and a.email_confirmed_at is not null and not u.is_banned)
      or not exists(select 1 from private.admin_security_sessions s where s.auth_id=b.auth_id and s.revoked_at is null)
      or not exists(select 1 from auth.mfa_factors f where f.user_id=b.auth_id and f.factor_type='totp' and f.status='verified')
  ) then raise exception 'All main admins must have verified authenticator factors before activation'; end if;
end $$;
update private.admin_security_config set enforced=true where singleton;
commit;
