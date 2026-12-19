// This one-off migration is deliberately pinned to the isolated staging project.
// It cannot connect to live and does not write guest, booking or payment tables.
import pg from "pg";
import fs from "node:fs";
import assert from "node:assert/strict";
const ref = "xzpujadspyhrtassekkd";
if (process.env.STAGING_SUPABASE_URL !== "https://"+ref+".supabase.co" || !process.env.STAGING_DB_PASSWORD) throw new Error("Exact staging configuration required");
const client = new pg.Client({host:"aws-1-ap-northeast-1.pooler.supabase.com",port:5432,user:"postgres."+ref,database:"postgres",password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:20000});
try {
 await client.connect();
 const query=async sql=>(await client.query(sql)).rows[0];
 assert.ok((await query("select to_regprocedure('private.is_admin()') as gate")).gate);
 await client.query(fs.readFileSync(new URL("../../supabase/migrations/20261219090000_homepage_theme.sql",import.meta.url),"utf8"));
 assert.ok((await query("select 1 as ok from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='homepage_theme'"))?.ok);
 await client.query("begin; set local role anon");
 const row=await query("select mode, month, revision from public.homepage_theme");
 assert.ok(row);
 console.log("Staging public theme",row);
 await client.query("set local role authenticated");
 await assert.rejects(client.query("select public.admin_set_homepage_theme('default',null,-1)"),{code:"42501"});
 await client.query("rollback");
} finally { await client.end(); }
