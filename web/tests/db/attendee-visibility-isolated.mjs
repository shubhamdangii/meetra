// Run against an isolated PGlite installation. Never connects to an external DB.
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=await import(pathToFileURL(path.resolve(process.argv[2])).href);
const db=new PGlite();
const root=path.resolve(import.meta.dirname,'../../..');
const read=name=>fs.readFileSync(root+'/supabase/migrations/'+name,'utf8');
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
await db.exec(`
create schema private; create schema auth; create role anon; create role authenticated;
grant usage on schema private,auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table public.users(id uuid primary key,auth_id uuid,display_name text,avatar_url text,bio text,occupation text,three_words text[],is_banned boolean default false,email text,phone text,role text);
create table public.custom_plans(plan_ref text primary key,title text,status text,is_active boolean,deleted_at timestamptz,ends_at timestamptz,price integer,price_type text);
create table public.plan_requests(id bigint generated always as identity primary key,plan_ref text,user_id uuid,status text,party_size smallint,paid_at timestamptz,refund_status text);
create table private.member_tribes(user_id uuid primary key,tribes text[]);
`+read('20261121000000_meetra_schema.sql').match(/create or replace function private\.current_user_id\(\)[\s\S]*?\$\$;/)[0]+read('20261210050000_event_authenticity.sql').match(/create function private\.event_test_title[\s\S]*?\$\$;/)[0]+read('20261210060000_host_optional_discovery.sql').match(/create function private\.event_listable[\s\S]*?\$\$;/)[0]);
await db.exec(read('20261211020000_event_attendee_visibility.sql'));
await db.exec(read('20261211030000_event_attendee_photo_cards.sql'));
for(let n=1;n<=14;n++) await db.query('insert into users values($1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id(n),'Guest'+n+' Surname','https://example.invalid/photo.png','Bio','Designer',['kind','fun','creative'],n===10,'private@example.invalid','9999999999',n===12?'admin':n===13?'host':'member']);
await db.exec(`insert into custom_plans values
('paid','Board games','approved',true,null,now()+interval '1 day',100,'reservation'),
('free','Chai meetup','approved',true,null,now()+interval '1 day',0,'free'),
('old','Dinner','approved',true,null,now()-interval '1 day',0,'free'),
('cancelled','Dinner','cancelled',false,null,now()+interval '1 day',0,'free');
insert into private.member_tribes values ('${id(2)}',array['creative']);`);
for(const [n,ref,status,paid,refund,size] of [[1,'paid','approved',true,null,1],[2,'paid','attended',true,null,2],[3,'paid','approved',false,null,1],[4,'paid','pending',false,null,1],[5,'paid','waitlisted',false,null,1],[6,'paid','declined',false,null,1],[7,'paid','cancelled',true,null,1],[8,'paid','approved',true,'refunded',1],[9,'free','approved',false,null,1],[10,'paid','approved',true,null,1],[11,'paid','approved',true,'pending',1],[14,'paid','approved',true,'failed',1],[9,'old','attended',false,null,1],[9,'cancelled','approved',false,null,1]])await db.query('insert into plan_requests(plan_ref,user_id,status,paid_at,refund_status,party_size) values($1,$2,$3,case when $4::boolean then now() else null end,$5,$6)',[ref,id(n),status,paid,refund,size]);
const login=async n=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[n?id(n):'']);await db.exec('set role '+(n?'authenticated':'anon'));};
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
const directory=ref=>scalar('select public.event_attendee_profiles($1)',[ref]);
const pref=()=>scalar('select public.my_attendee_visibility()');
const toggle=v=>scalar('select public.set_my_attendee_visibility($1)',[v]);
let checks=0;const check=async(name,fn)=>{await fn();checks++;console.log('PASS '+name)};
await login(0);
await check('anonymous count only; no identity or settings access',async()=>{assert.deepEqual(await scalar("select public.plan_attendees('paid')"),{count:3,photos:[]});await assert.rejects(directory('paid'),/permission denied/);await assert.rejects(pref(),/permission denied/);await assert.rejects(toggle(true),/permission denied/)});
await login(1);
await check('default opt-out; confirmed paid viewer unlocked',async()=>{assert.equal(await pref(),false);assert.deepEqual(await directory('paid'),{eligible:true,guests:[]});await assert.rejects(db.exec('select * from private.attendee_visibility'),/permission denied/)});
await login(2);await check('explicit consent saved',async()=>{assert.equal(await toggle(true),true);assert.equal(await pref(),true)});
await login(1);await check('only sharing guest limited profile, no identifiers/contact, no preference crossover',async()=>{assert.equal(await pref(),false);const result=await directory('paid');assert.equal(result.guests.length,1);assert.deepEqual(result.guests[0],{first_name:'Guest2',avatar_url:'https://example.invalid/photo.png',bio:'Bio',occupation:'Designer',three_words:['kind','fun','creative'],interests:['creative'],attended_count:1,coming_solo:false})});
for(const [n,label] of [[3,'unpaid'],[4,'pending'],[5,'waitlisted'],[6,'declined'],[7,'cancelled'],[8,'refunded'],[9,'other event'],[10,'banned'],[11,'refund pending'],[12,'admin without booking'],[13,'host without booking'],[14,'refund failed']]){
 await login(n);await check(label+' denied',async()=>assert.deepEqual(await directory('paid'),{eligible:false,guests:[]}));
}
await login(9);await check('free confirmed allowed, expired and cancelled denied',async()=>{assert.equal((await directory('free')).eligible,true);assert.equal((await directory('old')).eligible,false);assert.equal((await directory('cancelled')).eligible,false)});
await login(2);await toggle(false);await login(1);await check('withdraw consent immediately',async()=>assert.equal((await directory('paid')).guests.length,0));
await login(2);await toggle(true);await db.exec("reset role; update plan_requests set status='cancelled' where user_id='"+id(2)+"' and plan_ref='paid'");await login(1);await check('cancel removes card and count',async()=>{assert.equal((await directory('paid')).guests.length,0);assert.equal((await scalar("select public.plan_attendees('paid')")).count,1)});
await login(2);await check('cancelled viewer loses access',async()=>assert.equal((await directory('paid')).eligible,false));
// Restore the synthetic confirmed guest and test the new projection independently.
await db.exec("reset role; update plan_requests set status='attended' where user_id='"+id(2)+"' and plan_ref='paid'");
const cards=ref=>scalar('select public.event_attendee_cards($1)',[ref]);
const photoOnly={avatar_url:'https://example.invalid/photo.png',details_visible:false};
await login(2);await toggle(false);await login(1);
await check('OFF: only avatar and visibility flag returned; no self card',async()=>assert.deepEqual(await cards('paid'),{eligible:true,guests:[photoOnly]}));
await login(2);await toggle(true);await login(1);
await check('ON: photo and approved limited fields, no contact details',async()=>assert.deepEqual((await cards('paid')).guests,[{...photoOnly,details_visible:true,first_name:'Guest2',bio:'Bio',occupation:'Designer',three_words:['kind','fun','creative'],interests:['creative'],attended_count:1,coming_solo:false}]));
await login(0);await check('anonymous cannot get photo cards',async()=>assert.rejects(cards('paid'),/permission denied/));
for(const [n,label] of [[3,'unpaid'],[4,'pending'],[5,'waitlisted'],[6,'declined'],[7,'cancelled'],[8,'refunded'],[9,'other event'],[10,'banned'],[11,'refund pending'],[12,'nonattending admin'],[13,'nonattending host'],[14,'refund failed']]){
 await login(n);await check('photo cards '+label+' denied',async()=>assert.deepEqual(await cards('paid'),{eligible:false,guests:[]}));
}
await login(2);await toggle(false);await login(1);await check('ON to OFF strips all details immediately',async()=>assert.deepEqual((await cards('paid')).guests,[photoOnly]));
await db.exec("reset role; update users set avatar_url=null where id='"+id(2)+"'");await login(1);await check('no photo yields generic fallback without identity',async()=>assert.deepEqual((await cards('paid')).guests,[{avatar_url:null,details_visible:false}]));
await db.exec("reset role; update plan_requests set status='cancelled' where user_id='"+id(2)+"' and plan_ref='paid'");await login(1);await check('cancellation removes photo card',async()=>assert.deepEqual((await cards('paid')).guests,[]));
// Final rollback migration restores photos only for all eligible guests.
await db.exec("reset role");
await db.exec(read('20261211040000_restore_attendee_avatars.sql'));
for(let n=20;n<51;n++){
 await db.query('insert into users values($1,$1,$2,$3,$4,$5,$6,false,$7,$8,$9)',[id(n),'Guest '+n,n===20?null:'https://example.invalid/photo'+n+'.png','Private bio','Private job',['private'],'private@example.invalid','9999999999','member']);
 await db.query("insert into plan_requests(plan_ref,user_id,status,party_size,paid_at) values('paid',$1,'approved',1,now())",[id(n)]);
}
await login(0);
await check('public all 32 guest avatars, beyond old 24 limit, placeholder for no photo',async()=>{
 const result=await scalar("select public.plan_attendees('paid')");
 assert.deepEqual(Object.keys(result).sort(),['count','photos']);
 assert.equal(result.count,32);assert.equal(result.photos.length,32);assert.equal(result.photos.filter(p=>p===null).length,1);
 assert.ok(result.photos.every(p=>p===null||p.startsWith('https://')));
 assert.equal((await scalar("select public.plan_attendees('cancelled')")).count,0);
});
await login(1);
await check('retired detail and privacy RPCs inaccessible even by confirmed guests',async()=>{
 await assert.rejects(directory('paid'),/permission denied/);await assert.rejects(cards('paid'),/permission denied/);
 await assert.rejects(pref(),/permission denied/);await assert.rejects(toggle(true),/permission denied/);
});
await db.exec('reset role');await check('retirement preserves preferences table',async()=>assert.ok(Number(await scalar('select count(*) from private.attendee_visibility'))>0));
console.log(checks+' scenarios passed');await db.close();
