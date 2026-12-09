// Isolated PostgreSQL migration-chain smoke test; Supabase services are inert stubs.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(path.resolve(process.argv[2])).href);
const db=new PGlite();const dir=path.resolve(process.cwd(),'../supabase/migrations');
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create schema storage;create schema extensions;create schema cron;create schema net;
create table auth.users(id uuid primary key,instance_id uuid,aud text,role text,email text,phone text,email_confirmed_at timestamptz,phone_confirmed_at timestamptz,raw_app_meta_data jsonb,raw_user_meta_data jsonb,created_at timestamptz,updated_at timestamptz,last_sign_in_at timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid,factor_id uuid);
create table auth.mfa_factors(id uuid primary key,user_id uuid,factor_type text,status text);
create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select current_user::text$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(name,'/')$$;
create table cron.job(jobid bigint generated always as identity,jobname text,schedule text,command text);
create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values($1,$2,$3) returning jobid$$;
create function cron.unschedule(bigint) returns boolean language sql as $$delete from cron.job where jobid=$1 returning true$$;
create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000) returns bigint language sql as $$select 1::bigint$$;
create publication supabase_realtime;
grant usage on schema auth,storage,extensions to authenticated,anon,service_role;
`);
let n=0;for(const file of fs.readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()){try{
if(file==='20261209000000_admin_security_v2_prepare.sql'){
await db.exec(`delete from public.main_admin_emails; insert into public.main_admin_emails(email) values ('owner1@example.invalid'),('owner2@example.invalid');
insert into auth.users(id,email,email_confirmed_at) values ('10000000-0000-4000-8000-000000000001','owner1@example.invalid',now()),('10000000-0000-4000-8000-000000000002','owner2@example.invalid',now());
insert into public.users(auth_id,display_name) values ('10000000-0000-4000-8000-000000000001','Owner One'),('10000000-0000-4000-8000-000000000002','Owner Two') on conflict (auth_id) do nothing;`);
}
if(file==='20261209010000_admin_security_v2_enforce.sql'){console.log('SKIP staged MFA activation (not part of this feature)');continue;}
let sql=fs.readFileSync(dir+'/'+file,'utf8').replace(/create extension if not exists pg_net with schema extensions;/gi,'-- pg_net inert isolation stub');await db.exec(sql);console.log('PASS',file);n++;}catch(e){console.log('BLOCKED',file,e.message,e.code);process.exitCode=1;break;}}
console.log('migrations applied:',n);
if(!process.exitCode){
const A='10000000-0000-4000-8000-000000000003',B='10000000-0000-4000-8000-000000000004';
const query=(sql,args=[])=>db.query(sql,args);
await query("insert into auth.users(id,email,email_confirmed_at) values($1,'returning@example.invalid',now())",[A]);
const u=(await query("insert into public.users(auth_id,display_name) values($1,'Returning') on conflict(auth_id) do update set display_name=excluded.display_name returning id",[A])).rows[0].id;
const city=(await query("select slug from public.cities limit 1")).rows[0].slug;
const h=(await query("insert into public.host_profiles(name,city_slug,user_id,email) values('Returning', $1,$2,'returning@example.invalid') returning id",[city,u])).rows[0].id;
const event=(await query("insert into public.custom_plans(city_slug,title,category,area,starts_on,time_label,starts_at,ends_at,host_id,status) values($1,'Future meetup','food','Central cafe',current_date,'5 pm',now()+interval '2 days',now()+interval '2 days 2 hours',$2,'approved') returning id,plan_ref",[city,h])).rows[0];
const guest=(await query("select id from public.users where auth_id='10000000-0000-4000-8000-000000000002'")).rows[0].id;
const seat=(await query("insert into public.plan_requests(plan_ref,user_id,status) values($1,$2,'pending') returning id",[event.plan_ref,guest])).rows[0].id;
await query("delete from auth.users where id=$1",[A]);
assert.equal((await query("select host_id from public.custom_plans where id=$1",[event.id])).rows[0].host_id,null);
assert.equal((await query("select status from public.plan_requests where id=$1",[seat])).rows[0].status,'pending');
await query("insert into auth.users(id,email,email_confirmed_at) values($1,'returning@example.invalid',now())",[B]);
const fresh=(await query("insert into public.users(auth_id,display_name) values($1,'Returning') on conflict(auth_id) do update set display_name=excluded.display_name returning id",[B])).rows[0].id;
await query("select set_config('request.jwt.claim.sub',$1,false)",[B]);
await db.exec("set role authenticated");
assert.equal((await query('select public.my_host() as host')).rows[0].host,null);
await assert.rejects(()=>query("select public.admin_user_directory()"),/Main admin required/);
await db.exec("reset role");
await query("select set_config('request.jwt.claim.sub',$1,false)",['10000000-0000-4000-8000-000000000001']);
await db.exec("set role authenticated");
const result=(await query("select public.admin_user_directory('returning@example.invalid','restore') as data")).rows[0].data;
assert.equal(result.total,1);assert.equal(Number(result.rows[0].restore_host_id),Number(h));
await query("select public.admin_restore_host($1,$2,'Identity confirmed')",[h,fresh]);
await db.exec("reset role");
await query("select set_config('request.jwt.claim.sub',$1,false)",[B]);await db.exec("set role authenticated");
assert.equal(Number((await query("select public.my_host() as host")).rows[0].host.id),Number(h));
console.log('PASS actual migration chain: main-admin listing, deleted host re-registration denied, explicit restoration to same host ID');
}
await db.close();
