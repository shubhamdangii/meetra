-- About you earns all 25 points at 15 characters. Other weights and completion requirements stay unchanged.
-- Recompute cached scores and completion for existing profiles when this migration is applied.
begin;
create or replace function private.refresh_profile_status(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  u     public.users%rowtype;
  p     public.user_private%rowtype;
  bio   int;
  score int;
  done  boolean;
begin
  select * into u from public.users where id = p_user_id;
  select * into p from public.user_private where user_id = p_user_id;
  if u.id is null then return; end if;
  bio := char_length(btrim(coalesce(u.bio, ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'));

  score := (case when u.avatar_url is not null then 20 else 0 end)
         + (case when bio >= 15 then 25 else 0 end)
         + (case when p.accepted_rules_at is not null then 15 else 0 end)
         + (case when p.email_verified_at is not null then 15 else 0 end)
         + (case when cardinality(u.three_words) = 3 then 10 else 0 end)
         + (case when nullif(trim(coalesce(u.prompt_a, '')), '') is not null then 15 else 0 end);

  done := u.display_name <> 'New member' and u.avatar_url is not null and u.city_slug is not null
          and nullif(trim(u.occupation), '') is not null and bio >= 15
          and p.full_name is not null and p.date_of_birth is not null and p.gender is not null
          and p.accepted_rules_at is not null;
  done := coalesce(done, false);

  update public.users
     set profile_score = least(score, 100),
         profile_completed_at = case when done then coalesce(profile_completed_at, now()) end
   where id = p_user_id
     and (profile_score <> least(score, 100) or (profile_completed_at is null) = done);
end $$;

select private.refresh_profile_status(id) from public.users;
commit;
