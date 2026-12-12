// Local synthetic database; no actual messages, credentials or production data.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.PGLITE_MODULE||"@electric-sql/pglite");
const db=new PGlite();
const read=path=>readFile(new URL("../../../"+path,import.meta.url),"utf8");
const q=(s,p=[])=>db.query(s,p);
const row=async(s,p=[]) => (await q(s,p)).rows[0];
const a="11111111-1111-4111-8111-111111111111",b="33333333-3333-4333-8333-333333333333";
const phone="919000000001",other="919000000002";
const as=async(id,fn)=>{await q("select set_config('test.member',$1,false)",[id]);await db.exec("set role authenticated");try{return await fn();}finally{await db.exec("reset role");await q("select set_config('test.member','',false)");}};
const claim=async()=> (await q("select * from claim_booking_whatsapp()")).rows;
const finish=(j,o,id=null)=>q("select finish_booking_whatsapp($1,$2,$3,$4)",[j.id,j.token,o,id]);
const status=id=>as(id,async()=> (await row("select my_booking_whatsapp() as value")).value);
const start=id=>as(id,async()=> (await row("select start_booking_whatsapp() as value")).value);
const accept=(code,p)=>row("select accept_booking_whatsapp($1,$2,now()) as accepted",[code,p]);
const add=async (id,ref)=> (await row("insert into plan_requests(user_id,plan_ref,party_size) values($1,$2,1) returning id",[id,ref])).id;
const update=(id,state,paid=false)=>q("update plan_requests set status=$2,paid_at=case when $3 then now() else paid_at end,paid_amount=case when $3 then 9900 else paid_amount end where id=$1",[id,state,paid]);
try {
 await db.exec(await read("supabase/tests/payment_fixture.sql"));
 await db.exec(`
 create schema cron;
 create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
 create function private.current_user_id() returns uuid language sql stable security definer set search_path='' as $$select id from public.users where id=nullif(current_setting('test.member',true),'')::uuid and not is_banned$$;
 drop function private.plan_price(text);
 create function private.plan_price(ref text) returns table(price int,price_type text) language sql as $$select p.price,p.price_type from public.custom_plans p where p.plan_ref=ref$$;
 create function private.plan_title(ref text) returns text language sql as $$select p.title from public.custom_plans p where p.plan_ref=ref$$;
 insert into users values('${b}','44444444-4444-4444-8444-444444444444',false);
 insert into custom_plans(plan_ref,title,price,price_type,starts_at) values
 ('free','Free plan',0,'free',now()+interval '1 day'),('paid','Paid plan',99,'reservation',now()+interval '2 day'),
 ('trial','Another plan',99,'reservation',now()+interval '3 day'),('four','Another event',0,'free',now()+interval '3 day');
 `);
 await db.exec(await read("supabase/migrations/20261212000000_booking_whatsapp.sql"));
 assert.equal((await status(a)).available,false);
 await assert.rejects(start(a),/not available/);
 const old=await add(b,"free"); // no historical backfill
 await db.exec("insert into private.app_settings values('booking_whatsapp_enabled','true'),('booking_whatsapp_display_number','919000008888')");
 assert.equal((await status(a)).available,true);
 assert.equal((await q("select * from private.booking_whatsapp_outbox")).rows.length,0);
 const c=await start(a);
 assert.equal(c.code,(await start(a)).code);
 assert.equal((await status(a)).pending,true);
 await assert.rejects(as(b,()=>q("select accept_booking_whatsapp($1,$2,now())",[c.code,phone])),{code:"42501"});
 await assert.rejects(as(b,()=>q("select * from claim_booking_whatsapp()")),{code:"42501"});
 await assert.rejects(as(b,()=>q("select * from private.booking_whatsapp_subscriptions")),{code:"42501"});
 assert.equal((await accept(c.code,phone)).accepted,true);
 assert.equal((await accept(c.code,phone)).accepted,false); // consumed
 assert.deepEqual(await status(a),{available:true,connected:true,pending:false,last4:"0001"});
 assert.equal((await status(b)).connected,false);
 const bc=await start(b);
 assert.equal((await accept(bc.code,phone)).accepted,false); // no phone stealing
 await db.exec("update private.booking_whatsapp_challenges set expires_at=now()-interval '1 second'");
 assert.equal((await accept(bc.code,other)).accepted,false);
 const bnew=await start(b);
 assert.equal((await accept(bnew.code,other)).accepted,true);
 assert.equal((await claim()).length,0); // still no backfill
 const free=await add(a,"free"); let jobs=await claim();
 assert.equal(jobs.length,1);assert.equal(jobs[0].kind,"requested");assert.equal(jobs[0].phone,phone);
 assert.equal((await claim()).length,0);
 await finish(jobs[0],"accepted","wamid.req");
 await q("select record_booking_whatsapp_receipt('wamid.req','read')");
 await q("select record_booking_whatsapp_receipt('wamid.req','delivered')");
 assert.equal((await row("select state from private.booking_whatsapp_outbox where provider_message_id='wamid.req'")).state,"read");
 await update(free,"approved");jobs=await claim();
 assert.equal(jobs[0].kind,"confirmed_free");
 await q("select record_booking_whatsapp_receipt('wamid.early','delivered')");
 await finish(jobs[0],"accepted","wamid.early");
 assert.equal((await row("select state from private.booking_whatsapp_outbox where provider_message_id='wamid.early'")).state,"delivered");
 const paid=await add(a,"paid");await update(paid,"approved");jobs=await claim();
 assert.equal(jobs.length,1);assert.equal(jobs[0].kind,"payment_pending");
 await finish(jobs[0],"accepted","wamid.await");
 await update(paid,"approved",true);jobs=await claim();assert.equal(jobs.length,1);
 assert.equal(jobs[0].kind,"payment_confirmed");assert.equal(jobs[0].amount,9900);
 const confirmed=jobs[0];
 await update(paid,"approved",true); // duplicate payment update must not enqueue
 await finish(confirmed,"accepted","wamid.paid");
 assert.equal((await claim()).length,0);
 const payment=await row("insert into payments(user_id,plan_ref,request_id,amount,status) values($1,'paid',$2,9900,'paid') returning id",[a,paid]);
 const refund=await row("insert into refunds(payment_id,amount,status) values($1,5500,'processing') returning id",[payment.id]);
 assert.equal((await claim()).length,0);
 await q("update refunds set status='processed' where id=$1",[refund.id]);jobs=await claim();
 assert.equal(jobs[0].kind,"refund_processed");assert.equal(jobs[0].amount,5500);
 await finish(jobs[0],"accepted","wamid.refund");
 await q("update refunds set status='processed' where id=$1",[refund.id]);assert.equal((await claim()).length,0);
 await update(paid,"cancelled");jobs=await claim();assert.equal(jobs[0].kind,"cancelled");
 await finish(jobs[0],"accepted","wamid.cancel");
 const trial=await add(a,"trial");await update(trial,"waitlisted");jobs=await claim();
 assert.equal(jobs[0].kind,"waitlisted");
 await update(trial,"declined");
 assert.equal((await row("select booking_whatsapp_can_send($1,$2) as allowed",[jobs[0].id,jobs[0].token])).allowed,false);
 await finish(jobs[0],"skipped");jobs=await claim();assert.equal(jobs[0].kind,"declined");
 await finish(jobs[0],"rate_limited");assert.equal((await claim()).length,0);
 await q("update private.booking_whatsapp_outbox set next_attempt_at=now() where id=$1",[jobs[0].id]);jobs=await claim();assert.equal(jobs.length,1);
 await finish(jobs[0],"ambiguous");assert.equal((await claim()).length,0);
 assert.equal((await row("select state from private.booking_whatsapp_outbox where id=$1",[jobs[0].id])).state,"uncertain");
 const four=await add(a,"four");jobs=await claim();assert.equal(jobs.length,1);
 await as(a,()=>q("select stop_booking_whatsapp()"));
 assert.equal((await row("select booking_whatsapp_can_send($1,$2) as allowed",[jobs[0].id,jobs[0].token])).allowed,false);
 await finish(jobs[0],"skipped");
 await update(four,"approved");assert.equal((await claim()).length,0);
 assert.equal((await status(a)).connected,false);
 const newCode=await start(a);assert.equal((await accept(newCode.code,phone)).accepted,true);
 await q("select stop_booking_whatsapp_from_phone($1,now()-interval '1 minute')",[phone]);
 assert.equal((await status(a)).connected,true);
 await q("select stop_booking_whatsapp_from_phone($1,now())",[phone]);
 assert.equal((await status(a)).connected,false);
 assert.equal((await status(b)).connected,true);
 await update(old,"approved");jobs=await claim();assert.equal(jobs.length,1);assert.equal(jobs[0].phone,other);
 await finish(jobs[0],"accepted","wamid.b");
 await db.exec("update private.app_settings set value='false' where key='booking_whatsapp_enabled'");
 await update(old,"cancelled");
 assert.equal((await claim()).length,0);
 console.log("PASS: consent, role isolation, expiry, no backfill, free/paid approvals, payment/refund dedupe, status receipts, stale states, retry, opt-out, sender STOP, disabled gate");
} finally {await db.close();}
