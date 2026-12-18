-- Read-only admin reporting. Keep manual receipts separate from Razorpay and never
-- treat unpaid orders as money received. No change to booking or refund state.
create or replace function public.admin_booking_growth_summary()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(private.is_admin(),false) then
   raise exception 'Main admins only' using errcode='42501';
 end if;
 return jsonb_build_object(
  'members_30d', (select count(distinct user_id) from public.plan_requests where status in ('approved','attended') and created_at >= now() - interval '30 days'),
  'repeat_members_30d', (select count(*) from (select user_id from public.plan_requests where status in ('approved','attended') and created_at >= now() - interval '30 days' group by user_id having count(distinct plan_ref)>1) r),
  'manual_receipts', (select count(*) from private.manual_booking_receipts),
  'manual_amount', (select coalesce(sum(amount),0) from private.manual_booking_receipts),
  'unfinished_online_amount', (select coalesce(sum(amount),0) from public.payments where status='created' and paid_at is null and currency='INR')
 );
end $$;
revoke all on function public.admin_booking_growth_summary() from public,anon;
grant execute on function public.admin_booking_growth_summary() to authenticated;
