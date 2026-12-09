// Synthetic fixture only; no production credentials or database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require(process.env.PGLITE_MODULE);
(async () => {
 const db = new PGlite();
 try {
 await db.exec(`
 create role anon; create role authenticated; create schema private;
 create function private.is_admin() returns boolean language sql stable as $$select current_setting('test.role',true)='admin'$$;
 create function private.is_team() returns boolean language sql stable as $$select current_setting('test.role',true) in ('admin','city')$$;
 create function private.can_manage_plan(t text) returns boolean language sql stable as $$select private.is_admin() or (current_setting('test.role',true)='city' and t='east')$$;
 create function private.plan_city(t text) returns text language sql stable as $$select 'east'::text$$;
 create function private.current_user_id() returns uuid language sql stable as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
 create function private.user_name(u uuid) returns text language sql stable as $$select 'Fixture Admin'::text$$;
 create table users(id uuid,display_name text,avatar_url text,occupation text,profile_score int);
 create table user_private(user_id uuid,full_name text,phone text,instagram_url text,linkedin_url text,phone_verified_at timestamptz,email_verified_at timestamptz);
 create table custom_plans(plan_ref text,city_slug text,title text,starts_on date);
 create table plan_requests(id bigint,plan_ref text,user_id uuid,status text,party_size int,icebreaker text,created_at timestamptz,decided_at timestamptz,paid_amount int,paid_at timestamptz,refund_status text,auto_closed_at timestamptz);
 create table admin_requests(id bigint,req_no text,entity text,action text,target_id bigint,target_label text,old_value jsonb,new_value jsonb,status text,maker_id uuid,maker_note text,checker_id uuid,checker_remark text,resubmits int,created_at timestamptz,decided_at timestamptz);
 insert into users values(private.current_user_id(),'Guest',null,'Developer',80);
 insert into custom_plans values('east','east','East Meetup','2027-01-01'),('west','west','West Meetup','2027-01-01');
 insert into plan_requests select i,case when i<=7000 then 'east' else 'west' end,private.current_user_id(),case when i=7000 then 'declined' when i%2=0 then 'waitlisted' else 'pending' end,2,null,'2026-01-01'::timestamptz+ i*interval '1 second',null,null,null,null,case when i=7000 then now() end from generate_series(1,10000)i;
 insert into admin_requests select i,'REQ-'||i,'event','create',i,'Event '||i,null,'{}',case when i>9990 then 'pending' else 'approved' end,private.current_user_id(),null,null,null,0,'2026-01-01'::timestamptz+i*interval '1 second',null from generate_series(1,10000)i;
 select set_config('test.role','admin',false);
 `);
 await db.exec(fs.readFileSync(path.join(__dirname,'../../../supabase/migrations/20261209160000_admin_history_pagination.sql'),'utf8'));
 const seat=async({page=1,query='',status='',city=null,expired=1}={})=>(await db.query('select public.admin_seat_requests_page(null,null,$1,null,null,$2,null,$3,null,$4,$5) v',[city,status,query,page,expired])).rows[0].v;
 const approvals=async(status='all',q='',page=1,focus=null)=>(await db.query('select public.admin_approvals_page($1,\'\',$2,$3,$4) v',[status,q,page,focus])).rows[0].v;
 let x=await seat();assert.equal(x.total,9999);assert.equal(x.expired_total,1);assert.equal(x.items.length,10);assert.equal(x.requested_seats,20000);assert.equal(x.expired_items[0].request_id,7000);
 x=await seat({page:1000});assert.equal(x.items.length,9);assert.equal(x.items.at(-1).request_id,10000);
 assert.equal((await seat({query:'10000'})).items[0].request_id,10000);
 assert.equal((await seat({status:'waitlisted',page:2})).items[0].line_no,11);
 assert.equal((await seat({city:'west'})).total,3000);
 console.log('PASS 10,000 seats: exact totals, last page, global search, expired split, FIFO and city filter');
 x=await approvals('all','',1000,'REQ-1');assert.equal(x.total,10000);assert.equal(x.items.at(-1).req_no,'REQ-1');assert.equal(x.focus.req_no,'REQ-1');
 x=await approvals('approved','REQ-1',1,'REQ-2');assert.ok(x.total>1000);assert.equal(x.focus.req_no,'REQ-2');assert.equal(x.counts.pending,10);
 x=await approvals('pending','',1,'REQ-1');assert.equal(x.items.length,10);assert.equal(x.focus.status,'approved');
 console.log('PASS 10,000 approvals: global search, last page, exact independent notification lookup and counts');
 await db.exec("select set_config('test.role','city',false); set role authenticated");
 assert.equal((await seat()).total,6999);assert.equal((await seat({city:'west'})).total,0);await assert.rejects(()=>approvals(),/Main admins only/);
 await db.exec("reset role;select set_config('test.role','member',false);set role authenticated");
 await assert.rejects(()=>seat(),/Team only/);await assert.rejects(()=>approvals(),/Main admins only/);
 await db.exec('reset role;set role anon');await assert.rejects(()=>seat(),/permission denied/);await assert.rejects(()=>approvals(),/permission denied/);
 console.log('PASS city scope, non-team and anonymous access denied');
 } finally {await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
