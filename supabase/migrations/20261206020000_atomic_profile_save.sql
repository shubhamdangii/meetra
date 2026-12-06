create or replace function public.save_my_profile(p_public jsonb, p_private jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare uid uuid := private.current_user_id();
begin
 if uid is null then raise exception 'Login required'; end if;
 update public.users set display_name=p_public->>'display_name', city_slug=p_public->>'city_slug', occupation=p_public->>'occupation', bio=p_public->>'bio' where id=uid;
 if not found then raise exception 'Profile missing'; end if;
 update public.user_private set full_name=p_private->>'full_name', date_of_birth=(p_private->>'date_of_birth')::date, gender=p_private->>'gender', instagram_url=p_private->>'instagram_url', linkedin_url=p_private->>'linkedin_url', heard_from=p_private->>'heard_from', accepted_rules_at=(p_private->>'accepted_rules_at')::timestamptz, phone=case when p_private ? 'phone' then p_private->>'phone' else phone end, email=case when p_private ? 'email' then p_private->>'email' else email end where user_id=uid;
 if not found then raise exception 'Private profile missing'; end if;
 perform public.refresh_my_profile();
end $$;
revoke all on function public.save_my_profile(jsonb,jsonb) from public,anon;
grant execute on function public.save_my_profile(jsonb,jsonb) to authenticated;