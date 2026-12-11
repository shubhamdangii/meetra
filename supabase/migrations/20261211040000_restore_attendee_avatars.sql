-- Restore the original avatar-only event preview, without a photo count cap.
-- No names, personal details, or booking IDs. Retain past settings without deletion.
create or replace function public.plan_attendees(p_plan_ref text) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('count',coalesce(sum(r.party_size),0),
    'photos',coalesce(jsonb_agg(case when u.avatar_url ~ '^https://' then u.avatar_url else null end order by r.id),'[]'::jsonb))
  from public.custom_plans c
  join public.plan_requests r on r.plan_ref=c.plan_ref
  join public.users u on u.id=r.user_id
  where c.plan_ref=p_plan_ref and private.event_listable(c)
    and u.auth_id is not null and not u.is_banned
    and private.attendee_confirmed(r,c)
$$;
revoke all on function public.plan_attendees(text) from public;
grant execute on function public.plan_attendees(text) to anon,authenticated;
-- Retire the detailed projections even for cached clients, without dropping any data.
create or replace function public.event_attendee_profiles(p_plan_ref text) returns jsonb
language sql stable security definer set search_path='' as $$
  select '{"eligible":false,"guests":[]}'::jsonb
$$;
create or replace function public.event_attendee_cards(p_plan_ref text) returns jsonb
language sql stable security definer set search_path='' as $$
  select '{"eligible":false,"guests":[]}'::jsonb
$$;
revoke all on function public.event_attendee_profiles(text),public.event_attendee_cards(text) from public,anon,authenticated;
revoke all on function public.my_attendee_visibility(),public.set_my_attendee_visibility(boolean) from public,anon,authenticated;
