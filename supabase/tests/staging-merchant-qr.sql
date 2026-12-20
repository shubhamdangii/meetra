-- Isolated meetra-staging only. Test references, no live money.
create table if not exists private.stg_upi_reviews (
 request_id bigint primary key references public.plan_requests(id) on delete cascade,
 utr text not null unique check (utr ~ '^[0-9]{12}$'),
 paise bigint not null check (paise > 0),
 submitted_at timestamptz not null default now(),
 reviewed_by uuid, reviewed_at timestamptz
);
alter table private.stg_upi_reviews enable row level security;
revoke all on private.stg_upi_reviews from public,anon,authenticated;

create table if not exists private.stg_phonepe_config (
 singleton boolean primary key check(singleton), uri text not null check(uri like 'upi://pay?pa=%')
);
alter table private.stg_phonepe_config enable row level security;
revoke all on private.stg_phonepe_config from public,anon,authenticated;

create or replace function public.stg_upi(p_id bigint,p_action text,p_utr text default null,p_paise bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
 who uuid:=private.current_user_id();
 r public.plan_requests;
 c public.custom_plans;
 receipt private.stg_upi_reviews;
 amount bigint;
 pay jsonb;
 result jsonb;
 oid_text text;
begin
 if who is null then raise exception 'Sign in first'; end if;
 select * into r from public.plan_requests where id=p_id;
 if not found then raise exception 'Booking unavailable'; end if;
 if p_action in ('review','confirm','reject') then
   if private.is_admin() is not true then raise exception 'Admin access required'; end if;
 elsif p_action is null or p_action not in ('read','submit') or r.user_id is distinct from who then
   raise exception 'Booking unavailable';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(r.user_id::text||':'||r.plan_ref,0));
 select * into r from public.plan_requests where id=p_id for update;
 if not found or r.status is distinct from 'approved' or r.paid_at is not null then raise exception 'Refresh the booking'; end if;
 select * into c from public.custom_plans where plan_ref=r.plan_ref for share;
 if not found or private.event_ready(c) is not true or c.price_type='free' or c.price<=0 then raise exception 'Event unavailable'; end if;
 amount:=c.price::bigint*100*r.party_size;
 select * into receipt from private.stg_upi_reviews where request_id=r.id for update;
 if p_action in ('read','review') then
   if p_action='read' and receipt.utr is null then
     if now()>=least(c.booking_closes_at,c.starts_at-interval '2 hours') or exists(select from public.payments where request_id=r.id and status in ('paid','created') and rzp_order_id not like 'pending_%') then raise exception 'Checkout unavailable'; end if;
     return jsonb_build_object('paise',amount,'uri',(select uri from private.stg_phonepe_config where singleton));
   end if;
   return jsonb_build_object('utr',receipt.utr,'paise',amount);
 end if;
 if p_utr is null or p_utr !~ '^[0-9]{12}$' or p_paise is distinct from amount then raise exception 'Check reference and amount'; end if;
 if p_action='submit' then
   if now()>=least(c.booking_closes_at,c.starts_at-interval '2 hours') then raise exception 'Payment window closed'; end if;
   if receipt.utr is not null then raise exception 'Reference already submitted'; end if;
   if exists(select from public.payments where request_id=r.id and status in ('paid','created') and rzp_order_id not like 'pending_%') then raise exception 'Another checkout exists'; end if;
   insert into private.stg_upi_reviews(request_id,utr,paise) values(r.id,p_utr,amount);
   return jsonb_build_object('utr',p_utr,'paise',amount);
 end if;
 if receipt.utr is distinct from p_utr or receipt.reviewed_at is not null then raise exception 'Refresh review'; end if;
 if p_action='reject' then
   delete from private.stg_upi_reviews where request_id=r.id;
   return jsonb_build_object('paise',amount);
 end if;
 if receipt.paise is distinct from amount then raise exception 'Amount changed'; end if;
 pay:=public.payment_reserve_checkout(r.user_id,r.plan_ref,r.id,r.party_size,null);
 if pay->>'rzp_order_id' not like 'pending_%' or (pay->>'amount')::bigint is distinct from amount then raise exception 'Checkout conflict'; end if;
 oid_text:='order_STGUPI'||(pay->>'id');
 perform public.payment_attach_order((pay->>'id')::bigint,r.user_id,oid_text);
 result:=public.payment_finalize_capture(oid_text,'pay_STGUPI'||(pay->>'id'),amount::int,'INR','{"method":"upi_manual_staging"}'::jsonb);
 if result->>'payment_status' is distinct from 'paid' or (result#>>'{request,id}')::bigint is distinct from r.id or result#>>'{request,paid_at}' is null then raise exception 'Payment was not recorded'; end if;
 update private.stg_upi_reviews set reviewed_by=who,reviewed_at=now() where request_id=r.id;
 return jsonb_build_object('verified',true);
exception when unique_violation then raise exception 'Reference unavailable';
end $fn$;
revoke all on function public.stg_upi(bigint,text,text,bigint) from public,anon;
grant execute on function public.stg_upi(bigint,text,text,bigint) to authenticated;
notify pgrst,'reload schema';

-- Staging only. Same host criteria as private.event_ready, with actionable reasons.
create or replace function public.stg_host_check(p_ref text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ids bigint[]; c public.custom_plans; reasons text[] := '{}';
begin
 if private.is_admin() is not true then raise exception 'Admin only' using errcode='42501'; end if;
 select coalesce(array_agg(h.id),'{}') into ids from public.host_profiles h
 join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id
 where h.status='active' and h.deleted_at is null and not u.is_banned and not coalesce(h.account_reapproval_required,false);
 if p_ref is null then return to_jsonb(ids); end if;
 select * into strict c from public.custom_plans where plan_ref=p_ref;
 if c.host_id is null then reasons:=array_append(reasons,'Assign a host in Events.');
 elsif not (c.host_id=any(ids)) or not exists(select from public.host_profiles h where h.id=c.host_id and h.city_slug=c.city_slug) then
 reasons:=array_append(reasons,'The assigned profile needs an active, linked host account in this city. Reassign it in Events.');
 end if;
 if not exists(select from public.event_locations l where l.plan_id=c.id and (nullif(trim(l.address),'') is not null or (nullif(trim(l.maps_url),'') is not null and private.valid_maps_url(l.maps_url)))) then
 reasons:=array_append(reasons,'Add an address or valid Maps link.'); end if;
 if not exists(select from public.event_locations l where l.plan_id=c.id and nullif(trim(l.meeting_point),'') is not null) then
 reasons:=array_append(reasons,'Add a meeting point in Events.'); end if;
 if not private.event_ready(c) and cardinality(reasons)=0 then reasons:=array_append(reasons,'Check event publication and required details.'); end if;
 return jsonb_build_object('ready',private.event_ready(c),'reason',array_to_string(reasons,' '),'name',c.host_name,'assigned',c.host_id is not null);
end $$;
revoke all on function public.stg_host_check(text) from public,anon;
grant execute on function public.stg_host_check(text) to authenticated;
