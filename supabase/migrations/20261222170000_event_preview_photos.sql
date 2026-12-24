-- Additive, event-specific promotional photos. Actual meetup albums remain unchanged.
begin;
create table if not exists public.event_preview_photos (
  id bigint generated always as identity primary key,
  plan_id bigint not null references public.custom_plans(id) on delete cascade,
  url text not null check (char_length(url) <= 500),
  created_at timestamptz not null default now(),
  unique (plan_id, url)
);
alter table public.event_preview_photos enable row level security;
revoke all on public.event_preview_photos from public, anon, authenticated;
create index if not exists event_preview_photos_plan_idx on public.event_preview_photos(plan_id, id);

create or replace function public.event_preview_photos(p_ref text)
returns table(id bigint, url text) language sql stable security definer set search_path = '' as $$
  select ph.id, ph.url
  from public.event_preview_photos ph
  join public.custom_plans c on c.id = ph.plan_id
  where c.plan_ref = p_ref and c.deleted_at is null
    and (private.is_admin() or (c.status = 'approved' and c.is_active = true and c.ends_at > now()))
  order by ph.id
  limit 8
$$;
revoke all on function public.event_preview_photos(text) from public;
grant execute on function public.event_preview_photos(text) to anon, authenticated;

create or replace function public.add_event_preview_photo(p_ref text, p_url text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare target bigint; nid bigint;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select c.id into target from public.custom_plans c where c.plan_ref = p_ref and c.deleted_at is null
    and c.status in ('draft','approved') and c.ends_at > now() for update;
  if not found then raise exception 'Only upcoming or live events can have preview photos'; end if;
  if p_url is null or char_length(p_url) > 500 or p_url !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/event-media/previews/' || target::text || '/[a-zA-Z0-9-]+\.(webp|jpg|png)$')
    then raise exception 'Upload an event preview photo first' using errcode = 'check_violation'; end if;
  if not exists(select 1 from storage.objects where bucket_id = 'event-media' and name = regexp_replace(p_url, '^https://[^/]+/storage/v1/object/public/event-media/', ''))
    then raise exception 'Uploaded image not found' using errcode = 'check_violation'; end if;
  if (select count(*) from public.event_preview_photos where plan_id = target) >= 8 then
    raise exception 'Maximum 8 preview photos'; end if;
  insert into public.event_preview_photos(plan_id,url) values(target,p_url) returning id into nid;
  return nid;
end $$;
revoke all on function public.add_event_preview_photo(text,text) from public, anon;
grant execute on function public.add_event_preview_photo(text,text) to authenticated;

create or replace function public.remove_event_preview_photo(p_ref text, p_id bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  delete from public.event_preview_photos ph using public.custom_plans c
  where ph.id = p_id and ph.plan_id = c.id and c.plan_ref = p_ref and c.deleted_at is null;
  return found;
end $$;
revoke all on function public.remove_event_preview_photo(text,bigint) from public, anon;
grant execute on function public.remove_event_preview_photo(text,bigint) to authenticated;
commit;
