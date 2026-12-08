// Synthetic database only: PGLITE_MODULE=/path/to/pglite/dist/index.cjs node web/tests/audit/approval-first-payment-db.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
(async()=>{
 const db=new PGlite();try{
 await db.exec(read('supabase/tests/payment_fixture.sql'));
 await db.exec(`alter table users add column display_name text; alter table plan_requests add column decided_at timestamptz; alter table plan_requests add column created_at timestamptz default now(); alter table plan_requests add column auto_closed_at timestamptz;
 create schema auth; create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create function private.current_user_id() returns uuid language sql as $$ select auth.uid() $$;
 create function private.is_plan_host(p_ref text) returns boolean language sql as $$ select coalesce(auth.uid()='33333333-3333-4333-8333-333333333333'::uuid and p_ref='x-paid',false) $$;
 create function private.can_manage_plan(p_ref text) returns boolean language sql as $$ select false $$;
 create function private.plan_started(p_ref text) returns boolean language sql as $$ select exists(select 1 from public.custom_plans where plan_ref=p_ref and starts_at<=now()) $$;
 grant usage on schema auth,private to authenticated;
 insert into users(id,display_name) values('33333333-3333-4333-8333-333333333333','Host'),('44444444-4444-4444-8444-444444444444','Other');
 `);
 for(const name of ['20261206172218_payment_checkout_integrity','20261206173938_payment_refund_dispatch','20261208090000_event_seat_capacity','20261208091000_approval_first_payments'])await db.exec('begin;'+read('supabase/migrations/'+name+'.sql')+'commit;');
 await db.exec(`create trigger rules before update on plan_requests for each row execute function private.plan_request_rules();
 insert into custom_plans(plan_ref,price,price_type,seats,status,starts_at,booking_closes_at) values
 ('x-paid',499,'reservation',2,'approved',now()+interval '2 days',now()+interval '47 hours'),
 ('x-free',0,'free',5,'approved',now()+interval '2 days',now()+interval '47 hours'),
 ('x-closed',100,'reservation',5,'approved',now()+interval '30 minutes',now()+interval '30 minutes');
 insert into plan_requests(plan_ref,user_id,party_size,status,decided_at) values
 ('x-paid','11111111-1111-4111-8111-111111111111',2,'pending',null),
 ('x-free','11111111-1111-4111-8111-111111111111',1,'approved',now()),
 ('x-closed','11111111-1111-4111-8111-111111111111',1,'approved',now()),
 ('x-paid','44444444-4444-4444-8444-444444444444',1,'pending',null);`);
 const user='11111111-1111-4111-8111-111111111111';
 const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
 const reserve=(ref,id,uid=user)=>scalar('select payment_reserve_link($1,$2,$3)',[uid,ref,id]);
 await db.exec('set role authenticated');
 await assert.rejects(reserve('x-paid',1),/permission denied/);
 await assert.rejects(db.query('select host_approve_request($1,$2)',['x-paid',1]),/assigned host/);
 await db.exec('reset role; set role service_role');
 await assert.rejects(reserve('x-paid',1),/not eligible/);
 await assert.rejects(reserve('x-free',2),/free/);
 await assert.rejects(reserve('x-closed',3),/close/);
 await assert.rejects(scalar('select payment_reserve_checkout($1,$2)',[user,'x-paid']),/permission denied/);
 await db.exec("reset role; select set_config('test.uid','33333333-3333-4333-8333-333333333333',false); set role authenticated");
 await assert.rejects(db.query('select host_approve_request($1,$2)',['x-free',2]),/assigned host/);
 await db.query('select host_approve_request($1,$2)',['x-paid',1]);
 assert.equal((await db.query("select * from host_payment_requests('x-paid')")).rows[0].status,'approved');
 await assert.rejects(db.query('select host_approve_request($1,$2)',['x-paid',4]),/Event capacity reached/);
 await db.exec("reset role; select set_config('test.uid','',false); set role service_role");
 await assert.rejects(reserve('x-paid',1,'44444444-4444-4444-8444-444444444444'),/not eligible/);
 const pay=await reserve('x-paid',1);assert.equal(pay.amount,99800);assert.equal((await reserve('x-paid',1)).id,pay.id);
 await scalar('select payment_attach_link($1,$2)',[pay.id,'plink_Test']);
 const settle=(amount=99800,link='plink_Test',payment='pay_Test')=>scalar('select payment_finalize_link($1,$2,$3,$4,$5,$6)',[pay.id,link,'order_Test',payment,amount,'INR']);
 await assert.rejects(settle(49900),/details do not match/);
 await assert.rejects(settle(99800,'plink_Other'),/already attached/);
 assert.equal(await scalar('select paid_at from plan_requests where id=1'),null);
 const done=await settle();assert.equal(done.payment_status,'paid');assert.equal(done.request.paid_amount,99800);assert.ok(done.request.paid_at);
 assert.equal((await settle()).payment_status,'paid');
 await assert.rejects(reserve('x-paid',1),/not eligible/);
 await assert.rejects(settle(99800,'plink_Test','pay_Other'),/identity mismatch/);
 await db.exec("reset role; insert into custom_plans(plan_ref,price,price_type,seats,status,starts_at,booking_closes_at) values('x-cancelled',299,'reservation',2,'approved',now()+interval '2 days',now()+interval '47 hours'); insert into plan_requests(plan_ref,user_id,party_size,status,decided_at) values('x-cancelled','11111111-1111-4111-8111-111111111111',1,'approved',now()); set role service_role");
 const cancelled=await reserve('x-cancelled',5);
 await db.exec("update plan_requests set status='cancelled' where id=5");
 const late=await scalar('select payment_finalize_link($1,$2,$3,$4,$5,$6)',[cancelled.id,'plink_Cancel','order_Cancel','pay_Cancel',29900,'INR']);
 assert.equal(late.payment_status,'refund_pending');assert.ok(late.refund_id);assert.equal(await scalar('select paid_at from plan_requests where id=5'),null);
 await db.exec("reset role; insert into custom_plans(plan_ref,price,price_type,seats,status,starts_at,booking_closes_at) values('x-changed',299,'reservation',2,'approved',now()+interval '2 days',now()+interval '47 hours'); insert into plan_requests(plan_ref,user_id,party_size,status,decided_at) values('x-changed','11111111-1111-4111-8111-111111111111',1,'approved',now()); set role service_role");
 const changed=await reserve('x-changed',6);
 await db.exec("update custom_plans set price=399 where plan_ref='x-changed'");
 const wrong=await scalar('select payment_finalize_link($1,$2,$3,$4,$5,$6)',[changed.id,'plink_Change','order_Change','pay_Change',29900,'INR']);
 assert.equal(wrong.payment_status,'refund_pending');assert.equal(await scalar('select paid_at from plan_requests where id=6'),null);
 console.log('PASS SQL migration: request-first, role and host scoping, capacity, amount × seats, cutoff, unique link, payment verification and idempotency');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
