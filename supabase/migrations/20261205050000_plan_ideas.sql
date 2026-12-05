-- Discover "Add idea": visitors and members suggest plans for their city. Reviewed by the team in Admin > Interest.
-- Never published automatically. Only reachable through the functions below (no table policies).
create table if not exists public.plan_ideas (
  id          bigint generated always as identity primary key,
  city_slug   text not null references public.cities (slug) on update cascade,
  title       text not null check (char_length(title) between 3 and 80),
  description text check (char_length(description) <= 500),
  best_time   text check (best_time in ('weekday_evening', 'weekend', 'late_night')),
  user_id     uuid references public.users (id) on delete set null,
  device_id   uuid,
  status      text not null default 'new' check (status in ('new', 'reviewed', 'planned', 'declined')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists plan_ideas_city_created_idx on public.plan_ideas (city_slug, created_at desc);
alter table public.plan_ideas enable row level security;
revoke all on public.plan_ideas from public, anon, authenticated;

create or replace function public.submit_plan_idea(p_city text, p_title text, p_description text, p_best_time text, p_device uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); t text := regexp_replace(trim(coalesce(p_title, '')), '\s+', ' ', 'g');
        d text := nullif(trim(coalesce(p_description, '')), ''); nid bigint;
begin
  if not exists (select 1 from public.cities c where c.slug = p_city and c.is_live) then raise exception 'Choose a city first' using errcode = 'check_violation'; end if;
  if char_length(t) < 3 or char_length(t) > 80 then raise exception 'Give your plan a title (3 to 80 characters)' using errcode = 'check_violation'; end if;
  if char_length(coalesce(d, '')) > 500 then raise exception 'Keep the description under 500 characters' using errcode = 'check_violation'; end if;
  if p_best_time is not null and p_best_time not in ('weekday_evening', 'weekend', 'late_night') then raise exception 'Pick a time from the list' using errcode = 'check_violation'; end if;
  if me is null and p_device is null then raise exception 'Please reload the page and try again' using errcode = 'check_violation'; end if;
  if (t || ' ' || coalesce(d, '')) ~* '(https?://|www\.|\.com\b|\.in\b)' then raise exception 'Please leave out links' using errcode = 'check_violation'; end if;
  -- spam limits: 5 ideas a day per person or device, 1 every 30 seconds, no repeat of the same title in a city for 7 days,
  -- and at most 300 visitor ideas a day across the site
  if (select count(*) from public.plan_ideas i where i.created_at > now() - interval '1 day'
      and ((me is not null and i.user_id = me) or (p_device is not null and i.device_id = p_device))) >= 5
    then raise exception 'Thanks! You''ve shared 5 ideas today. Come back tomorrow.' using errcode = 'check_violation'; end if;
  if exists (select 1 from public.plan_ideas i where i.created_at > now() - interval '30 seconds'
      and ((me is not null and i.user_id = me) or (p_device is not null and i.device_id = p_device)))
    then raise exception 'One moment, please wait a few seconds before the next idea' using errcode = 'check_violation'; end if;
  if exists (select 1 from public.plan_ideas i where i.city_slug = p_city and lower(i.title) = lower(t) and i.created_at > now() - interval '7 days')
    then raise exception 'Someone already suggested this. Swipe right on it when it appears!' using errcode = 'check_violation'; end if;
  if me is null and (select count(*) from public.plan_ideas i where i.user_id is null and i.created_at > now() - interval '1 day') >= 300
    then raise exception 'Too many ideas today. Please try again tomorrow.' using errcode = 'check_violation'; end if;
  insert into public.plan_ideas (city_slug, title, description, best_time, user_id, device_id)
  values (p_city, t, d, p_best_time, me, p_device) returning id into nid;
  return nid;
end $$;
revoke all on function public.submit_plan_idea(text, text, text, text, uuid) from public;
grant execute on function public.submit_plan_idea(text, text, text, text, uuid) to anon, authenticated;

-- team: main admins see every city, city sub-admins their own cities
create or replace function public.admin_plan_ideas()
returns table (id bigint, city_slug text, title text, description text, best_time text, status text, member_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() or exists (select 1 from public.city_admins ca where ca.user_id = private.current_user_id()))
    then raise exception 'Team only' using errcode = 'insufficient_privilege'; end if;
  return query select i.id, i.city_slug, i.title, i.description, i.best_time, i.status,
    case when i.user_id is null then null else private.user_name(i.user_id) end, i.created_at
  from public.plan_ideas i where private.is_admin() or private.is_city_admin(i.city_slug)
  order by (i.status in ('planned', 'declined')), i.created_at desc limit 500;
end $$;
revoke all on function public.admin_plan_ideas() from public, anon;
grant execute on function public.admin_plan_ideas() to authenticated;

create or replace function public.admin_update_plan_idea(p_id bigint, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  select i.city_slug into c from public.plan_ideas i where i.id = p_id;
  if c is null then raise exception 'Idea not found'; end if;
  if not (private.is_admin() or private.is_city_admin(c)) then raise exception 'Team only' using errcode = 'insufficient_privilege'; end if;
  if p_status not in ('new', 'reviewed', 'planned', 'declined') then raise exception 'Unknown status'; end if;
  update public.plan_ideas set status = p_status, updated_at = now() where id = p_id;
end $$;
revoke all on function public.admin_update_plan_idea(bigint, text) from public, anon;
grant execute on function public.admin_update_plan_idea(bigint, text) to authenticated;
