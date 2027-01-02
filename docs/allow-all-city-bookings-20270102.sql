-- Review-only: preserves stored booking history, capacity, cutoff, host/staff,
-- audience, payment and verified-event rules. Apply separately after approval.
begin;
set local lock_timeout = '5s';
-- The existing trigger continues to validate profile/event records.
-- This replaces ONLY the seven-day travel restriction.
create or replace function private.cross_city_booking_allowed(member_city text, event_city text, event_start timestamptz, checked_at timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(nullif(trim(member_city),'') is not null
    and nullif(trim(event_city),'') is not null and event_start is not null, false)
$$;
revoke all on function private.cross_city_booking_allowed(text,text,timestamptz,timestamptz) from public, anon, authenticated;
do $$
declare t timestamptz := '2027-01-02 12:00:00+05:30';
begin
  if not private.cross_city_booking_allowed('bhilwara','ahmedabad',t+interval '1 hour',t)
    or not private.cross_city_booking_allowed('bhilwara','bhilwara',t+interval '1 hour',t)
    or private.cross_city_booking_allowed(null,'ahmedabad',t,t)
    or private.cross_city_booking_allowed('bhilwara','ahmedabad',null,t)
  then raise exception 'Cross-city allowance validation failed'; end if;
end $$;
commit;
