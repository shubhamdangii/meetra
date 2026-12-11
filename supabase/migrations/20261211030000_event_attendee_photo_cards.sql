-- Photo-only cards for fellow confirmed attendees; detailed fields require opt-in.
-- Preserve original RPC for cached clients; new UI uses a separate projection.
-- Only confirmed participants in the same upcoming/ongoing event can request these
-- cards. Even hosts/admins use their existing separately authorised guest tools.
-- No user IDs, booking IDs, contact details, full names, private rows or exact DOB.
create function public.event_attendee_cards(p_plan_ref text) returns jsonb
language sql stable security definer set search_path='' as $$
  with event as (
    select c.* from public.custom_plans c where c.plan_ref=p_plan_ref
      and private.event_listable(c) and c.ends_at>now()
  ), eligible as (
    select exists(select 1 from event c join public.plan_requests r on r.plan_ref=c.plan_ref
      where r.user_id=private.current_user_id() and private.attendee_confirmed(r,c)) as allowed
  ), members as (
    select (jsonb_build_object(
      'avatar_url',case when u.avatar_url ~ '^https://' then u.avatar_url else null end,
      'details_visible',coalesce(v.enabled,false)
    ) || case when v.enabled is true then jsonb_build_object(
      'first_name',left(split_part(regexp_replace(trim(u.display_name),'[[:space:]]+',' ','g'),' ',1),60),
      'bio',u.bio,'occupation',u.occupation,'three_words',u.three_words,
      'interests',coalesce(t.tribes,'{}'::text[]),
      'attended_count',(select count(*) from public.plan_requests h where h.user_id=u.id and h.status='attended'),
      'coming_solo',r.party_size=1
    ) else '{}'::jsonb end) as card, r.id
    from event c join public.plan_requests r on r.plan_ref=c.plan_ref
    join public.users u on u.id=r.user_id
    left join private.attendee_visibility v on v.user_id=u.id
    left join private.member_tribes t on t.user_id=u.id
    where (select allowed from eligible) and private.attendee_confirmed(r,c)
      and u.auth_id is not null and not u.is_banned
      and u.id <> private.current_user_id()
  )
  select jsonb_build_object('eligible',(select allowed from eligible),
    'guests',coalesce((select jsonb_agg(card order by id) from members),'[]'::jsonb))
$$;
revoke all on function public.event_attendee_cards(text) from public,anon;
grant execute on function public.event_attendee_cards(text) to authenticated;
