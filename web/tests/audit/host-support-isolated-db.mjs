// Runs against a disposable in-memory PostgreSQL instance, never the production database.
// PGLITE_MODULE=/absolute/path/to/@electric-sql/pglite/dist/index.js node tests/audit/host-support-isolated-db.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db = new PGlite();
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema private;
    create table public.host_profiles(id bigint primary key,name text);
    insert into public.host_profiles values(1,'Host A'),(2,'Host B');
    create function private.my_host_id() returns bigint language sql stable as $$ select nullif(current_setting('test.host',true),'')::bigint $$;
    create function private.is_plan_host(p_ref text) returns boolean language sql stable as $$ select (p_ref='event-a' and private.my_host_id()=1) or (p_ref='event-b' and private.my_host_id()=2) $$;
    create function private.is_admin() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin',true),'')='yes' $$;
  `);
  await db.exec(await readFile(new URL("../../../supabase/migrations/20261209100000_host_support_requests.sql",import.meta.url),"utf8"));
  const switchUser=async(host="",admin="no",role="authenticated")=>{await db.exec("reset role");await db.query("select set_config('test.host',$1,false),set_config('test.admin',$2,false)",[host,admin]);await db.exec("set role "+role);};
  const denied=async(sql)=>assert.rejects(()=>db.query(sql),/permission denied|Active host required|Only your own events|Main admin required/);
  await switchUser("1");
  const created=(await db.query("select public.host_create_support('event-a','Event change','Change the venue') as id")).rows[0].id;
  assert.equal((await db.query("select * from public.host_support_list()")).rows.length,1);
  await denied("select public.host_create_support('event-b','Event change','Not my event')");
  await denied("select * from public.host_support_requests");
  await denied("select * from public.admin_host_support_list()");
  await denied(`select public.admin_update_host_support(${created},'resolved','No')`);
  await switchUser("2"); assert.deepEqual((await db.query("select * from public.host_support_list()")).rows,[]);
  await switchUser(); await denied("select public.host_create_support(null,'General support','Not a host')");
  await switchUser("","no","anon"); await denied("select * from public.host_support_list()");
  await switchUser("","yes"); assert.equal((await db.query("select * from public.admin_host_support_list()")).rows.length,1);
  await db.query(`select public.admin_update_host_support(${created},'in_review','Checking venue')`);
  await switchUser("1");
  const row=(await db.query("select * from public.host_support_list()")).rows[0];
  assert.equal(row.status,"in_review");assert.equal(row.team_note,"Checking venue");
  console.log("PASS isolated host support SQL: creation, ownership, anonymous/member denial, admin review, status tracking");
} finally { await db.close(); }
