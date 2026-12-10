-- An event can be cancelled while its individual requests are still confirmed.
-- Apply the event status check to pass issuance, QR resolution and manual check-in.
set local lock_timeout = '3s';

create or replace function private.door_eligible(r public.plan_requests) returns boolean
language sql stable security definer set search_path = '' as $$
  select r.status in ('approved', 'attended')
    and r.refund_status is distinct from 'refunded'
    and exists (
      select 1
      from public.custom_plans c
      where c.plan_ref = r.plan_ref
        and c.status = 'approved'
        and c.deleted_at is null
        and (c.price_type = 'free' or c.price = 0 or r.paid_at is not null)
    )
$$;

revoke all on function private.door_eligible(public.plan_requests) from public, anon, authenticated;
