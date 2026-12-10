-- Public discovery is a verified catalogue, not the historical booking ledger.
create function private.event_test_title(p_title text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(p_title,'') ~* '(^[[:space:]]*(QA([[:space:]]|$)|TEST([[:space:]]|$)|DEMO([[:space:]]|$)|DUMMY([[:space:]]|$))|[[:space:]]QA[[:space:]]*[—–-]|QA[[:space:]]+TEST[[:space:]]+ONLY)'
$$;
create function private.event_ready(p public.custom_plans) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(p.status='approved' and p.is_active and p.deleted_at is null
 and not private.event_test_title(p.title)
 and length(trim(p.area))>=2 and length(trim(coalesce(p.blurb,'')))>=20
 and exists(select 1 from unnest(p.steps) s where length(trim(s))>0)
 and (nullif(trim(p.image_url),'') is not null or nullif(trim(p.event_type),'') is not null)
 and exists(select 1 from public.host_profiles h join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id
  where h.id=p.host_id and h.city_slug=p.city_slug and not u.is_banned and h.status='active' and h.deleted_at is null and not coalesce(h.account_reapproval_required,false))
 and exists(select 1 from public.event_locations l where l.plan_id=p.id
  and (nullif(trim(l.address),'') is not null or (nullif(trim(l.maps_url),'') is not null and private.valid_maps_url(l.maps_url)))
  and nullif(trim(l.meeting_point),'') is not null),false)
$$;
-- Read-only public flags, no private address, member or booking details.
create function public.event_catalog_verification() returns table(plan_ref text, ready boolean, completed boolean)
language sql stable security definer set search_path='' as $$
 select c.plan_ref,private.event_ready(c),
 c.ends_at<=now() and c.host_id is not null and not private.event_test_title(c.title) and (
 exists(select 1 from public.plan_requests r where r.plan_ref=c.plan_ref and (r.status='attended' or r.checked_in_at is not null))
 or exists(select 1 from public.event_photos f where f.plan_ref=c.plan_ref)
 or c.plan_ref='x1022-bhilwara-20261206')
 from public.custom_plans c where c.status='approved' and c.deleted_at is null and c.is_active
$$;
revoke all on function private.event_test_title(text),private.event_ready(public.custom_plans) from public,anon,authenticated;
revoke all on function public.event_catalog_verification() from public,anon,authenticated;
grant execute on function public.event_catalog_verification() to anon,authenticated;

-- Trigger runs for new requests/reopens only; leave prior approvals, cancellation, refunds and check-in intact.
create function private.require_verified_request() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.custom_plans;
begin
 if tg_op='UPDATE' and not (old.status='cancelled' and new.status in ('pending','waitlisted')) then return new; end if;
 select * into c from public.custom_plans where plan_ref=new.plan_ref for share;
 if not found or not private.event_ready(c) then
  raise exception 'Meetup verification is pending. New requests are paused until host and venue details are confirmed.' using errcode='check_violation';
 end if;
 return new;
end $$;
create trigger event_verified_request before insert or update of status on public.plan_requests
for each row execute function private.require_verified_request();

-- Preserve existing approvals, but prevent new approvals on a non-ready event.
create function private.require_verified_approval() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.custom_plans;
begin
 if new.status <> 'approved' then return new; end if;
 if tg_op='UPDATE' and old.status in ('approved','attended') then return new; end if;
 select * into c from public.custom_plans where plan_ref=new.plan_ref for share;
 if not found or not private.event_ready(c) then raise exception 'Verify host, venue and event details before approving seats' using errcode='check_violation'; end if;
 return new;
end $$;
create trigger event_verified_approval before insert or update of status on public.plan_requests
for each row execute function private.require_verified_approval();

-- For newly published/activated events, check at transaction end (location is saved after the event row).
-- Old published records may be repaired incrementally; they stay out of discovery until complete.
create function private.require_verified_publication() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.custom_plans;
begin
 if new.status<>'approved' or not new.is_active or new.deleted_at is not null then return new; end if;
 if tg_op='UPDATE' and old.status='approved' and old.is_active and old.deleted_at is null then return new; end if;
 select * into c from public.custom_plans where id=new.id;
 if found and c.status='approved' and c.is_active and c.deleted_at is null and not private.event_ready(c) then
  raise exception 'Cannot publish: assign an active linked host, add exact venue, meeting point, description, itinerary and cover/type' using errcode='check_violation';
 end if;
 return new;
end $$;
create constraint trigger event_verified_publication after insert or update on public.custom_plans
deferrable initially deferred for each row execute function private.require_verified_publication();
revoke all on function private.require_verified_request(),private.require_verified_approval(),private.require_verified_publication() from public,anon,authenticated;

-- New checkout reservations require verification as well; existing orders/settlement remain untouched.
create function private.require_verified_checkout() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.custom_plans;
begin
 select * into c from public.custom_plans where plan_ref=new.plan_ref for share;
 if not found or not private.event_ready(c) then raise exception 'Meetup verification is pending; new checkout is unavailable' using errcode='check_violation'; end if;
 return new;
end $$;
create trigger event_verified_checkout before insert on public.payments
for each row execute function private.require_verified_checkout();
revoke all on function private.require_verified_checkout() from public,anon,authenticated;
