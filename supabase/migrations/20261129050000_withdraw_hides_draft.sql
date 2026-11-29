-- BUG-5: withdrawing (or dropping a rejected) "new event" request left its draft in the admin Event list.
-- The draft is now hidden with deleted_at (kept in the table and in the audit log, nothing is erased).
-- Rollback: re-run admin_withdraw_request from 20261123000000_phase2_maker_checker.sql.
create or replace function public.admin_withdraw_request(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.admin_requests;
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode = 'insufficient_privilege'; end if;
  select * into r from public.admin_requests where id = p_id for update;
  if not found or r.maker_id <> private.current_user_id() then raise exception 'Only the admin who made this request can withdraw it'; end if;
  if r.status not in ('pending', 'rejected') then raise exception '% is already %', r.req_no, r.status; end if;
  update public.admin_requests set status = 'withdrawn', decided_at = now() where id = p_id;
  -- a new event that was never approved: hide its draft (kept in the table and the audit log)
  if r.entity = 'event' and r.action = 'create' then
    update public.custom_plans set status = 'draft', deleted_at = now()
    where id = r.target_id and status in ('pending', 'draft') and deleted_at is null;
  end if;
  perform private.log('withdrawn', 'request', r.req_no, r.req_no || ' withdrawn by maker');
end $$;
