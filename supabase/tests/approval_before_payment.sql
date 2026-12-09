do $$
declare u uuid; ref text; rid bigint; a jsonb; b jsonb; other uuid:=gen_random_uuid();
begin
 select id into u from public.users limit 1;
 insert into public.users(id,is_banned) values(other,false);
 insert into public.custom_plans(city_slug,title,price,price_type,seats,status,starts_at,booking_closes_at,audience)
 values('jaipur','Isolated approval-first test',199,'per person',20,'approved',now()+interval '1 day',now()+interval '23 hours','mixed') returning plan_ref into ref;
 begin perform public.payment_reserve_checkout(u,ref,null,1,null); raise exception 'Unexpected success'; exception when others then if sqlerrm not like 'Request a seat%' then raise; end if; end;
 insert into public.plan_requests(user_id,plan_ref,party_size,status) values(u,ref,2,'pending') returning id into rid;
 begin perform public.payment_reserve_checkout(u,ref,rid,1,null); raise exception 'Unexpected success'; exception when others then if sqlerrm <> 'Seat is not eligible for payment' then raise; end if; end;
 update public.plan_requests set status='approved' where id=rid;
 begin perform public.payment_reserve_checkout(other,ref,rid,1,null); raise exception 'Unexpected success'; exception when others then if sqlerrm <> 'Seat is not eligible for payment' then raise; end if; end;
 a:=public.payment_reserve_checkout(u,ref,rid,1,null);
 b:=public.payment_reserve_checkout(u,ref,rid,2,null);
 if (a->>'amount')::int<>39800 or a->>'id'<>b->>'id' or (a->>'request_id')::bigint<>rid then raise exception 'Server amount or idempotency failed'; end if;
 a:=public.payment_attach_order((a->>'id')::bigint,u,'order_approvaltest');
 b:=public.payment_finalize_capture('order_approvaltest','pay_approvaltest',39800,'INR');
 if b->'request'->>'paid_at' is null or (b->'request'->>'id')::bigint<>rid then raise exception 'Capture failed'; end if;
 if has_function_privilege('authenticated','public.payment_reserve_checkout(uuid,text,bigint,integer,text)','EXECUTE') then raise exception 'RPC privilege leak'; end if;
end $$;
select 'approval-only, owner, server amount, idempotency, capture and RPC grants passed' as result;
