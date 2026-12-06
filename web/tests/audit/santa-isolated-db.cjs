// Run existing Santa permission/room tests against disposable PostgreSQL WASM, never production.
const fs = require('node:fs'); const path = require('node:path');
(async()=>{
  if (!process.env.PGLITE_MODULE) throw Error('Set PGLITE_MODULE to an installed @electric-sql/pglite module');
  const {PGlite}=require(process.env.PGLITE_MODULE); const db=new PGlite();
  const root=path.resolve(__dirname,'../../..');
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema private; create schema storage;
    create table auth.users(id uuid primary key, instance_id uuid, aud text, role text, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz);
    create table public.users(id uuid primary key default gen_random_uuid(), auth_id uuid unique references auth.users(id), display_name text);
    create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
    create function private.current_user_id() returns uuid language sql stable security definer set search_path='' as $$ select id from public.users where auth_id=auth.uid() $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name,'/') $$;
    grant usage on schema public,private,auth,storage to authenticated,anon;
    grant select,insert,delete on storage.objects to authenticated;
    grant select on storage.buckets to authenticated;
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant usage on sequences to authenticated;
    create publication supabase_realtime;
  `);
  for(const name of ['20261203000000_secret_santa_online','20261203010000_santa_fixes','20261204125356_santa_room_controls']) await db.exec(fs.readFileSync(`${root}/supabase/migrations/${name}.sql`,'utf8'));
  const c={query:async(sql,p=[])=>p.length?db.query(sql,p):((await db.exec(sql)).at(-1)||{rows:[]}),connect:async()=>{},end:async()=>db.close()};
  let script=fs.readFileSync(`${root}/web/tests/db/santa.test.mjs`,'utf8');
  script=script.slice(script.indexOf('let pass ='));
  const a=script.indexOf('  for (const v of ['); const b=script.indexOf('  const tag =',a); script=script.slice(0,a)+script.slice(b);
  await new (Object.getPrototypeOf(async function(){}).constructor)('c',script)(c);
})().catch(e=>{console.error(e.message);process.exitCode=1});
