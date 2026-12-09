-- A deleted login is not a fresh host invitation. Preserve host identity and history,
-- detach live assignments, and require explicit main-admin approval for restoration.
alter table public.host_profiles add column account_reapproval_required boolean not null default false;
alter table public.host_profiles add column account_reapproval_email text;
alter table public.host_profiles add constraint host_account_reapproval_guard
  check ((not account_reapproval_required and account_reapproval_email is null) or
         (account_reapproval_required and user_id is null and status = 'inactive'));

-- Existing trigger also runs for the ON DELETE SET NULL foreign-key action.
-- Keep first-time invitations working, but never re-link a revoked host automatically.
create or replace function private.link_host_by_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if tg_op = 'UPDATE' and old.user_id is not null and new.user_id is null then
    new.account_reapproval_required := true;
    new.status := 'inactive';
    return new;
  end if;
  if new.user_id is null and new.email is not null and new.deleted_at is null
     and new.status = 'active' and not new.account_reapproval_required
     and not exists(select 1 from public.host_profiles revoked where revoked.account_reapproval_required and revoked.deleted_at is null and revoked.account_reapproval_email=lower(new.email)) then
    select u.id into uid from public.users u join auth.users a on a.id = u.auth_id
     where lower(a.email) = lower(new.email) and a.email_confirmed_at is not null and not u.is_banned
       and not exists (select 1 from public.host_profiles x where x.user_id = u.id and x.deleted_at is null and x.id is distinct from new.id)
     limit 1;
    new.user_id := uid;
  end if;
  return new;
end $$;

create or replace function private.link_member_to_waiting_host(p_user uuid, p_email text)
returns void language sql security definer set search_path = '' as $$
  update public.host_profiles h set user_id = p_user
   where h.id = (select x.id from public.host_profiles x where x.user_id is null and x.deleted_at is null
                  and x.status = 'active' and not x.account_reapproval_required
                  and lower(x.email) = lower(p_email)
                  and not exists(select 1 from public.host_profiles revoked where revoked.account_reapproval_required and revoked.deleted_at is null and revoked.account_reapproval_email=lower(p_email)) order by x.created_at, x.id limit 1)
     and h.user_id is null and h.deleted_at is null and h.status = 'active' and not h.account_reapproval_required
     and exists (select 1 from public.users u join auth.users a on a.id=u.auth_id
                 where u.id=p_user and not u.is_banned and a.email_confirmed_at is not null and lower(a.email)=lower(p_email))
     and not exists (select 1 from public.host_profiles y where y.user_id = p_user and y.deleted_at is null)
$$;

-- Capture the verified login identity before the auth row is removed. A host's
-- editable contact address is not proof of ownership of the deleted account.
create function private.revoke_host_on_auth_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform u.id from public.users u where u.auth_id=old.id for update;
  update public.host_profiles h set user_id=null,
    account_reapproval_email=case when old.email_confirmed_at is not null then lower(old.email) end
  where h.user_id in (select u.id from public.users u where u.auth_id=old.id)
    and h.deleted_at is null;
  return old;
end $$;
create trigger revoke_host_on_auth_delete before delete on auth.users
  for each row execute function private.revoke_host_on_auth_delete();

-- Keep completed event associations and ratings; open plans need a replacement host.
create function private.detach_revoked_host_events()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_reapproval_required and not old.account_reapproval_required then
    update public.custom_plans set host_id=null
    where host_id=new.id and deleted_at is null and status in ('draft','pending','approved') and ends_at > now();
  end if;
  return new;
end $$;
create trigger detach_revoked_host_events after update on public.host_profiles
  for each row execute function private.detach_revoked_host_events();

-- The old Hosts > Activate action must not bypass identity reapproval.
create function private.guard_host_reapproval_activation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_reapproval_required and new.status = 'active' then
    raise exception 'This login was deleted. Restore verified host access from User management first.' using errcode='42501';
  end if;
  return new;
end $$;
create trigger guard_host_reapproval_activation before update of status on public.host_profiles
  for each row execute function private.guard_host_reapproval_activation();

-- Single bounded directory, including authentication accounts without a member row.
-- Roles are derived from the authoritative bindings, not user-editable metadata.
create function public.admin_user_directory(p_search text default '', p_role text default 'all', p_offset integer default 0, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not private.is_admin() then raise exception 'Main admin required' using errcode='42501'; end if;
  if p_role is null or p_role not in ('all','user','host','sub_admin','main_admin','no_profile','restore') or
     p_offset is null or p_offset < 0 or p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Invalid directory filter' using errcode='22023';
  end if;
  with directory as (
    select a.id as auth_id,u.id as user_id,coalesce(p.full_name,u.display_name,'Unfinished profile') as name,
      a.email,a.email_confirmed_at is not null as email_verified,u.city_slug,u.profile_score,
      a.created_at,a.last_sign_in_at,coalesce(u.is_banned,false) as banned,
      h.id as host_id,h.status as host_status,
      (u.id is not null and not u.is_banned and a.email_confirmed_at is not null
        and exists(select 1 from public.main_admin_emails m where m.email=lower(a.email))
        and (not private.admin_security_enforced() or exists(select 1 from private.admin_identity_bindings b where b.auth_id=a.id and b.email=lower(a.email)))) as main_admin,
      array(select c.city_slug from public.city_admins c where c.user_id=u.id order by c.city_slug) as admin_cities,
      case when h.id is null and u.id is not null and a.email_confirmed_at is not null and not u.is_banned then
        (select case when count(*)=1 then min(x.id) end from public.host_profiles x
         where x.account_reapproval_required and x.deleted_at is null and x.account_reapproval_email=lower(a.email))
      end as restore_host_id
    from auth.users a left join public.users u on u.auth_id=a.id
    left join public.user_private p on p.user_id=u.id
    left join public.host_profiles h on h.user_id=u.id and h.deleted_at is null
  ), filtered as (
    select * from directory d where
      (coalesce(trim(p_search),'')='' or strpos(lower(concat_ws(' ',d.name,d.email,d.auth_id::text)),lower(left(trim(p_search),200)))>0)
      and (p_role='all' or (p_role='main_admin' and main_admin)
        or (p_role='sub_admin' and cardinality(admin_cities)>0)
        or (p_role='host' and host_id is not null)
        or (p_role='user' and user_id is not null and not main_admin and cardinality(admin_cities)=0 and host_id is null)
        or (p_role='no_profile' and user_id is null)
        or (p_role='restore' and restore_host_id is not null))
  ), page as (
    select * from filtered order by created_at desc nulls last,auth_id limit p_limit offset p_offset
  )
  select jsonb_build_object('total',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc nulls last,p.auth_id) from page p),'[]'::jsonb))
  into result;
  return result;
end $$;

-- Restore the same host ID, not a duplicate profile. Only a currently verified
-- account with the matching email may be linked, and only by a main admin.
create function public.admin_restore_host(p_host_id bigint,p_user_id uuid,p_note text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare h public.host_profiles; target_email text; a uuid;
begin
  if not private.is_admin() then raise exception 'Main admin required' using errcode='42501'; end if;
  if not private.admin_recent_verification() then raise exception 'Recent authenticator verification required. Verify again in Admin security.' using errcode='42501'; end if;
  if length(trim(coalesce(p_note,''))) not between 3 and 500 then raise exception 'Enter a reason (3 to 500 characters)'; end if;
  -- Lock the target member first, matching the account-deletion path.
  select lower(au.email) into target_email from public.users u join auth.users au on au.id=u.auth_id
   where u.id=p_user_id and not u.is_banned and au.email_confirmed_at is not null for update of u;
  select * into h from public.host_profiles where id=p_host_id for update;
  if not found or h.deleted_at is not null or not h.account_reapproval_required or h.user_id is not null then
    raise exception 'Host is not awaiting account reapproval';
  end if;
  if target_email is null or h.account_reapproval_email is null or target_email<>h.account_reapproval_email then raise exception 'Matching verified email required'; end if;
  if exists(select 1 from public.host_profiles x where x.user_id=p_user_id and x.deleted_at is null) then raise exception 'This member already has a host profile'; end if;
  update public.host_profiles set user_id=p_user_id,account_reapproval_required=false,account_reapproval_email=null,status='active' where id=h.id;
  perform private.log('approved','host',h.id::text,'Host account access restored',jsonb_build_object('reason',trim(p_note),'user_id',p_user_id));
  for a in select * from private.main_admin_ids() loop
    if a <> private.current_user_id() then
      perform private.notify(a,'info','Host access restored',h.name || ' was reapproved by a main admin.','/admin/?tab=users');
    end if;
  end loop;
  return true;
end $$;

revoke all on function public.admin_user_directory(text,text,integer,integer),public.admin_restore_host(bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.admin_user_directory(text,text,integer,integer),public.admin_restore_host(bigint,uuid,text) to authenticated;
revoke all on function private.link_member_to_waiting_host(uuid,text),private.detach_revoked_host_events(),private.revoke_host_on_auth_delete(),private.guard_host_reapproval_activation() from public,anon,authenticated;
