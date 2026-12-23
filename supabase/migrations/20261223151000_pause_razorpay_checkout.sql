-- Emergency pause of new checkout only. Historical status/verification/refunds remain available.
begin;
set local lock_timeout = '5s';
alter table public.custom_plans alter column payment_mode set default 'whatsapp';
update public.custom_plans set payment_mode='whatsapp'
where payment_mode='online' and price>0 and price_type<>'free' and deleted_at is null
and status in ('approved','draft','pending') and starts_at>now();
create or replace function public.payment_reserve_checkout(p_user uuid, p_ref text, p_request bigint default null, p_party integer default 1, p_ice text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 raise exception 'Online checkout is paused. Wait for official Minglos payment instructions. If you already paid, do not pay again.' using errcode='55000';
end $$;
revoke all on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) from public,anon,authenticated;
grant execute on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) to service_role;
commit;
