-- Owner, 2 Dec 2026: two host bugs.
-- A) An admin creates a host with an email ("Add host"), the person logs in with that email, but gets no host features:
--    the host profile was never linked to their login (user_id stayed empty). Now a host profile is linked to the member
--    with the same CONFIRMED email: when the admin saves it, when that member signs up, or when their email gets confirmed.
-- B) A removed host stayed a host: the host application stayed "approved", so the Host page kept showing them as live.
--    Now removing a host closes the application with a note (they can apply again). A DEACTIVATED host keeps the profile
--    (my_host() still returns it with status 'inactive') but every host feature needs an active host (my_host_id);
--    the Host page shows "Your host access is paused" instead of the Host desk.
-- Rollback: re-run my_host from 20261124040000; drop the triggers + functions below.

-- B1) unchanged rule, restated: a removed host is not returned (deactivated ones are, with status 'inactive')
create or replace function public.my_host()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when h.id is null then null else jsonb_build_object('id', h.id, 'name', h.name, 'city_slug', h.city_slug, 'bio', h.bio,
    'photo_url', h.photo_url, 'status', h.status,
    'avg_rating', (select round(avg(r.rating)::numeric, 1) from public.host_reviews r where r.host_id = h.id and r.hidden_at is null),
    'reviews', (select count(*) from public.host_reviews r where r.host_id = h.id and r.hidden_at is null)) end
  from (select 1) one left join public.host_profiles h
    on h.user_id = private.current_user_id() and h.deleted_at is null
$$;

-- B2) removing a host closes their application, so the Host page no longer says "you are live"
create or replace function private.host_removed_closes_application()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    update public.host_applications
       set status = 'rejected', team_note = 'Your host access was removed by the team. You can apply again any time.'
     where status = 'approved' and (id = new.application_id or (new.user_id is not null and user_id = new.user_id));
  end if;
  return new;
end $$;
drop trigger if exists host_removed_closes_application on public.host_profiles;
create trigger host_removed_closes_application after update of deleted_at on public.host_profiles
  for each row execute function private.host_removed_closes_application();

-- A1) a host profile saved with an email is linked to the member who owns that confirmed email
create or replace function private.link_host_by_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if new.user_id is null and new.email is not null and new.deleted_at is null then
    select u.id into uid from public.users u join auth.users a on a.id = u.auth_id
     where lower(a.email) = lower(new.email) and a.email_confirmed_at is not null
       and not exists (select 1 from public.host_profiles x where x.user_id = u.id and x.deleted_at is null and x.id is distinct from new.id)
     limit 1;
    new.user_id := uid;
  end if;
  return new;
end $$;
drop trigger if exists link_host_by_email on public.host_profiles;
create trigger link_host_by_email before insert or update of email, user_id, deleted_at on public.host_profiles
  for each row execute function private.link_host_by_email();

-- A2) a member who signs up (or confirms their email) later is linked to a host profile waiting for that email
create or replace function private.link_member_to_waiting_host(p_user uuid, p_email text)
returns void language sql security definer set search_path = '' as $$
  update public.host_profiles h set user_id = p_user
   where h.id = (select x.id from public.host_profiles x where x.user_id is null and x.deleted_at is null
                  and lower(x.email) = lower(p_email) order by x.created_at limit 1)
     and not exists (select 1 from public.host_profiles y where y.user_id = p_user and y.deleted_at is null)
$$;
create or replace function private.member_created_link_host()
returns trigger language plpgsql security definer set search_path = '' as $$
declare em text;
begin
  select a.email into em from auth.users a where a.id = new.auth_id and a.email_confirmed_at is not null;
  if em is not null then perform private.link_member_to_waiting_host(new.id, em); end if;
  return new;
end $$;
drop trigger if exists member_created_link_host on public.users;
create trigger member_created_link_host after insert on public.users
  for each row execute function private.member_created_link_host();

create or replace function private.email_confirmed_link_host()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and new.email is not null then
    select u.id into uid from public.users u where u.auth_id = new.id;
    if uid is not null then perform private.link_member_to_waiting_host(uid, new.email); end if;
  end if;
  return new;
end $$;
drop trigger if exists email_confirmed_link_host on auth.users;
create trigger email_confirmed_link_host after update of email_confirmed_at on auth.users
  for each row execute function private.email_confirmed_link_host();

-- A3) link host profiles that are already waiting
update public.host_profiles set email = email where user_id is null and email is not null and deleted_at is null;
