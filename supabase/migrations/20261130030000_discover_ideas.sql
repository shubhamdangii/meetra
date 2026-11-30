-- Discover (owner, 30 Nov 2026): the same deck on phone and laptop, with every event type, not only dated events.
-- A logged-in member's own swipes (♥ / ✕) come from the database, so a plan swiped on the phone is also done on the laptop.
-- Event types without a date are swiped as "ideas" with plan_ref 'idea-<type-slug>-<city>' (fits the existing plan_ref check);
-- admins see the counts in the Interest tab. No event rows are created.
-- Rollback: drop function public.my_interests(); drop function public.clear_interest(uuid, text[]);

create or replace function public.my_interests()
returns table (plan_ref text, reaction text)
language sql stable security definer set search_path = '' as $$
  select pi.plan_ref, pi.reaction from public.plan_interest pi
  where private.current_user_id() is not null and pi.user_id = private.current_user_id()
  order by pi.updated_at desc limit 2000
$$;
revoke all on function public.my_interests() from public, anon;
grant execute on function public.my_interests() to authenticated;

-- Undo / "Start over" in Discover: remove your own swipes (this device, or your account when logged in).
create or replace function public.clear_interest(p_device uuid, p_refs text[])
returns void language sql security definer set search_path = '' as $$
  delete from public.plan_interest pi
  where pi.plan_ref = any(p_refs) and cardinality(p_refs) <= 500
    and (pi.device_id = p_device or (private.current_user_id() is not null and pi.user_id = private.current_user_id()))
$$;
revoke all on function public.clear_interest(uuid, text[]) from public;
grant execute on function public.clear_interest(uuid, text[]) to anon, authenticated;
