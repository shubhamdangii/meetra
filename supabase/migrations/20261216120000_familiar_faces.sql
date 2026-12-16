-- Familiar Faces: separate, reciprocal opt-in. No changes to public attendee circles.
begin;
create table if not exists private.familiar_face_preferences (
 user_id uuid primary key references public.users(id) on delete cascade,
 enabled boolean not null default false
);
alter table private.familiar_face_preferences enable row level security;
revoke all on private.familiar_face_preferences from public,anon,authenticated;

create or replace function public.my_familiar_faces_enabled() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select p.enabled from private.familiar_face_preferences p
 join public.users u on u.id=p.user_id
 where p.user_id=private.current_user_id() and u.auth_id is not null and not u.is_banned),false)
$$;
create or replace function public.set_my_familiar_faces(p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.current_user_id();
begin
 if p_enabled is null or uid is null or not exists(select 1 from public.users u where u.id=uid and u.auth_id is not null and not u.is_banned) then
  raise exception 'Sign in first' using errcode='42501';
 end if;
 insert into private.familiar_face_preferences(user_id,enabled) values(uid,p_enabled)
 on conflict(user_id) do update set enabled=excluded.enabled;
 return p_enabled;
end $$;

-- No caller-supplied user id or plan ref: the authenticated member is the only viewer.
-- Return only first names and avatars of reciprocally opted-in previous co-attendees.
-- Never disclose the shared event, contact fields, member identifiers or booking ids.
create or replace function public.my_familiar_faces() returns jsonb
language sql stable security definer set search_path='' as $$
 with viewer as (
   select u.id,coalesce(p.enabled,false) enabled from public.users u
   left join private.familiar_face_preferences p on p.user_id=u.id
   where u.id=private.current_user_id() and u.auth_id is not null and not u.is_banned
 ), history as (
   select c.plan_ref from viewer v join public.plan_requests r on r.user_id=v.id
   join public.custom_plans c on c.plan_ref=r.plan_ref
   where r.status='attended' and private.attendee_confirmed(r,c)
     and c.status='approved' and c.deleted_at is null and c.ends_at<=now()
     and not private.event_test_title(c.title)
 ), familiar as (
   select distinct r.user_id
   from history h join public.custom_plans c on c.plan_ref=h.plan_ref
   join public.plan_requests r on r.plan_ref=c.plan_ref
   join public.users u on u.id=r.user_id
   join private.familiar_face_preferences p on p.user_id=u.id and p.enabled
   cross join viewer v
   where v.enabled and r.user_id<>v.id and r.status='attended'
     and private.attendee_confirmed(r,c) and u.auth_id is not null and not u.is_banned
     and not exists(select 1 from private.community_blocks b
       where (b.user_id=v.id and b.blocked_id=u.id) or (b.user_id=u.id and b.blocked_id=v.id))
 ), matches as (
   select c.plan_ref,c.title,c.city_slug,c.starts_at,r.id,
     jsonb_build_object('first_name',left(split_part(regexp_replace(trim(u.display_name),'[[:space:]]+',' ','g'),' ',1),60),
       'avatar_url',case when u.avatar_url ~ '^https://' then u.avatar_url else null end) face,
     row_number() over(partition by c.plan_ref order by r.id) as face_order
   from familiar f join public.plan_requests r on r.user_id=f.user_id
   join public.custom_plans c on c.plan_ref=r.plan_ref
   join public.cities city on city.slug=c.city_slug and city.is_live
   join public.users u on u.id=r.user_id
   where private.event_listable(c) and c.starts_at>now() and c.ends_at>now()
     and private.attendee_confirmed(r,c)
 ), events as (
   select plan_ref,title,city_slug,starts_at,count(*) count,
     jsonb_agg(face order by id) filter(where face_order<=6) faces
   from matches group by plan_ref,title,city_slug,starts_at
   order by starts_at,plan_ref limit 8
 )
 select jsonb_build_object(
   'enabled',coalesce((select enabled from viewer),false),
   'has_attended',exists(select 1 from history),
   'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.starts_at,e.plan_ref) from events e),'[]'::jsonb)
 )
$$;
revoke all on function public.my_familiar_faces_enabled(),public.set_my_familiar_faces(boolean),public.my_familiar_faces() from public,anon,authenticated;
grant execute on function public.my_familiar_faces_enabled(),public.set_my_familiar_faces(boolean),public.my_familiar_faces() to authenticated;
commit;
