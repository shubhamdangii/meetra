// Disposable database; does not connect to production.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db = new PGlite();
try {
  await db.exec(`create role anon; create role authenticated; create schema private; create schema auth;
  create function private.current_user_id() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  create function auth.uid() returns uuid language sql stable as $$ select private.current_user_id() $$;
  create table public.host_profiles(id bigint primary key,user_id uuid,name text,city_slug text,bio text, photo_url text,status text,phone text,email text,instagram text,gallery text[],deleted_at timestamptz);
  create table public.host_reviews(host_id bigint,rating int,hidden_at timestamptz,comment text,user_id uuid,event_id bigint,created_at timestamptz,plan_ref text);
  create table public.users(id uuid,display_name text);
  create table public.custom_plans(id bigint,plan_ref text,title text,starts_at timestamptz,emoji text,status text,host_id bigint,deleted_at timestamptz);
  insert into public.host_profiles(id,user_id,name,status,photo_url,gallery) values
    (1,'00000000-0000-0000-0000-000000000001','Host A','active','old.jpg',array['gallery.jpg']),
    (2,'00000000-0000-0000-0000-000000000002','Host B','active',null,array[]::text[]),
    (3,'00000000-0000-0000-0000-000000000003','Inactive','inactive',null,array[]::text[]);
  `);
  await db.exec(await readFile(new URL("../../../supabase/migrations/20261210170000_host_cover_presets.sql",import.meta.url),"utf8"));
  const identity=async(n,role="authenticated")=>{await db.exec("reset role");await db.query("select set_config('test.uid',$1,false)",[n ? `00000000-0000-0000-0000-00000000000${n}` : ""]);await db.exec("set role "+role);};
  const get=async(sql,args=[])=>(await db.query(sql,args)).rows[0].j;
  const edit=(extra={})=>get("select public.host_update_my_profile($1::jsonb) j",[JSON.stringify({name:"Host Alpha",photo_url:"old.jpg",...extra})]);
  await identity(1);
  for(let i=1;i<=10;i++) assert.equal((await edit({cover_preset:i})).cover_preset,i);
  assert.equal((await edit()).cover_preset,10);
  assert.equal((await get("select public.my_host() j")).photo_url,"old.jpg");
  assert.deepEqual((await get("select public.my_host() j")).gallery,["gallery.jpg"]);
  for(const invalid of [0,11,-1,2.5,"5",{},true]) await assert.rejects(()=>edit({cover_preset:invalid}),/Choose an available cover photo/);
  await identity(null,"anon");
  assert.equal((await get("select public.public_host(1) j")).cover_preset,10);
  assert.equal((await get("select public.public_host(2) j")).cover_preset,null);
  assert.equal(await get("select public.public_host(3) j"),null);
  await assert.rejects(()=>edit({cover_preset:1}),/permission denied/);
  await identity(3); await assert.rejects(()=>edit({cover_preset:1}),/Only active hosts/);
  await identity(1); assert.equal((await edit({cover_preset:null})).cover_preset,null);
  console.log("PASS: all 10 covers, persistence, legacy updates, public read, reset, validation and authorization");
} finally { await db.close(); }
