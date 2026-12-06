-- Run after the migration, inside BEGIN/ROLLBACK. Never run provider calls.
do $$
declare u uuid; city text; ref text; plan bigint; a jsonb; b jsonb; settled jsonb; rid bigint; tests integer:=0;
begin
 select id into u from public.users where not is_banned and auth_id is not null limit 1;
 select slug into city from public.cities where is_live limit 1;
 if u is null or city is null then raise exception 'Fixture prerequisites missing'; end if;
 insert into public.custom_plans(starts_on,city_slug,title,category,time_label,end_label,area,price,price_type,seats,status,starts_at,ends_at,booking_closes_at,audience)
 values(current_date+1,city,'ROLLBACK ONLY payment test','games','8 pm','10 pm','Test venue',199,'per person',20,'approved',now()+interval '1 day',now()+interval '26 hours',now()+interval '23 hours','mixed') returning id,plan_ref into plan,ref;
 a:=public.payment_reserve_checkout(u,ref,null,1,'test');
 b:=public.payment_reserve_checkout(u,ref,null,1,'changed text');
 if a->>'id'<>b->>'id' or (a->>'amount')::integer<>19900 then raise exception 'Reservation reuse or amount failed'; end if; tests:=tests+1;
 begin perform public.payment_reserve_checkout(u,ref,null,2,null); raise exception 'Expected participant conflict'; exception when others then if sqlerrm='Expected participant conflict' then raise; end if; end; tests:=tests+1;
 a:=public.payment_attach_order((a->>'id')::bigint,u,'order_TEST'||(a->>'id'));
 settled:=public.payment_finalize_capture(a->>'rzp_order_id','pay_TEST'||(a->>'id'),19900,'INR');
 rid:=(settled->'request'->>'id')::bigint;
 if rid is null or settled->'request'->>'paid_at' is null then raise exception 'Capture failed to create booking'; end if; tests:=tests+1;
 settled:=public.payment_finalize_capture(a->>'rzp_order_id','pay_TEST'||(a->>'id'),19900,'INR');
 if (settled->'request'->>'id')::bigint<>rid then raise exception 'Repeat capture created another booking'; end if; tests:=tests+1;
 begin perform public.payment_finalize_capture(a->>'rzp_order_id','pay_TEST'||(a->>'id'),1,'INR'); raise exception 'Amount bypass'; exception when others then if sqlerrm='Amount bypass' then raise; end if; end; tests:=tests+1;
 update public.plan_requests set status='cancelled' where id=rid;
 settled:=public.payment_finalize_capture(a->>'rzp_order_id','pay_TEST'||(a->>'id'),19900,'INR');
 if settled->'request' is not null and settled->'request'->>'status'<>'cancelled' then raise exception 'Replay reopened cancellation'; end if; tests:=tests+1;
 -- A second event isolates a capture that arrives after the checkout cutoff.
 insert into public.custom_plans(starts_on,city_slug,title,category,time_label,end_label,area,price,price_type,seats,status,starts_at,ends_at,booking_closes_at,audience)
 values(current_date+1,city,'ROLLBACK ONLY late payment','games','8 pm','10 pm','Test venue',99,'per person',20,'approved',now()+interval '1 day',now()+interval '26 hours',now()+interval '23 hours','mixed') returning id,plan_ref into plan,ref;
 a:=public.payment_reserve_checkout(u,ref,null,1,null);
 a:=public.payment_attach_order((a->>'id')::bigint,u,'order_TEST'||(a->>'id'));
 update public.custom_plans set starts_at=now()+interval '1 hour',booking_closes_at=now()+interval '1 hour' where id=plan;
 begin perform public.payment_reserve_checkout(u,ref,null,1,null); raise exception 'Cutoff bypass'; exception when others then if sqlerrm='Cutoff bypass' then raise; end if; end; tests:=tests+1;
 settled:=public.payment_finalize_capture(a->>'rzp_order_id','pay_TEST'||(a->>'id'),9900,'INR');
 if settled->>'payment_status'<>'refund_pending' or exists(select 1 from public.plan_requests where user_id=u and plan_ref=ref) then raise exception 'Late capture admitted a guest'; end if; tests:=tests+1;
 if not exists(select 1 from public.refunds where payment_id=(a->>'id')::bigint and status='processing') then raise exception 'Refund was not queued'; end if; tests:=tests+1;
 settled:=public.payment_finalize_capture(a->>'rzp_order_id','pay_TEST'||(a->>'id'),9900,'INR');
 if (select count(*) from public.refunds where payment_id=(a->>'id')::bigint)<>1 then raise exception 'Duplicate refund queued'; end if; tests:=tests+1;
 if has_function_privilege('authenticated','public.payment_finalize_capture(text,text,integer,text,jsonb)','EXECUTE') or has_function_privilege('anon','public.payment_reserve_checkout(uuid,text,bigint,integer,text)','EXECUTE') then raise exception 'Payment RPC exposed'; end if; tests:=tests+1;
 raise notice '% payment integrity checks passed',tests;
end $$;
select 'Payment integrity tests passed; fixture transaction rolled back' as result;
