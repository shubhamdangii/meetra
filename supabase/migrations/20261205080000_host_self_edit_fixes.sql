-- Host self-edit, reviewer fixes: only ACTIVE hosts may edit; a new photo must be a file straight inside the
-- host's own folder (no "../" or sub-folders); details the team typed in earlier are kept as they are when the
-- host leaves them unchanged (only changed details are checked).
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
  v_insta_in text := nullif(trim(coalesce(p->>'instagram', '')), '');
  v_insta text;
begin
  if v_uid is null then raise exception 'Please log in again.' using errcode = '28000'; end if;
  select * into v_h from public.host_profiles
    where user_id = v_uid and deleted_at is null and status = 'active' for update;
  if not found then raise exception 'Only active hosts can edit a host profile.' using errcode = '42501'; end if;
  if char_length(v_name) not between 2 and 60 then raise exception 'Name needs 2 to 60 characters.' using errcode = '23514'; end if;
  if char_length(v_bio) > 400 then raise exception 'About you can be at most 400 characters.' using errcode = '23514'; end if;
  -- mobile: unchanged keeps the saved number (even a non-Indian one the team typed in)
  if v_phone = '' then v_phone := null;
  elsif v_h.phone is not null and v_phone in (regexp_replace(v_h.phone, '\D', '', 'g'), regexp_replace(v_h.phone, '^\+91', '')) then v_phone := v_h.phone;
  else
    if length(v_phone) = 12 and v_phone like '91%' then v_phone := substr(v_phone, 3); end if;
    if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number.' using errcode = '23514'; end if;
    v_phone := '+91' || v_phone;
  end if;
  if v_email is not null and v_email = lower(v_h.email) then v_email := v_h.email;
  elsif v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then
    raise exception 'That email does not look right.' using errcode = '23514'; end if;
  if v_insta_in is not null and v_insta_in = v_h.instagram then v_insta := v_h.instagram;
  else
    v_insta := nullif(regexp_replace(regexp_replace(coalesce(v_insta_in, ''),
                 '^(https?://)?(www\.)?instagram\.com/|^@', '', 'i'), '/.*$', ''), '');
    if v_insta is not null and v_insta !~ '^[A-Za-z0-9._]{1,30}$' then
      raise exception 'Instagram usernames use letters, numbers, dots and underscores only.' using errcode = '23514'; end if;
  end if;
  -- a new photo: one file straight inside host-media/hosts/<their login id>/, nothing else
  if v_photo is not null and v_photo is distinct from v_h.photo_url
     and v_photo !~ ('^https://eqzwolwhecotwiphmjrd\.supabase\.co/storage/v1/object/public/host-media/hosts/'
                     || auth.uid()::text || '/[A-Za-z0-9_-]+\.(jpe?g|png|webp)$') then
    raise exception 'Upload the photo here first.' using errcode = '23514'; end if;
  update public.host_profiles set name = v_name, bio = v_bio, photo_url = v_photo,
    phone = v_phone, email = v_email, instagram = v_insta where id = v_h.id;
  return public.my_host();
end $$;
revoke all on function public.host_update_my_profile(jsonb) from public, anon;
grant execute on function public.host_update_my_profile(jsonb) to authenticated;
