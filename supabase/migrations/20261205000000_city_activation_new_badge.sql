-- =====================================================================
-- Migration 20261205000000 (approved 5 Dec 2026): city activation time, NEW badge, unique names, admin usage counts.
-- Builds on the existing public.cities table (partner's 20261204125327_city_details). No new tables.
-- Ahmedabad and Jaipur keep all their data and do NOT get a NEW badge (they count as activated when created).
-- =====================================================================

-- 1. When a city was switched on. Set by the database, never by the browser.
alter table public.cities add column if not exists activated_at timestamptz;
-- cities that are already live (Ahmedabad, Jaipur) count as activated long ago: no NEW badge for them
update public.cities set activated_at = least(created_at, now() - interval '31 days') where is_live and activated_at is null;

create or replace function private.cities_set_activated()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.is_live and (tg_op = 'INSERT' or not old.is_live) then new.activated_at := now(); end if;
  return new;
end $$;
drop trigger if exists cities_activated on public.cities;
create trigger cities_activated before insert or update of is_live on public.cities
  for each row execute function private.cities_set_activated();

-- 2. NEW badge, worked out by the database clock: live and activated less than 30 days ago.
--    The site reads it like a column: select slug, name, is_new from cities.
create or replace function public.is_new(c public.cities)
returns boolean language sql stable set search_path = '' as $$
  select c.is_live and c.activated_at is not null and c.activated_at > now() - interval '30 days'
$$;
grant execute on function public.is_new(public.cities) to anon, authenticated;

-- 3. No two cities with the same name (slug is already unique).
create unique index if not exists cities_name_unique on public.cities (lower(btrim(name)));

-- 4. For the admin screen: how many events and plans each city has (shown on the card, and a city
--    with any is never deleted, only switched off, so history stays).
create or replace function public.admin_city_usage()
returns table (slug text, events bigint, plans bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Only admins can see this'; end if;
  return query
    select c.slug,
      (select count(*) from public.events e where e.city_slug = c.slug),
      (select count(*) from public.custom_plans p where p.city_slug = c.slug)
    from public.cities c;
end $$;
revoke all on function public.admin_city_usage() from public, anon;
grant execute on function public.admin_city_usage() to authenticated;
