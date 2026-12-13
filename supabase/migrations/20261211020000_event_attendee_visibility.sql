-- Opt-in, event-scoped member cards. Never grant access to the underlying preference table.
-- Existing members start private. No changes to booking states, existing host/admin access or users.
create table private.attendee_visibility (
  user_id uuid primary key references public.users(id) on delete cascade,
  enabled boolean not null default false
);
alter table private.attendee_visibility enable row level security;
revoke all on private.attendee_visibility from public, anon, authenticated;

create function public.my_attendee_visibility() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from private.attendee_visibility where user_id=private.current_user_id()),false)
$$;
create function public.set_my_attendee_visibility(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.current_user_id();
begin
  if uid is null or p_enabled is null then raise exception 'Sign in first' using errcode='42501'; end if;
  insert into private.attendee_visibility(user_id,enabled) values(uid,p_enabled)
    on conflict(user_id) do update set enabled=excluded.enabled;
  return p_enabled;
end $$;
revoke all on function public.my_attendee_visibility(), public.set_my_attendee_visibility(boolean) from public,anon;
grant execute on function public.my_attendee_visibility(), public.set_my_attendee_visibility(boolean) to authenticated;

-- A held paid seat is not confirmed until paid. Cancelled/refund-pending/refunded/failed
-- requests and suspended accounts cannot see or appear in the attendee directory.
create function private.attendee_confirmed(r public.plan_requests, c public.custom_plans) returns boolean
language sql stable set search_path='' as $$
  select coalesce(r.plan_ref=c.plan_ref and r.status in ('approved','attended')
    and r.refund_status is null and (c.price_type='free' or c.price=0 or r.paid_at is not null),false)
$$;
revoke all on function private.attendee_confirmed(public.plan_requests,public.custom_plans) from public,anon,authenticated;

-- Keep the public RPC shape compatible with older cached clients, but never return
-- identifiable photos or other profile data to visitors. Public count is confirmed seats.
create or replace function public.plan_attendees(p_plan_ref text) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('count',coalesce(sum(r.party_size),0),'photos','[]'::jsonb)
  from public.custom_plans c
  join public.plan_requests r on r.plan_ref=c.plan_ref
  join public.users u on u.id=r.user_id
  where c.plan_ref=p_plan_ref and private.event_listable(c)
    and u.auth_id is not null and not u.is_banned
    and private.attendee_confirmed(r,c)
$$;
revoke all on function public.plan_attendees(text) from public;
grant execute on function public.plan_attendees(text) to anon,authenticated;

-- Only confirmed participants in the same upcoming/ongoing event can request these
-- cards. Even hosts/admins use their existing separately authorised guest tools.
-- No user IDs, booking IDs, contact details, full names, private rows or exact DOB.
create function public.event_attendee_profiles(p_plan_ref text) returns jsonb
language sql stable security definer set search_path='' as $$
  with event as (
    select c.* from public.custom_plans c where c.plan_ref=p_plan_ref
      and private.event_listable(c) and c.ends_at>now()
  ), eligible as (
    select exists(select 1 from event c join public.plan_requests r on r.plan_ref=c.plan_ref
      where r.user_id=private.current_user_id() and private.attendee_confirmed(r,c)) as allowed
  ), members as (
    select jsonb_build_object(
      'first_name',left(split_part(regexp_replace(trim(u.display_name),'[[:space:]]+',' ','g'),' ',1),60),
      'avatar_url',case when u.avatar_url ~ '^https://' then u.avatar_url else null end,
      'bio',u.bio,'occupation',u.occupation,'three_words',u.three_words,
      'interests',coalesce(t.tribes,'{}'::text[]),
      'attended_count',(select count(*) from public.plan_requests h where h.user_id=u.id and h.status='attended'),
      'coming_solo',r.party_size=1
    ) as card, r.id
    from event c join public.plan_requests r on r.plan_ref=c.plan_ref
    join public.users u on u.id=r.user_id
    join private.attendee_visibility v on v.user_id=u.id and v.enabled
    left join private.member_tribes t on t.user_id=u.id
    where (select allowed from eligible) and private.attendee_confirmed(r,c)
      and u.auth_id is not null and not u.is_banned
  )
  select jsonb_build_object('eligible',(select allowed from eligible),
    'guests',coalesce((select jsonb_agg(card order by id) from members),'[]'::jsonb))
$$;
revoke all on function public.event_attendee_profiles(text) from public,anon;
grant execute on function public.event_attendee_profiles(text) to authenticated;
