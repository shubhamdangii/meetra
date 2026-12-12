-- v2 intentionally does not use or accept the old six-digit login requests.
-- Only the staging edge functions can use this service-role surface.
create table public.wa_login_challenges (
  id uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('login','link')),
  expected_phone text not null check (expected_phone ~ '^91[6-9][0-9]{9}$'),
  message_hash text not null unique check (message_hash ~ '^[a-f0-9]{64}$'),
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  link_user_id uuid references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','verified','used','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '5 minutes',
  verified_at timestamptz,
  check ((purpose = 'link') = (link_user_id is not null))
);
create index wa_challenges_created on public.wa_login_challenges(created_at);
create index wa_challenges_phone on public.wa_login_challenges(expected_phone, created_at);
create index wa_challenges_link on public.wa_login_challenges(link_user_id, created_at);
create table public.wa_login_bindings (
  phone text primary key check (phone ~ '^91[6-9][0-9]{9}$'),
  auth_id uuid not null unique references auth.users(id) on delete cascade
);
alter table public.wa_login_challenges enable row level security;
alter table public.wa_login_bindings enable row level security;
revoke all on public.wa_login_challenges, public.wa_login_bindings from public, anon, authenticated;
grant select, insert, update, delete on public.wa_login_challenges, public.wa_login_bindings to service_role;

-- Atomic quota checks (including concurrent starts). No public access.
create function public.wa_start_challenge(p_phone text, p_message_hash text, p_secret_hash text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.wa_login_challenges;
begin
  perform pg_catalog.pg_advisory_xact_lock(194321002);
  delete from public.wa_login_challenges where created_at < now() - interval '1 day';
  if (select count(*) from public.wa_login_challenges where created_at > now() - interval '5 minutes') >= 120
    or (select count(*) from public.wa_login_challenges where expected_phone=p_phone and created_at > now() - interval '10 minutes') >= 4
    or (p_user is not null and (select count(*) from public.wa_login_challenges where link_user_id=p_user and created_at > now() - interval '10 minutes') >= 4)
  then return null; end if;
  insert into public.wa_login_challenges(purpose,expected_phone,message_hash,secret_hash,link_user_id)
  values(case when p_user is null then 'login' else 'link' end,p_phone,p_message_hash,p_secret_hash,p_user)
  returning * into r;
  return jsonb_build_object('id',r.id,'expiresAt',r.expires_at);
end $$;

-- Contact fields are editable and are NEVER proof of identity. An existing
-- contact match without an explicit auth binding requires the member to sign in
-- with their existing provider and link the number first.
create function public.wa_account_lookup(p_phone text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'owner', (select id from auth.users where phone in (p_phone,'+'||p_phone) limit 1),
    'binding', (select auth_id from public.wa_login_bindings where phone=p_phone),
    'contact', exists(select 1 from public.user_private where phone in (p_phone,'+'||p_phone))
  );
$$;

-- Keep staff / banned accounts on their existing authentication methods.
create function public.wa_member_eligible(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.users u join auth.users a on a.id=u.auth_id
    where u.auth_id=p_user and not u.is_banned and u.role='member'
      and not exists(select 1 from public.main_admin_emails m where lower(m.email)=lower(a.email))
      and not exists(select 1 from public.city_admins c where c.user_id=u.id)
      and not exists(select 1 from public.host_profiles h where h.user_id=u.id and h.deleted_at is null)
  );
$$;
revoke all on function public.wa_start_challenge(text,text,text,uuid), public.wa_account_lookup(text), public.wa_member_eligible(uuid) from public, anon, authenticated;
grant execute on function public.wa_start_challenge(text,text,text,uuid), public.wa_account_lookup(text), public.wa_member_eligible(uuid) to service_role;
