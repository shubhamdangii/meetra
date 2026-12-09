-- Read-only moderation history, using the same main-admin authorization as pending reports.
create function public.community_admin_resolved_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Main admins only' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(x order by x.resolved_at desc),'[]'::jsonb) from (
    select r.id,r.reason,r.created_at,r.resolved_at,m.plan_ref,m.body,m.sender_name,m.hidden_at
    from private.community_reports r join public.community_messages m on m.id=r.message_id
    where r.resolved_at is not null order by r.resolved_at desc,r.id desc limit 100
  ) x);
end $$;
revoke all on function public.community_admin_resolved_reports() from public, anon, authenticated;
grant execute on function public.community_admin_resolved_reports() to authenticated;
