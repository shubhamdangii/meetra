// Disposable PostgreSQL WASM tests. No production connection or real writes.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
(async()=>{
const {PGlite}=require(process.env.PGLITE_MODULE);const db=new PGlite();
try{
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema private;
create table public.users(id uuid primary key,auth_id uuid,display_name text,is_banned boolean default false);
create table public.user_private(user_id uuid primary key,phone text,whatsapp_ok boolean);
create table public.host_profiles(id bigint primary key,status text,deleted_at timestamptz);
create table public.custom_plans(id bigint primary key,plan_ref text unique,deleted_at timestamptz,status text,starts_at timestamptz,ends_at timestamptz,booking_closes_at timestamptz,price int,price_type text,host_id bigint,is_active boolean default true);
create table public.event_locations(plan_id bigint,maps_url text,address text,landmark text,meeting_point text);
create table public.plan_requests(id bigint primary key,plan_ref text,user_id uuid,status text,paid_at timestamptz,paid_amount int,party_size int);
create table public.payments(id bigint generated always as identity, user_id uuid,plan_ref text,request_id bigint,party_size int,icebreaker text,amount int,status text default 'created',rzp_order_id text);
create function private.current_user_id() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function private.is_admin() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin',true),'')='yes' $$;
create function private.is_team() returns boolean language sql stable as $$ select private.is_admin() $$;
create function private.can_manage_plan(text) returns boolean language sql stable as $$ select private.is_admin() $$;
create function private.is_plan_host(text) returns boolean language sql stable as $$ select false $$;
grant usage on schema public,private to authenticated,anon;
`);
const base=path.resolve(__dirname,'../../../supabase/migrations');
const migrate=async n=>db.exec(fs.readFileSync(path.join(base,n+'.sql'),'utf8'));
await migrate('20261128030000_merch_drop');
await migrate('20261210010000_functional_audit');
await migrate('20261210030000_cancelled_event_seat_approval');
const id='10000000-0000-4000-8000-000000000001';
await db.exec(`
insert into public.users values ('${id}','${id}','Test member',false);
insert into public.user_private values ('${id}','+919000000001',true);
insert into public.host_profiles values (1,'active',null);
insert into public.custom_plans values
(1,'x1',null,'approved',now()+interval '2 days',now()+interval '2 days 2 hours',now()+interval '47 hours',199,'reservation',null,true),
(2,'x2',null,'approved',now()-interval '1 hour',now()+interval '1 hour',now()-interval '2 hours',0,'free',1,true);
insert into public.event_locations values (1,'https://maps.example/test','Private venue','Public area','Private entrance'),(2,'https://maps.example/test','Private venue','Public area','Private entrance');
insert into public.plan_requests values (1,'x1','${id}','pending',null,null,1),(2,'x2','${id}','approved',null,null,1);
select set_config('test.uid','${id}',false);
`);
const query=async(sql,params=[]) => (await db.query(sql,params)).rows;
await assert.rejects(db.exec("update public.plan_requests set status='approved' where id=1"),/Assign an active host/);
await db.exec("update public.custom_plans set host_id=1 where id=1; update public.plan_requests set status='approved' where id=1");
await assert.rejects(db.exec("update public.custom_plans set price=0 where id=1"),/Price cannot change/);
await db.exec("update public.plan_requests set paid_at=now(),paid_amount=19900 where id=1");
assert.equal((await query("select paid_amount from public.plan_requests where id=1"))[0].paid_amount,19900);
console.log("PASS hostless approval denied; active host can approve; active price protected and existing payment retained");
assert.equal((await query("select public.my_event_location('x1') as loc"))[0].loc.allowed,false);
assert.equal((await query("select public.my_event_location('x2') as loc"))[0].loc.meeting_point,"Private entrance");
assert.equal((await query("select * from public.event_meeting_info('x2')"))[0].meeting_point,null);
await db.exec("select set_config('test.admin','yes',false)");
assert.equal((await query("select public.my_event_location('x1') as loc"))[0].loc.allowed,true);
await db.exec("select set_config('test.admin','no',false)");
console.log("PASS location timing, admin access and private meeting point");
await db.exec("update public.plan_requests set status='pending' where id=1; update public.custom_plans set status='cancelled' where id=1");
await assert.rejects(db.exec("update public.plan_requests set status='approved' where id=1"),/Only published meetups can confirm seats/);
assert.equal((await query("select status from public.plan_requests where id=1"))[0].status,"pending");
await db.exec("update public.custom_plans set status='approved', deleted_at=now() where id=1");
await assert.rejects(db.exec("update public.plan_requests set status='approved' where id=1"),/Only published meetups can confirm seats/);
await db.exec("update public.custom_plans set deleted_at=null where id=1; update public.plan_requests set status='approved' where id=1");
await db.exec("update public.plan_requests set status='attended' where id=1; update public.custom_plans set status='cancelled' where id=1; update public.plan_requests set status='approved' where id=1");
assert.equal((await query("select status from public.plan_requests where id=1"))[0].status,"approved");
console.log("PASS cancelled and deleted meetups reject new confirmations; check-in undo still works");
await assert.rejects(query("select public.join_merch_drop('invalid','Ink','S',true)"),/valid product/);
await assert.rejects(query("select public.join_merch_drop('sunrise-trek-cap','Ink','S',true)"),/valid product/);
await query("select public.join_merch_drop('sunrise-trek-cap','Ink','One size',false)");
await assert.rejects(query("select * from public.admin_merch_queue(50,0)"),/Main admin only/);
await db.exec("select set_config('test.admin','yes',false)");
let rows=await query("select * from public.admin_merch_queue(50,0)"); assert.equal(rows[0].phone,null);
await query("select public.join_merch_drop('sunrise-trek-cap','Ink','One size',true)");
rows=await query("select * from public.admin_merch_queue(50,0)"); assert.equal(rows[0].phone,'+919000000001');
await query("select public.admin_merch_set_status($1,'confirmed')",[rows[0].id]);
await assert.rejects(query("select public.leave_merch_drop('sunrise-trek-cap')"),/being fulfilled/);
console.log("PASS merchandising variant, consent, admin scope, fulfilment status and protected confirmed drops");
}finally{await db.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
