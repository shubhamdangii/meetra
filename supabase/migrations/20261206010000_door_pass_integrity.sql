-- Additive rollout. Old clients can still use the staff guest list.
set local lock_timeout = '3s';
create table private.door_tokens (
  request_id bigint primary key references public.plan_requests(id) on delete cascade,
  token uuid not null unique default gen_random_uuid()
);
alter table private.door_tokens enable row level security;
revoke all on private.door_tokens from public, anon, authenticated;

create function private.door_eligible(r public.plan_requests) returns boolean
language sql stable security definer set search_path = '' as $$
  select r.status in ('approved','attended') and r.refund_status is distinct from 'refunded'
    and exists (select 1 from public.custom_plans c where c.plan_ref=r.plan_ref
      and c.deleted_at is null and (c.price_type='free' or c.price=0 or r.paid_at is not null))
$$;
revoke all on function private.door_eligible(public.plan_requests) from public, anon, authenticated;

create function private.invalidate_door_token() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status not in ('approved','attended') or new.user_id is distinct from old.user_id
     or new.plan_ref is distinct from old.plan_ref or new.refund_status='refunded' then
    delete from private.door_tokens where request_id=old.id;
  end if;
  return new;
end $$;
revoke all on function private.invalidate_door_token() from public, anon, authenticated;
create trigger invalidate_door_token after update on public.plan_requests
for each row execute function private.invalidate_door_token();

create function public.my_door_token(p_id bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.plan_requests%rowtype;
begin
  select * into r from public.plan_requests where id=p_id and user_id=private.current_user_id() for update;
  if not found or not private.door_eligible(r) then return null; end if;
  insert into private.door_tokens(request_id) values (p_id) on conflict do nothing;
  return (select token from private.door_tokens where request_id=p_id);
end $$;

create function public.resolve_door_token(p_token uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select r.id from private.door_tokens t join public.plan_requests r on r.id=t.request_id
  where t.token=p_token and (private.can_manage_plan(r.plan_ref) or private.is_plan_host(r.plan_ref))
    and private.door_eligible(r)
$$;
revoke all on function public.my_door_token(bigint), public.resolve_door_token(uuid) from public, anon;
grant execute on function public.my_door_token(bigint), public.resolve_door_token(uuid) to authenticated;

create or replace function public.admin_check_in(p_request_id bigint, p_plan_ref text default null, p_undo boolean default false)
returns table (request_id bigint, plan_ref text, display_name text, avatar_url text, party_size smallint,
               status text, checked_in_at timestamptz, already boolean)
language plpgsql security definer set search_path = '' as $$
declare r public.plan_requests%rowtype; was boolean;
begin
  select * into r from public.plan_requests pr where pr.id = p_request_id for update;
  if not found then raise exception 'No pass with this number' using errcode = 'no_data_found'; end if;
  if not (private.can_manage_plan(r.plan_ref) or private.is_plan_host(r.plan_ref)) then
    raise exception 'This pass is for a plan you don''t run' using errcode = 'insufficient_privilege';
  end if;
  if p_plan_ref is not null and r.plan_ref <> p_plan_ref then
    raise exception 'This pass is for another plan (%)', r.plan_ref using errcode = 'check_violation';
  end if;
  if r.status not in ('approved', 'attended') then
    raise exception 'Not confirmed for this plan (status: %)', r.status using errcode = 'check_violation';
  end if;
  if not coalesce(p_undo,false) and not private.door_eligible(r) then
    raise exception 'Check payment and event status before admitting this guest' using errcode = 'check_violation';
  end if;
  was := r.status = 'attended';
  perform set_config('meetra.door', '1', true);
  if p_undo then
    update public.plan_requests set status = 'approved', checked_in_at = null, checked_in_by = null where id = r.id;
  elsif not was then
    update public.plan_requests set status = 'attended', checked_in_at = now(), checked_in_by = private.current_user_id() where id = r.id;
  end if;
  perform set_config('meetra.door', '', true);
  return query
  select pr.id, pr.plan_ref, u.display_name, u.avatar_url, pr.party_size, pr.status, pr.checked_in_at, was and not p_undo
  from public.plan_requests pr join public.users u on u.id = pr.user_id where pr.id = r.id;
end $$;
