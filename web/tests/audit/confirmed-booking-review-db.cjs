// Isolated database regression. No production data.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {PGlite}=require(process.env.PGLITE_MODULE);
const dir=path.join(__dirname,'../../../supabase/migrations');
(async()=>{
 const db=new PGlite();const A='10000000-0000-4000-8000-000000000001',C='10000000-0000-4000-8000-000000000002';
 await db.exec(`create role anon;create role authenticated;create schema private;
 grant usage on schema private,public to anon,authenticated;
 create function private.current_user_id() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table public.custom_plans(id bigint primary key,plan_ref text unique,host_id bigint,created_by uuid,status text,deleted_at timestamptz,starts_at timestamptz,ends_at timestamptz,price_type text,price int);
 create table public.host_profiles(id bigint primary key,user_id uuid);
 create table public.plan_requests(plan_ref text,user_id uuid,status text,checked_in_at timestamptz,paid_at timestamptz,refund_status text,unique(plan_ref,user_id));
 create table public.host_reviews(id bigint generated always as identity,plan_ref text,event_id bigint,host_id bigint,user_id uuid,rating smallint,comment text,tags text[],created_at timestamptz default now(),hidden_at timestamptz,unique(plan_ref,user_id));
 insert into public.custom_plans values(1,'completed',null,'${C}','approved',null,now()-interval '1 day',now()-interval '22 hours','free',0);
 insert into public.plan_requests values('completed','${A}','approved',null,null,null);
 select set_config('test.uid','${A}',false);
 `);
 await db.exec(fs.readFileSync(path.join(dir,'20261207052545_review_eligibility_integrity.sql'),'utf8'));
 if(!process.env.BASELINE)await db.exec(fs.readFileSync(path.join(dir,'20261208170000_confirmed_booking_reviews.sql'),'utf8'));
 await db.exec(fs.readFileSync(path.join(dir,'20261217213000_review_assigned_host.sql'),'utf8'));
 const send=(rating=5,text='Great')=>db.query('select public.submit_review($1,$2,$3,$4)',['completed',rating,text,['fun']]);
 const sql=s=>db.exec(s);
 await send();assert.equal((await db.query('select count(*)::int n from public.host_reviews')).rows[0].n,1);console.log('PASS confirmed free booking without check-in');
 await sql("update public.custom_plans set price_type='reservation',price=499");
 await assert.rejects(()=>send(),/confirmed.*paid/i);
 await sql("update public.plan_requests set paid_at=now()-interval '2 days'");await send(4,'Updated');assert.equal((await db.query('select rating from public.host_reviews')).rows[0].rating,4);const summary=(await db.query("select public.plan_review_summary('completed') as value")).rows[0].value;assert.equal(summary.rating_count,1);assert.equal(summary.avg_rating,4);console.log('PASS paid booking and idempotent edit; unpaid denied');
 for(const status of ['pending','waitlisted','declined','cancelled']){await sql("update public.plan_requests set status='"+status+"'");await assert.rejects(()=>send(),/confirmed.*paid/i);}
 await sql("update public.plan_requests set status='attended'"); await send();
 for(const status of ['pending','failed','refunded']){await sql("update public.plan_requests set refund_status='"+status+"'");await assert.rejects(()=>send(),/confirmed.*paid/i);}
 await sql("update public.plan_requests set refund_status=null"); console.log('PASS attended eligible; pending/waitlisted/declined/cancelled/refund blocked');
 await sql("update public.custom_plans set ends_at=now()+interval '1 hour'");await assert.rejects(()=>send(),/event ends/i);
 await sql("update public.custom_plans set ends_at=now()-interval '31 days'");await assert.rejects(()=>send(),/30 days/i);
 await sql("update public.custom_plans set ends_at=now()-interval '1 hour'");await assert.rejects(()=>send(6),/1 to 5/);console.log('PASS finished-event gate, deadline and rating validation');
 await sql("update public.custom_plans set created_by='"+A+"'");await assert.rejects(()=>send(),/cannot review/);await sql("update public.custom_plans set created_by='"+C+"',host_id=1;insert into public.host_profiles values(1,'"+A+"')");await assert.rejects(()=>send(),/cannot review/);
 await sql("insert into public.host_profiles values(2,'"+C+"');update public.custom_plans set created_by='"+A+"',host_id=2;delete from public.host_reviews;update public.plan_requests set status='approved'");
 await send();await send(4);assert.equal((await db.query("select rating from public.host_reviews where host_id=2")).rows[0].rating,4);
 await sql("update public.custom_plans set host_id=1");await assert.rejects(()=>send(),/cannot review/);
 console.log('PASS booked creator can review a different host; self-rating still denied');
 await sql("update public.custom_plans set host_id=null,status='declined'");await assert.rejects(()=>send(),/unavailable/);await sql("update public.custom_plans set status='approved',deleted_at=now()");await assert.rejects(()=>send(),/unavailable/);console.log('PASS own hosted/created and unavailable event denied');
 await sql("update public.custom_plans set deleted_at=null;select set_config('test.uid','',false)");await assert.rejects(()=>send(),/Log in/);
 await sql("set role anon");await assert.rejects(()=>send(),/permission denied/);await sql("reset role;select set_config('test.uid','10000000-0000-4000-8000-000000000003',false)");await assert.rejects(()=>send(),/confirmed.*paid/i); console.log('PASS unauthenticated and unbooked callers denied');
 await db.close();
})().catch(e=>{console.error(e);process.exit(1)});
