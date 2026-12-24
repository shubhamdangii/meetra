-- BollyTech phase 3B.1: prospective assent and immutable snapshot.
-- QA DRAFT ONLY. No active row is inserted; do not install or activate in production
-- until cancellation, staff reconciliation, rebooking, UI and full gates pass together.
-- Activation must be a separately reviewed, serialized operation after the final
-- compatible release is verified. Existing bookings keep NULL (legacy promise).
create table private.bollytech_refund_policy_activation (
  plan_ref text primary key check (plan_ref='x1139-bhilwara-20261226'),
  policy_version text not null check (policy_version='bollytech-tier-v1'),
  listed_at timestamptz not null check (listed_at='2026-12-23 09:20:40.197974+00'::timestamptz),
  starts_at timestamptz not null check (starts_at='2026-12-26 13:30:00+00'::timestamptz),
  activated_at timestamptz not null default clock_timestamp(),
  check (activated_at>=listed_at and activated_at<starts_at)
);
alter table private.bollytech_refund_policy_activation enable row level security;
revoke all on private.bollytech_refund_policy_activation from public,anon,authenticated,service_role;

alter table public.plan_requests add column bollytech_refund_policy_version text
  check (bollytech_refund_policy_version is null or
    (plan_ref='x1139-bhilwara-20261226' and bollytech_refund_policy_version='bollytech-tier-v1'));
-- This is assent, not a user-selectable refund calculation. No UPDATE grant.
grant insert (bollytech_refund_policy_version) on public.plan_requests to authenticated;

create table private.bollytech_refund_policy_acceptances (
  request_id bigint primary key references public.plan_requests(id),
  policy_version text not null check (policy_version='bollytech-tier-v1'),
  listed_at timestamptz not null check (listed_at='2026-12-23 09:20:40.197974+00'::timestamptz),
  starts_at timestamptz not null check (starts_at='2026-12-26 13:30:00+00'::timestamptz),
  accepted_at timestamptz not null check (accepted_at>=listed_at and accepted_at<starts_at),
  expected_amount_paise integer not null check (expected_amount_paise in (99900,499900,999900))
);
alter table private.bollytech_refund_policy_acceptances enable row level security;
revoke all on private.bollytech_refund_policy_acceptances from public,anon,authenticated,service_role;

-- Public offer contains no booking details or private timestamps; the guest must
-- agree to the exact version before inserting a new request. Empty means the
-- existing policy remains in effect. A stale client without assent fails closed
-- after activation, rather than silently assigning a different financial policy.
create function public.bollytech_refund_policy_offer() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('version',a.policy_version,'listed_at',a.listed_at,'starts_at',a.starts_at)
  from private.bollytech_refund_policy_activation a
  where a.plan_ref='x1139-bhilwara-20261226'
$$;
revoke all on function public.bollytech_refund_policy_offer() from public,anon,authenticated;
grant execute on function public.bollytech_refund_policy_offer() to anon,authenticated;

create function private.guard_bollytech_policy_assent() returns trigger
language plpgsql security definer set search_path='' as $$
declare offer private.bollytech_refund_policy_activation%rowtype;
begin
  if tg_op='UPDATE' then
    if new.bollytech_refund_policy_version is distinct from old.bollytech_refund_policy_version
      or ((old.plan_ref='x1139-bhilwara-20261226' or new.plan_ref='x1139-bhilwara-20261226')
        and (new.plan_ref is distinct from old.plan_ref or new.user_id is distinct from old.user_id))
      or (old.bollytech_refund_policy_version is not null and
        (new.bollytech_pass_size is distinct from old.bollytech_pass_size or new.party_size is distinct from old.party_size)) then
      raise exception 'The original booking and accepted refund policy cannot be changed' using errcode='42501';
    end if;
    return new;
  end if;
  if new.plan_ref is distinct from 'x1139-bhilwara-20261226' then
    if new.bollytech_refund_policy_version is not null then
      raise exception 'This refund policy is for BollyTech only' using errcode='22023';
    end if;
    return new;
  end if;
  -- Same event lock as the current join/payment/cancellation functions;
  -- the final activation transaction must take this lock too.
  perform private.lock_event_seats(new.plan_ref,false);
  select * into offer from private.bollytech_refund_policy_activation where plan_ref=new.plan_ref;
  if not found then
    if new.bollytech_refund_policy_version is not null then
      raise exception 'Refund terms changed. Refresh the event before joining.' using errcode='22023';
    end if;
    return new;
  end if;
  if new.bollytech_refund_policy_version is distinct from offer.policy_version then
    raise exception 'Read and accept the current BollyTech refund policy before joining. Refresh the event.' using errcode='22023';
  end if;
  if auth.uid() is null or new.user_id is distinct from private.current_user_id() then
    raise exception 'Only the guest can accept their own booking terms' using errcode='42501';
  end if;
  if private.bollytech_price(new.bollytech_pass_size) is null or
    new.party_size is distinct from new.bollytech_pass_size then
    raise exception 'Choose an eligible BollyTech pass before joining' using errcode='22023';
  end if;
  if clock_timestamp()<offer.activated_at or clock_timestamp()>=offer.starts_at or
    not exists(select 1 from public.custom_plans e where e.plan_ref=new.plan_ref
      and e.approved_at=offer.listed_at and e.starts_at=offer.starts_at and e.price=999 and e.seats=150 and private.event_ready(e)) then
    raise exception 'Event terms or availability changed. Refresh the event.' using errcode='22023';
  end if;
  return new;
end $$;
revoke all on function private.guard_bollytech_policy_assent() from public,anon,authenticated;
create trigger a2_guard_bollytech_policy_assent
before insert or update on public.plan_requests for each row execute function private.guard_bollytech_policy_assent();

create function private.record_bollytech_policy_assent() returns trigger
language plpgsql security definer set search_path='' as $$
declare offer private.bollytech_refund_policy_activation%rowtype;
begin
  if new.bollytech_refund_policy_version is null then return new; end if;
  select * into strict offer from private.bollytech_refund_policy_activation
    where plan_ref=new.plan_ref and policy_version=new.bollytech_refund_policy_version;
  -- Same transaction; the before-insert guard holds the event lock.
  insert into private.bollytech_refund_policy_acceptances(request_id,policy_version,listed_at,starts_at,accepted_at,expected_amount_paise)
    values(new.id,offer.policy_version,offer.listed_at,offer.starts_at,clock_timestamp(),private.bollytech_price(new.bollytech_pass_size));
  return new;
end $$;
revoke all on function private.record_bollytech_policy_assent() from public,anon,authenticated;
-- Runs before the existing ab_instant_join AFTER INSERT trigger.
create trigger a2_record_bollytech_policy_assent after insert on public.plan_requests
for each row execute function private.record_bollytech_policy_assent();

create function private.reject_bollytech_policy_history_mutation() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  raise exception 'The BollyTech refund policy audit is immutable' using errcode='42501';
end $$;
revoke all on function private.reject_bollytech_policy_history_mutation() from public,anon,authenticated;
create trigger immutable_bollytech_policy_activation before update or delete on private.bollytech_refund_policy_activation
for each row execute function private.reject_bollytech_policy_history_mutation();
create trigger immutable_bollytech_policy_acceptances before update or delete on private.bollytech_refund_policy_acceptances
for each row execute function private.reject_bollytech_policy_history_mutation();
