-- Hosts edit their own profile at once (no admin approval) and upload their own photo.
-- 1. photos: an active host uploads only into host-media/hosts/<their login id>/ (main admins anywhere, as before)
drop policy if exists host_media_insert on storage.objects;
create policy host_media_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'host-media' and (
    (select private.is_admin())
    or ((storage.foldername(name))[1] = 'hosts' and (storage.foldername(name))[2] = (select auth.uid())::text
        and (select private.my_host_id()) is not null)));   -- an active host (the helper may read host_profiles)

-- 2. my_host also returns the host's own mobile, email and Instagram (only to that host), for the form
create or replace function public.my_host() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when h.id is null then null else jsonb_build_object('id', h.id, 'name', h.name, 'city_slug', h.city_slug, 'bio', h.bio,
    'photo_url', h.photo_url, 'status', h.status, 'phone', h.phone, 'email', h.email, 'instagram', h.instagram,
    'avg_rating', (select round(avg(r.rating)::numeric, 1) from public.host_reviews r where r.host_id = h.id and r.hidden_at is null),
    'reviews', (select count(*) from public.host_reviews r where r.host_id = h.id and r.hidden_at is null)) end
  from (select 1) one left join public.host_profiles h
    on h.user_id = private.current_user_id() and h.deleted_at is null
$$;

-- 3. save: only the caller's own host row and only these 6 fields; status, city, account stay with the admins
create or replace function public.host_update_my_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.current_user_id();
  v_h public.host_profiles;
  v_name text := regexp_replace(trim(coalesce(p->>'name', '')), '\s+', ' ', 'g');
  v_bio text := trim(coalesce(p->>'bio', ''));
  v_photo text := nullif(trim(coalesce(p->>'photo_url', '')), '');
  v_phone text := regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g');
  v_email text := lower(nullif(trim(coalesce(p->>'email', '')), ''));
  v_insta text := nullif(regexp_replace(regexp_replace(trim(coalesce(p->>'instagram', '')),
                    '^(https?://)?(www\.)?instagram\.com/|^@', '', 'i'), '/.*$', ''), '');
begin
  if v_uid is null then raise exception 'Please log in again.' using errcode = '28000'; end if;
  select * into v_h from public.host_profiles where user_id = v_uid and deleted_at is null for update;
  if not found then raise exception 'Only hosts can edit a host profile.' using errcode = '42501'; end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'Name needs 2 to 60 characters.' using errcode = '23514'; end if;
  if char_length(v_bio) > 400 then raise exception 'About you can be at most 400 characters.' using errcode = '23514'; end if;
  if v_phone <> '' then
    if length(v_phone) = 12 and v_phone like '91%' then v_phone := substr(v_phone, 3); end if;
    if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number.' using errcode = '23514'; end if;
    v_phone := '+91' || v_phone;
  else v_phone := null; end if;
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then
    raise exception 'That email does not look right.' using errcode = '23514'; end if;
  if v_insta is not null and v_insta !~ '^[A-Za-z0-9._]{1,30}$' then
    raise exception 'Instagram usernames use letters, numbers, dots and underscores only.' using errcode = '23514'; end if;
  if v_photo is not null and v_photo is distinct from v_h.photo_url
     and v_photo not like 'https://eqzwolwhecotwiphmjrd.supabase.co/storage/v1/object/public/host-media/hosts/' || auth.uid()::text || '/%' then
    raise exception 'Upload the photo here first.' using errcode = '23514'; end if;
  update public.host_profiles set name = v_name, bio = v_bio, photo_url = v_photo,
    phone = v_phone, email = v_email, instagram = v_insta where id = v_h.id;
  return public.my_host();
end $$;
revoke all on function public.host_update_my_profile(jsonb) from public, anon;
grant execute on function public.host_update_my_profile(jsonb) to authenticated;
