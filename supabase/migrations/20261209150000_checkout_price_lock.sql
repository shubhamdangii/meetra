-- Keep the amount of an already reserved checkout stable across event price edits.
-- Do not create a new provider order until the original order has been reconciled.
set local lock_timeout = '5s';
create or replace function public.payment_reserve_checkout(p_user uuid, p_ref text, p_request bigint default null, p_party integer default 1, p_ice text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.custom_plans%rowtype; r public.plan_requests%rowtype; p public.payments%rowtype; amount_paise bigint;
begin
 if p_request is null then raise exception 'Request a seat and wait for approval before paying'; end if;
 if p_party is null or p_party not between 1 and 2 then raise exception 'Select one or two participants'; end if;
 if not exists(select 1 from public.users where id=p_user and not is_banned) then raise exception 'Account not available'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||':'||p_ref,0));
 select * into c from public.custom_plans where plan_ref=p_ref;
 if not found or c.deleted_at is not null or c.status<>'approved' or c.is_active is not true then raise exception 'This event is not open'; end if;
 if c.starts_at is null then raise exception 'Event time not available'; end if;
 if now()>=least(c.booking_closes_at,c.starts_at-interval '1 hour') then raise exception 'Booking and payment close one hour before the event'; end if;
 if c.price_type='free' or c.price<=0 then raise exception 'This event is free'; end if;
 select * into r from public.plan_requests where user_id=p_user and plan_ref=p_ref;
 if r.id is distinct from p_request or r.status is distinct from 'approved' or r.paid_at is not null then raise exception 'Seat is not eligible for payment'; end if;
 p_party:=r.party_size;
 amount_paise:=c.price::bigint*100*p_party;
 if amount_paise<=0 or amount_paise>2147483647 then raise exception 'Invalid event price'; end if;
 select * into p from public.payments where user_id=p_user and plan_ref=p_ref
   and (status in ('created','failed') or (status='paid' and request_id is null)) order by id desc limit 1 for update;
 if found then
   if p.party_size<>p_party or p.request_id is distinct from p_request then
     raise exception 'An earlier checkout is still open. Use its original participant selection or contact support';
   end if;
   return to_jsonb(p) || jsonb_build_object('price_locked', p.amount <> amount_paise);
 end if;
 insert into public.payments(user_id,plan_ref,request_id,party_size,icebreaker,amount,rzp_order_id)
 values(p_user,p_ref,p_request,p_party,left(p_ice,300),amount_paise,'pending_'||gen_random_uuid()::text) returning * into p;
 return to_jsonb(p);
end $$;

revoke all on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) from public,anon,authenticated;
grant execute on function public.payment_reserve_checkout(uuid,text,bigint,integer,text) to service_role;
