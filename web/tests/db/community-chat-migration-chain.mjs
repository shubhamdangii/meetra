// Isolated PostgreSQL migration-chain smoke test; Supabase services are inert stubs.
import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const {PGlite}=await import(pathToFileURL(path.resolve(process.argv[2])).href);
const db=new PGlite();const dir=path.resolve(import.meta.dirname,'../../../supabase/migrations');
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create schema storage;create schema extensions;create schema cron;create schema net;
create table auth.users(id uuid primary key,instance_id uuid,aud text,role text,email text,phone text,email_confirmed_at timestamptz,phone_confirmed_at timestamptz,raw_app_meta_data jsonb,raw_user_meta_data jsonb,created_at timestamptz,updated_at timestamptz);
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
let n=0;for(const file of fs.readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()){try{let sql=fs.readFileSync(dir+'/'+file,'utf8').replace(/create extension if not exists pg_net with schema extensions;/gi,'-- pg_net inert isolation stub');await db.exec(sql);console.log('PASS',file);n++;}catch(e){console.log('BLOCKED',file,e.message,e.code);process.exitCode=1;break;}}
console.log('migrations applied:',n);await db.close();
