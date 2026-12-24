-- Production booking guard; event dates and member city come from stored records.
begin;
set local lock_timeout = '5s';
create or replace function private.cross_city_booking_allowed(member_city text, event_city text, event_start timestamptz, checked_at timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(nullif(member_city,'') is not null and nullif(event_city,'') is not null
    and (member_city = event_city or event_start >= checked_at + interval '168 hours'), false)
$$;
revoke all on function private.cross_city_booking_allowed(text,text,timestamptz,timestamptz) from public, anon, authenticated;

create or replace function private.guard_cross_city_booking()
returns trigger language plpgsql security definer set search_path = '' as $$
declare member_city text; event_city text; event_start timestamptz;
begin
  -- Existing seat requests, approvals, payment, cancellation and history remain intact.
  if new.status not in ('pending','waitlisted','approved') then return new; end if;
  if tg_op = 'UPDATE' then
    if new.user_id is not distinct from old.user_id and new.plan_ref is not distinct from old.plan_ref
      and old.status not in ('cancelled','declined')
      and new.party_size <= old.party_size then return new; end if;
  end if;
  select u.city_slug into member_city from public.users u where u.id=new.user_id;
  select p.city_slug,p.starts_at into event_city,event_start from public.custom_plans p where p.plan_ref=new.plan_ref;
  if nullif(member_city,'') is null then
    raise exception 'Set your profile city before requesting a seat.' using errcode='23514';
  end if;
  if nullif(event_city,'') is null or event_start is null then
    raise exception 'This event could not be verified for registration.' using errcode='23514';
  end if;
  if not private.cross_city_booking_allowed(member_city,event_city,event_start,clock_timestamp()) then
    raise exception 'You can only register for events in another city at least 7 days before they start.' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function private.guard_cross_city_booking() from public, anon, authenticated;
create trigger a0_cross_city_booking_guard before insert or update of status, user_id, plan_ref, party_size
on public.plan_requests for each row execute function private.guard_cross_city_booking();

-- Fail the migration if any boundary is incorrect. No real booking is created.
do $$
declare t timestamptz := '2026-12-24 12:00:00+05:30';
begin
  if not private.cross_city_booking_allowed('bhilwara','bhilwara',t+interval '1 day',t)
    or private.cross_city_booking_allowed('bhilwara','ahmedabad',t+interval '167 hours 59 minutes 59 seconds',t)
    or not private.cross_city_booking_allowed('bhilwara','ahmedabad',t+interval '168 hours',t)
    or not private.cross_city_booking_allowed('bhilwara','ahmedabad',t+interval '169 hours',t)
    or private.cross_city_booking_allowed(null,'ahmedabad',t+interval '8 days',t)
    or private.cross_city_booking_allowed('bhilwara','ahmedabad',null,t)
    then raise exception 'Cross-city registration rule failed its boundary tests'; end if;
end $$;
commit;
