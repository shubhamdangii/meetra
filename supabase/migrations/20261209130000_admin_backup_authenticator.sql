-- Admin-only backup factor policy. Apply in isolated Supabase first; never disable Phase 2.
begin;
alter table private.admin_security_events drop constraint admin_security_events_action_check;
alter table private.admin_security_events add constraint admin_security_events_action_check
  check(action in ('new_session','verified','locked','revoked','authenticator_added','authenticator_removed'));
create table private.admin_mfa_requests(
  session_id uuid primary key, auth_id uuid not null references auth.users(id) on delete cascade,
  operation text not null check(operation in ('add','remove')), started_at timestamptz not null default clock_timestamp()
);
create table private.admin_mfa_permits(
  factor_id uuid primary key, auth_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid, operation text not null check(operation in ('add','remove','recovery')),
  expires_at timestamptz not null
);
alter table private.admin_mfa_requests enable row level security;
alter table private.admin_mfa_permits enable row level security;
revoke all on private.admin_mfa_requests,private.admin_mfa_permits from public,anon,authenticated;

-- This predicate also protects bound accounts whose email or ban status changes.
create function private.admin_mfa_managed(p_uid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.admin_identity_bindings where auth_id=p_uid)
 or exists(select 1 from public.city_admins ca join public.users u on u.id=ca.user_id where u.auth_id=p_uid)
$$;

-- An admin grant must correspond to a currently verified TOTP factor, not merely an AAL2 claim.
create or replace function private.admin_verified_session() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(auth.jwt()->>'aal'='aal2',false)
    and exists(select 1 from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id
      where s.id=private.admin_session_id() and s.user_id=auth.uid() and f.user_id=auth.uid()
        and f.factor_type='totp' and f.status='verified')
    and exists(select 1 from private.admin_security_sessions s
      where s.session_id=private.admin_session_id() and s.auth_id=auth.uid() and s.revoked_at is null
        and s.verified_at > now()-interval '30 minutes'
        and s.verified_at <= now()+interval '5 seconds'
        and private.admin_totp_at() >= s.verified_at)
$$;

create function public.admin_mfa_begin(p_operation text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if p_operation is null or p_operation not in ('add','remove') or not private.admin_team_identity()
     or not private.admin_verified_session() then
    raise exception 'Verify admin session first' using errcode='insufficient_privilege';
  end if;
  insert into private.admin_mfa_requests(session_id,auth_id,operation,started_at)
    values(private.admin_session_id(),auth.uid(),p_operation,clock_timestamp())
    on conflict(session_id) do update set auth_id=excluded.auth_id,operation=excluded.operation,started_at=excluded.started_at;
  return true;
end $$;

create function public.admin_mfa_authorize(p_operation text,p_factor_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare req private.admin_mfa_requests; n int; current_factor uuid; sid uuid:=private.admin_session_id(); t timestamptz:=private.admin_totp_at();
begin
  if not private.admin_team_identity() or not private.admin_verified_session() or t is null
    or t <= now()-interval '2 minutes' then
    raise exception 'Fresh existing authenticator verification required' using errcode='insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,103));
  select * into req from private.admin_mfa_requests where session_id=sid for update;
  if not found or req.auth_id<>auth.uid() or req.operation is distinct from p_operation
     or req.started_at<now()-interval '5 minutes'
     or t<=date_trunc('second',req.started_at) then
    raise exception 'Start device management and verify again' using errcode='insufficient_privilege';
  end if;
  select s.factor_id into current_factor from auth.sessions s where s.id=sid and s.user_id=auth.uid();
  if not exists(select 1 from auth.mfa_factors f where f.id=current_factor and f.user_id=auth.uid()
      and f.factor_type='totp' and f.status='verified') then
    raise exception 'Existing verified authenticator required' using errcode='insufficient_privilege';
  end if;
  select count(*) into n from auth.mfa_factors where user_id=auth.uid() and factor_type='totp' and status='verified';
  if p_operation='add' then
    if n<>1 or not exists(select 1 from auth.mfa_factors where id=p_factor_id and user_id=auth.uid() and factor_type='totp' and status='unverified') then
      raise exception 'One verified authenticator and an owned pending factor required' using errcode='insufficient_privilege';
    end if;
  elsif p_operation='remove' then
    if n<2 or p_factor_id=current_factor or not exists(select 1 from auth.mfa_factors where id=p_factor_id and user_id=auth.uid() and factor_type='totp' and status='verified') then
      raise exception 'Verify with the authenticator you intend to keep' using errcode='insufficient_privilege';
    end if;
  else raise exception 'Invalid operation' using errcode='insufficient_privilege';
  end if;
  delete from private.admin_mfa_requests where session_id=sid;
  delete from private.admin_mfa_permits where auth_id=auth.uid() and operation<>'recovery';
  insert into private.admin_mfa_permits values(p_factor_id,auth.uid(),sid,p_operation,now()+interval '2 minutes')
    on conflict(factor_id) do update set session_id=excluded.session_id,operation=excluded.operation,expires_at=excluded.expires_at;
  return true;
end $$;

-- Runs inside GoTrue's factor mutation transaction, including direct REST calls.
-- Do not use auth.uid() here: GoTrue uses its own database connection.
create function private.admin_mfa_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare uid uuid; fid uuid; op text; n int; permit private.admin_mfa_permits; event_name text;
begin
  if tg_op='DELETE' then
    uid:=old.user_id; fid:=old.id;
    if old.factor_type<>'totp' or old.status<>'verified' then return old; end if;
    op:='remove';
  else
    uid:=new.user_id; fid:=new.id;
    if new.factor_type<>'totp' or new.status<>'verified' then return new; end if;
    if tg_op='UPDATE' then
      if old.status='verified' then return new; end if;
    end if;
    op:='add';
  end if;
  if not private.admin_mfa_managed(uid) then
    if tg_op='DELETE' then return old; else return new; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,103));
  select count(*) into n from auth.mfa_factors where user_id=uid and factor_type='totp' and status='verified';
  select * into permit from private.admin_mfa_permits where factor_id=fid and auth_id=uid and expires_at>now() for update;
  if op='add' then
    if n>=2 or (n=1 and (permit.operation is distinct from 'add' or not exists(
      select 1 from private.admin_security_sessions g join auth.sessions s on s.id=g.session_id and s.user_id=uid
      join auth.mfa_factors f on f.id=s.factor_id and f.user_id=uid and f.status='verified' and f.factor_type='totp'
      where g.session_id=permit.session_id and g.auth_id=uid and g.revoked_at is null and g.verified_at>now()-interval '5 minutes'
    ))) then raise exception 'Admin backup factor requires fresh authorization' using errcode='insufficient_privilege'; end if;
    event_name:='authenticator_added';
  else
    if permit.operation is distinct from 'recovery' and (n<2 or permit.operation is distinct from 'remove' or not exists(
      select 1 from private.admin_security_sessions g join auth.sessions s on s.id=g.session_id and s.user_id=uid
      join auth.mfa_factors f on f.id=s.factor_id and f.user_id=uid and f.status='verified' and f.factor_type='totp'
      where g.session_id=permit.session_id and g.auth_id=uid and g.revoked_at is null and g.verified_at>now()-interval '5 minutes' and f.id<>fid
    )) then raise exception 'Admin factor removal requires verified backup; last factor protected' using errcode='insufficient_privilege'; end if;
    event_name:='authenticator_removed';
    -- Removal invalidates project admin grants, even if a stale JWT remains.
    update private.admin_security_sessions set revoked_at=now() where auth_id=uid and revoked_at is null;
  end if;
  delete from private.admin_mfa_permits where factor_id=fid;
  insert into private.admin_security_events(auth_id,session_id,action) values(uid,permit.session_id,event_name);
  insert into public.admin_notifications(user_id,kind,title,body,link)
    select u.id,'admin_security','Admin authenticator changed',
      case when op='add' then 'A verified authenticator was added to your admin account.' else 'A verified authenticator was removed from your admin account.' end,
      '/admin/' from public.users u where u.auth_id=uid;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;

-- Deliberate emergency recovery, accessible ONLY to the database owner.
-- After independent identity verification, authorize the exact affected owner and use dashboard removal.
create function private.admin_mfa_emergency_recovery(p_auth_id uuid) returns int
language plpgsql security definer set search_path='' as $$
declare n int;
begin
  if not private.admin_mfa_managed(p_auth_id) then raise exception 'Not a managed admin'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_auth_id::text,103));
  update private.admin_security_sessions set revoked_at=now() where auth_id=p_auth_id and revoked_at is null;
  delete from private.admin_mfa_requests where auth_id=p_auth_id;
  delete from private.admin_mfa_permits where auth_id=p_auth_id;
  insert into private.admin_mfa_permits(factor_id,auth_id,operation,expires_at)
    select id,user_id,'recovery',now()+interval '5 minutes' from auth.mfa_factors
    where user_id=p_auth_id and factor_type='totp' and status='verified';
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function private.admin_mfa_managed(uuid),private.admin_mfa_guard(),private.admin_mfa_emergency_recovery(uuid) from public,anon,authenticated;
revoke all on function public.admin_mfa_begin(text),public.admin_mfa_authorize(text,uuid) from public,anon,authenticated;
grant execute on function public.admin_mfa_begin(text),public.admin_mfa_authorize(text,uuid) to authenticated;
create trigger minglos_admin_mfa_guard before insert or update of status or delete on auth.mfa_factors
for each row execute function private.admin_mfa_guard();
commit;
