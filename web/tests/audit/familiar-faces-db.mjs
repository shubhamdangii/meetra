import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db = new PGlite();
const read = name => readFile(new URL("../../../supabase/migrations/" + name, import.meta.url), "utf8");
const id = n => "00000000-0000-0000-0000-" + String(n).padStart(12,"0");
let checks=0;
const rows=async (q,args=[]) => (await db.query(q,args)).rows;
const scalar=async(q,args=[]) => Object.values((await rows(q,args))[0])[0];
const login=async n=>{await db.exec("reset role;set role authenticated");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id(n)]);};
const admin=()=>db.exec("reset role");
const result=()=>scalar("select public.my_familiar_faces()");
const toggle=v=>scalar("select public.set_my_familiar_faces($1)",[v]);
const assertMatch=async(name,fn)=>{await fn();checks++;console.log("PASS | "+name);};
try {
 await db.exec(`
  create schema private; create schema auth; create role anon; create role authenticated;
  grant usage on schema auth to authenticated;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table public.users(id uuid primary key,auth_id uuid,display_name text,avatar_url text,is_banned boolean default false,email text,phone text);
  create table public.cities(slug text primary key,is_live boolean);
  create table public.custom_plans(plan_ref text primary key,title text,city_slug text,status text,is_active boolean,deleted_at timestamptz,starts_at timestamptz,ends_at timestamptz,price integer,price_type text);
  create table public.plan_requests(id bigint generated always as identity primary key,plan_ref text,user_id uuid,status text,party_size smallint default 1,paid_at timestamptz,refund_status text,unique(plan_ref,user_id));
  create table private.community_blocks(user_id uuid,blocked_id uuid,primary key(user_id,blocked_id));
 `);
 const schema=await read("20261121000000_meetra_schema.sql");
 const authenticity=await read("20261210050000_event_authenticity.sql");
 const discover=await read("20261210060000_host_optional_discovery.sql");
 const attendee=await read("20261211020000_event_attendee_visibility.sql");
 await db.exec(schema.match(/create or replace function private\.current_user_id\(\)[\s\S]*?\$\$;/)[0]+
 authenticity.match(/create function private\.event_test_title[\s\S]*?\$\$;/)[0]+
 discover.match(/create function private\.event_listable[\s\S]*?\$\$;/)[0]+
 attendee.match(/create function private\.attendee_confirmed[\s\S]*?\$\$;/)[0]);
 const migration=await read("20261216120000_familiar_faces.sql");
 await db.exec(migration);await db.exec(migration);
 for(let n=1;n<=11;n++)await db.query("insert into public.users values($1,$1,$2,$3,$4,'private@example.invalid','private-phone')",[id(n),"Member"+n+" Private","https://example.invalid/avatar"+n,n===8]);
 await db.exec(`insert into public.cities values('active',true),('inactive',false);
 insert into public.custom_plans values
 ('past','Chai Meetup','active','approved',false,null,now()-interval '2 days',now()-interval '1 day',0,'free'),
 ('future','Board Games','active','approved',true,null,now()+interval '1 day',now()+interval '2 days',100,'paid'),
 ('free','Chai Club','active','approved',true,null,now()+interval '2 days',now()+interval '3 days',0,'free'),
 ('inactive','Dinner','inactive','approved',true,null,now()+interval '1 day',now()+interval '2 days',0,'free'),
 ('cancelled','Walk','active','cancelled',true,null,now()+interval '1 day',now()+interval '2 days',0,'free'),
 ('hidden','Dinner','active','approved',false,null,now()+interval '1 day',now()+interval '2 days',0,'free'),
 ('test','QA Test Only','active','approved',true,null,now()+interval '1 day',now()+interval '2 days',0,'free'),
 ('deleted','Art','active','approved',true,now(),now()+interval '1 day',now()+interval '2 days',0,'free'),
 ('ongoing','Art','active','approved',true,null,now()-interval '1 hour',now()+interval '2 hours',0,'free');`);
 async function booking(ref,n,status,paid=false,refund=null){await db.query("insert into public.plan_requests(plan_ref,user_id,status,paid_at,refund_status) values($1,$2,$3,case when $4::boolean then now() else null end,$5)",[ref,id(n),status,paid,refund]);}
 for(const n of [1,2,3,4,5,7,8,9,10])await booking("past",n,"attended");
 await booking("past",6,"approved");
 for(const n of [1,2,3,4,5,6,8,9,10,11])await booking("future",n,"approved",true,n===9?"refunded":null);
 await booking("future",7,"approved",false);
 for(const ref of ["free","inactive","cancelled","hidden","test","deleted","ongoing"])await booking(ref,2,"approved");
 await admin();await db.query("insert into private.community_blocks values($1,$2),($3,$1)",[id(1),id(4),id(5)]);
 // No opt-ins are seeded by default. All except viewer and member 3 can choose consent.
 for(const n of [2,4,5,6,7,9,10,11]){await login(n);assert.equal(await toggle(true),true);}
 await admin();await db.query("update public.users set auth_id=null where id=$1",[id(10)]);
 await login(1);
 await assertMatch("private by default, no relationship or event data",async()=>{assert.equal(await scalar("select public.my_familiar_faces_enabled()"),false);assert.deepEqual(await result(),{enabled:false,has_attended:true,events:[]});});
 await assertMatch("private table not readable and only own opt-in is allowed",async()=>{await assert.rejects(rows("select * from private.familiar_face_preferences"),/permission denied/);assert.equal(await toggle(true),true);});
 await assertMatch("only reciprocal attended member with confirmed paid or free booking appears",async()=>{const r=await result();assert.equal(r.enabled,true);assert.deepEqual(r.events.map(e=>e.plan_ref),["future","free"]);for(const e of r.events){assert.equal(e.count,1);assert.deepEqual(e.faces,[{first_name:"Member2",avatar_url:"https://example.invalid/avatar2"}]);assert.deepEqual(Object.keys(e).sort(),["city_slug","count","faces","plan_ref","starts_at","title"]);}});
 await assertMatch("past approval without check-in, opt-out, two-way block, unpaid, refunded, banned, unlinked and unrelated excluded",async()=>{assert.equal((await result()).events[0].count,1);});
 await login(2);await toggle(false);await login(1);
 await assertMatch("other member opting out removes all results immediately",async()=>assert.deepEqual((await result()).events,[]));
 await login(2);await toggle(true);await login(1);await toggle(false);
 await assertMatch("viewer opting out removes results immediately",async()=>assert.deepEqual(await result(),{enabled:false,has_attended:true,events:[]}));
 await login(11);
 await assertMatch("no shared past attendance yields no results",async()=>assert.deepEqual(await result(),{enabled:true,has_attended:false,events:[]}));
 await login(8);
 await assertMatch("banned account cannot disclose or enable",async()=>{assert.deepEqual(await result(),{enabled:false,has_attended:false,events:[]});await assert.rejects(toggle(true));});
 await admin();await db.exec("set role anon");
 await assertMatch("anonymous RPCs denied",async()=>{await assert.rejects(result(),/permission denied/);await assert.rejects(toggle(true),/permission denied/);await assert.rejects(scalar("select public.my_familiar_faces_enabled()"),/permission denied/);});
 console.log("Familiar Faces isolated SQL: "+checks+" checks passed");
} finally {await db.close();}
