-- Ideas spam limit per network too: the device id comes from the browser and a script can change it every time.
-- Only an md5 hash of the address is stored, never the address itself.
alter table public.plan_ideas add column if not exists ip_hash text;
create index if not exists plan_ideas_ip_created_idx on public.plan_ideas (ip_hash, created_at desc);

create or replace function public.submit_plan_idea(p_city text, p_title text, p_description text, p_best_time text, p_device uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); t text := regexp_replace(trim(coalesce(p_title, '')), '\s+', ' ', 'g');
        d text := nullif(trim(coalesce(p_description, '')), ''); nid bigint;
        ip text := nullif(trim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1)), '');
        ih text := case when ip is null then null else md5('minglos-idea:' || ip) end;   -- only a hash is kept, never the address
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
  -- the same limits per network (a script can change its device id, not its address); 15 a day so shared wifi still works
  if ih is not null and (select count(*) from public.plan_ideas i where i.ip_hash = ih and i.created_at > now() - interval '1 day') >= 15
    then raise exception 'Thanks! Lots of ideas came from this network today. Please try again tomorrow.' using errcode = 'check_violation'; end if;
  if ih is not null and exists (select 1 from public.plan_ideas i where i.ip_hash = ih and i.created_at > now() - interval '30 seconds')
    then raise exception 'One moment, please wait a few seconds before the next idea' using errcode = 'check_violation'; end if;
  if exists (select 1 from public.plan_ideas i where i.city_slug = p_city and lower(i.title) = lower(t) and i.created_at > now() - interval '7 days')
    then raise exception 'Someone already suggested this. Swipe right on it when it appears!' using errcode = 'check_violation'; end if;
  if me is null and (select count(*) from public.plan_ideas i where i.user_id is null and i.created_at > now() - interval '1 day') >= 300
    then raise exception 'Too many ideas today. Please try again tomorrow.' using errcode = 'check_violation'; end if;
  insert into public.plan_ideas (city_slug, title, description, best_time, user_id, device_id, ip_hash)
  values (p_city, t, d, p_best_time, me, p_device, ih) returning id into nid;
  return nid;
end $$;
