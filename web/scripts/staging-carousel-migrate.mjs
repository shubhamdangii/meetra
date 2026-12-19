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
 const migration=fs.readFileSync(new URL("../../supabase/migrations/20261219160000_city_carousel.sql",import.meta.url),"utf8");
 await client.query(migration.replace(/commit;\s*$/i,""));
 await client.query("set local role anon");
 await query("select photo_order from public.homepage_theme");
 await query("select * from public.city_carousel_photos('bhilwara',false)");
 console.log("Public album coverage", (await client.query("select city_slug,sum(photos) as photos from public.photo_diaries(null) group by city_slug")).rows);
 await client.query("reset role; savepoint gate; set local role authenticated");
 await assert.rejects(client.query("select public.admin_set_city_carousel('bhilwara','{}',-1)"),{code:"42501"});
 await client.query("rollback to gate; commit");
} finally {await client.end()}
