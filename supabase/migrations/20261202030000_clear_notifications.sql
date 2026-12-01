-- "Clear notifications" (owner, 2 Dec 2026): anyone can delete all of their own notifications in one tap.
-- Rollback: drop function public.clear_my_notifications();
create or replace function public.clear_my_notifications()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if private.current_user_id() is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  delete from public.admin_notifications where user_id = private.current_user_id();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.clear_my_notifications() from public, anon;
grant execute on function public.clear_my_notifications() to authenticated;
