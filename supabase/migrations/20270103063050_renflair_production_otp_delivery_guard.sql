-- Production only. Apply only after approval to the Minglos production project.
-- Stores only keyed request/phone hashes, never raw phone numbers, codes, or provider secrets.
-- Limits: 90 seconds per phone, at most 5 reservations per phone and 30 globally per rolling hour.
-- A delivery reservation is retained even if the provider response is uncertain.
create schema renflair_production_guard;
revoke all on schema renflair_production_guard from public, anon, authenticated;
grant usage on schema renflair_production_guard to service_role;
create table renflair_production_guard.attempts (
  request_hash text primary key check (request_hash ~ '^[0-9a-f]{64}$'),
  phone_hash text not null check (phone_hash ~ '^[0-9a-f]{64}$'),
  reserved_at timestamptz not null
);
alter table renflair_production_guard.attempts enable row level security;
revoke all on table renflair_production_guard.attempts from public, anon, authenticated;
grant select, insert, delete on table renflair_production_guard.attempts to service_role;
create index renflair_attempts_reserved_at on renflair_production_guard.attempts(reserved_at);
create index renflair_attempts_phone_at on renflair_production_guard.attempts(phone_hash, reserved_at);
create function public.renflair_reserve_production_otp_delivery(p_phone_hash text, p_request_hash text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  t timestamptz;
begin
  if p_phone_hash is null or p_request_hash is null
     or p_phone_hash !~ '^[0-9a-f]{64}$'
     or p_request_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('renflair_production_guard.reserve_v1', 0));
  t := pg_catalog.clock_timestamp();
  delete from renflair_production_guard.attempts where reserved_at <= t - interval '1 hour';
  if exists (select 1 from renflair_production_guard.attempts where request_hash = p_request_hash)
     or exists (select 1 from renflair_production_guard.attempts
                  where phone_hash = p_phone_hash and reserved_at > t - interval '90 seconds')
     or (select count(*) from renflair_production_guard.attempts where phone_hash = p_phone_hash) >= 5
     or (select count(*) from renflair_production_guard.attempts) >= 30 then
    return false;
  end if;
  insert into renflair_production_guard.attempts(request_hash, phone_hash, reserved_at)
  values (p_request_hash, p_phone_hash, t);
  return true;
end;
$$;
revoke all on function public.renflair_reserve_production_otp_delivery(text,text) from public, anon, authenticated;
grant execute on function public.renflair_reserve_production_otp_delivery(text,text) to service_role;
