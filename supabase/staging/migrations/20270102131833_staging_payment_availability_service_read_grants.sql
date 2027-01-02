-- Staging-only. Restore the minimum column reads required by the authenticated payments availability check.
-- No public or authenticated grants; leave RLS unchanged.
grant select (id, auth_id, display_name, is_banned) on public.users to service_role;
grant select (plan_ref, title, status, is_active, deleted_at) on public.custom_plans to service_role;
