-- Isolated staging only; no live checkout activation.
do $guard$
begin
 if to_regclass('staging_provisioning.applied') is null or not exists (
   select 1 from public.custom_plans where id=1368 and plan_ref='x1368-ahmedabad-20270109'
   and title='QA Razorpay Test Checkout' and price=99 and city_slug='ahmedabad'
   and status='approved' and is_active and deleted_at is null
 ) then raise exception 'Expected isolated staging QA fixture missing'; end if;
 if exists(select 1 from private.manual_seat_payment_intents i join public.plan_requests r on r.id=i.request_id
    where r.plan_ref='x1368-ahmedabad-20270109' and (i.sent_at is not null or i.reported_at is not null))
 then raise exception 'Manual payment reconciliation required'; end if;
end $guard$;
-- Only the existing QA event, not any other event.
update public.custom_plans set payment_mode='online'
where id=1368 and plan_ref='x1368-ahmedabad-20270109' and payment_mode='whatsapp';
-- Server-only rights needed by existing invoker RPCs; RLS and public roles unchanged.
grant select on public.custom_plans, public.plan_requests, public.payments, public.refunds to service_role;
grant insert,update on public.payments to service_role;
grant update (party_size,icebreaker,status,paid_at,paid_amount,refund_status) on public.plan_requests to service_role;
grant insert on public.refunds to service_role;
grant usage on sequence public.payments_id_seq,public.refunds_id_seq to service_role;
create or replace function public.payment_reserve_checkout(p_user uuid,p_ref text,p_request bigint default null,p_party integer default 1,p_ice text default null)
returns jsonb language plpgsql security invoker set search_path='' as $function$
declare c public.custom_plans%rowtype; r public.plan_requests%rowtype; p public.payments%rowtype; amount_paise bigint;
begin
 if p_ref is distinct from 'x1368-ahmedabad-20270109' or p_request is null then
   raise exception 'Online checkout is paused outside the QA fixture' using errcode='55000';
 end if;
 if p_party is null or p_party not between 1 and 2 then raise exception 'Invalid party size'; end if;
 if not exists(select 1 from public.users where id=p_user and not is_banned) then raise exception 'Account not available'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||':'||p_ref,0));
 select * into c from public.custom_plans where plan_ref=p_ref;
 if not found or c.id<>1368 or c.title<>'QA Razorpay Test Checkout' or c.price<>99 or c.city_slug<>'ahmedabad'
 or c.deleted_at is not null or c.status<>'approved' or c.is_active is not true or c.payment_mode<>'online'
 or c.starts_at is null or c.booking_closes_at is null or now()>=least(c.booking_closes_at,c.starts_at-interval '1 hour')
 or c.price_type='free' then raise exception 'QA fixture not open'; end if;
 select * into r from public.plan_requests where id=p_request and user_id=p_user and plan_ref=p_ref;
 if not found or r.status<>'approved' or r.paid_at is not null or r.is_complimentary or r.auto_closed_at is not null
 or r.party_size is distinct from p_party then raise exception 'Seat is not eligible for payment'; end if;
 amount_paise:=c.price::bigint*100*r.party_size;
 if amount_paise<=0 or amount_paise>2147483647 then raise exception 'Invalid event price'; end if;
 if exists(select 1 from public.payments where user_id=p_user and plan_ref=p_ref and status not in ('created','failed'))
 then raise exception 'Existing payment must be reconciled'; end if;
 select * into p from public.payments where user_id=p_user and plan_ref=p_ref and status in ('created','failed')
 order by id desc limit 1 for update;
 if found then
   if p.amount<>amount_paise or p.party_size<>r.party_size or p.request_id is distinct from p_request then
     raise exception 'An earlier checkout needs reconciliation'; end if;
   return to_jsonb(p);
 end if;
 insert into public.payments(user_id,plan_ref,request_id,party_size,icebreaker,amount,rzp_order_id)
 values(p_user,p_ref,p_request,r.party_size,left(r.icebreaker,300),amount_paise,'pending_'||gen_random_uuid()::text) returning * into p;
 return to_jsonb(p);
end $function$;
revoke all on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) from public,anon,authenticated;
grant execute on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) to service_role;
