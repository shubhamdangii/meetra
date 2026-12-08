// In-memory PostgreSQL only. No connection string or external database is used.
// Install @electric-sql/pglite@0.6.2 in an isolated temp folder, then pass its dist/index.js path.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const { PGlite } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const root=path.resolve(import.meta.dirname,"../../..");
const migration=fs.readFileSync(root+'/supabase/migrations/20261208090000_community_chat.sql','utf8');
const door=fs.readFileSync(root+'/supabase/migrations/20261206010000_door_pass_integrity.sql','utf8').match(/create function private\.door_eligible[\s\S]*?\$\$;/)[0];
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
await db.exec(`
create schema private; create schema auth;
create role anon; create role authenticated;
grant usage on schema private,auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table public.users(id uuid primary key, auth_id uuid, display_name text, avatar_url text, is_banned boolean default false, role text default 'member');
create table public.custom_plans(plan_ref text primary key, title text, status text default 'approved', deleted_at timestamptz, ends_at timestamptz, price int, price_type text,host_id bigint);
create table public.plan_requests(plan_ref text,user_id uuid,status text,paid_at timestamptz,refund_status text);
create table public.host_profiles(id bigint,user_id uuid,status text,deleted_at timestamptz);
create function private.current_user_id() returns uuid language sql stable security definer set search_path='' as $$ select id from public.users where auth_id=auth.uid() and not is_banned $$;
create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.users where auth_id=auth.uid() and not is_banned and role='admin') $$;
create publication supabase_realtime;
`+door);
await db.exec('begin;'+migration+'commit;');
console.log('PASS exact migration executes in isolated PostgreSQL (fixture schema)');
for(let n=1;n<=12;n++) await db.query('insert into users(id,auth_id,display_name,is_banned,role) values($1,$1,$2,$3,$4)',[id(n),'Fixture '+n,n===10,n===12?'admin':'member']);
await db.exec(`insert into custom_plans values ('paid','Paid','approved',null,now()+interval '1 day',100,'reservation',1),('free','Free','approved',null,now()+interval '1 day',0,'free',null),('old','Old','approved',null,now()-interval '8 days',0,'free',null),('boundary','Boundary','approved',null,now()-interval '7 days',0,'free',null),('cancelled','Cancelled','cancelled',null,now(),0,'free',null);
insert into host_profiles values (1,'${id(11)}','active',null)`);
for(const [n,ref,status,paid,refund] of [[1,'paid','approved',true,null],[2,'paid','approved',false,null],[3,'paid','pending',true,null],[4,'paid','waitlisted',true,null],[5,'paid','declined',true,null],[6,'paid','cancelled',true,null],[7,'paid','approved',true,'refunded'],[8,'paid','attended',true,null],[9,'free','approved',false,null],[10,'paid','approved',true,null],[1,'old','approved',false,null],[1,'boundary','approved',false,null],[1,'cancelled','approved',false,null]]) await db.query('insert into plan_requests values($1,$2,$3,case when $4::boolean then now() else null end,$5)',[ref,id(n),status,paid,refund]);
const login=async n=>{await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[n?id(n):'']); await db.exec('set role '+(n?'authenticated':'anon'));};
const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
let count=0; const check=async(name,fn)=>{await fn(); count++; console.log('PASS '+name)};
const room=ref=>scalar('select public.community_room($1)',[ref]);
const send=(ref,body)=>scalar('select public.community_send($1,$2)',[ref,body]);
await login(1); let msg;
await check('approved paid sends text and emoji',async()=>{assert.ok(await room('paid'));msg=await send('paid','Hello 👋');assert.ok(msg)});
await check('direct insert denied',async()=>assert.rejects(db.exec("insert into community_messages(plan_ref,sender_name,body) values('paid','fake','fake')"),/permission denied/));
for(const [n,label] of [[2,'unpaid'],[3,'pending'],[4,'waitlisted'],[5,'declined'],[6,'cancelled'],[7,'refunded'],[9,'other event'],[10,'banned'],[12,'admin without membership']]) {
 await login(n); await check(label+' cannot read or send',async()=>{assert.equal(await room('paid'),null);assert.equal(Number(await scalar("select count(*) from community_messages where plan_ref='paid'")),0);await assert.rejects(send('paid','blocked'),/Chat/);});
}
await login(0);await check('anonymous denied',async()=>{await assert.rejects(room('paid'),/permission denied/);await assert.rejects(db.exec('select * from community_messages'),/permission denied/)});
await login(9);await check('free approved allowed',async()=>{assert.ok(await room('free'));await send('free','free chat')});
await login(8);await check('attended sees history and unread',async()=>{assert.equal(Number(await scalar("select count(*) from community_messages where plan_ref='paid'")),1);assert.equal((await scalar('select community_rooms()'))[0].unread,1);await db.query('select community_mark_read($1,$2)',['paid',msg]);assert.equal((await scalar('select community_rooms()'))[0].unread,0)});
await check('member report and admin RPC denied',async()=>{await db.query('select community_report($1,$2)',[msg,'Fixture reason']);await assert.rejects(scalar('select community_admin_reports()'),/Main admins only/)});
await login(11);await check('assigned host allowed',async()=>{assert.ok(await room('paid'));await send('paid','host message')});
await db.exec("reset role; update host_profiles set status='inactive'");await login(11);await check('inactive host denied',async()=>assert.equal(await room('paid'),null));
await login(12);await check('admin can hide reported message',async()=>{const reports=await scalar('select community_admin_reports()');assert.equal(reports.length,1);await db.query('select community_resolve_report($1,true)',[reports[0].id]);assert.equal((await scalar('select community_admin_reports()')).length,0)});
await login(1);await check('moderation removes message from RLS history',async()=>assert.equal(Number(await scalar('select count(*) from community_messages where id=$1',[msg])),0));
await db.exec("reset role; insert into community_messages(plan_ref,sender_id,sender_name,body) values ('old','"+id(1)+"','Fixture 1','historical message'); update community_messages set created_at=now()-interval '8 days' where plan_ref='old'");
await login(1);
await check('read-only event retains full historical message',async()=>assert.equal(await scalar("select body from community_messages where plan_ref='old'"),'historical message'));
await check('old event and exact expiry read-only',async()=>{for(const ref of ['old','boundary']){assert.equal((await room(ref)).can_send,false);await assert.rejects(send(ref,'late'),/read-only/)}});
await check('cancelled event denied',async()=>assert.equal(await room('cancelled'),null));
await check('empty and oversized text denied',async()=>{await assert.rejects(send('paid','   '),/characters/);await assert.rejects(send('paid','x'.repeat(2001)),/characters/)});
await check('rate limit',async()=>{for(let i=0;i<4;i++)await send('paid','message '+i);await assert.rejects(send('paid','too fast'),/slow down/)});
console.log(count+' integration scenarios passed');await db.close();
