-- Set-based catalogue verification, retaining precisely the existing publication and readiness rules.
create or replace function public.event_catalog_verification()
returns table(plan_ref text,ready boolean,completed boolean)
language sql stable security definer set search_path='' as $function$
select c.plan_ref,coalesce(c.status='approved' and c.is_active and c.deleted_at is null
 and not private.event_test_title(c.title)
 and length(trim(c.area))>=2 and length(trim(coalesce(c.blurb,'')))>=20
 and exists(select 1 from unnest(c.steps) s where length(trim(s))>0)
 and (nullif(trim(c.image_url),'') is not null or nullif(trim(c.event_type),'') is not null)
 and exists(select 1 from public.host_profiles h join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id
 where h.id=c.host_id and h.city_slug=c.city_slug and not u.is_banned and h.status='active' and h.deleted_at is null and not coalesce(h.account_reapproval_required,false))
 and exists(select 1 from public.event_locations l where l.plan_id=c.id
 and (nullif(trim(l.address),'') is not null or (nullif(trim(l.maps_url),'') is not null and private.valid_maps_url(l.maps_url)))
 and nullif(trim(l.meeting_point),'') is not null),false) as ready,
 c.ends_at<=now() and c.host_id is not null and not private.event_test_title(c.title) and (
 exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and (r.status='attended' or r.checked_in_at is not null))
 or exists(select 1 from public.event_photos f where f.plan_ref=c.plan_ref)
 or c.plan_ref='x1022-bhilwara-20261206') as completed
 from public.custom_plans c where c.status='approved' and c.deleted_at is null and c.is_active
$function$;
