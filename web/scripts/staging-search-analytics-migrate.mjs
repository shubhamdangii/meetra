// This one-off migration is deliberately pinned to the isolated staging project.
// It cannot connect to live and does not write guest, booking or payment tables.
import pg from "pg";
import fs from "node:fs";
import assert from "node:assert/strict";
const ref = "xzpujadspyhrtassekkd";
if (process.env.STAGING_SUPABASE_URL !== "https://"+ref+".supabase.co" || !process.env.STAGING_DB_PASSWORD) throw new Error("Exact staging configuration required");
const client = new pg.Client({host:"aws-1-ap-northeast-1.pooler.supabase.com",port:5432,user:"postgres."+ref,database:"postgres",password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:20000});
const base = new URL("../../supabase/migrations/20261213100000_site_usage_analytics.sql",import.meta.url);
const update = new URL("../../supabase/migrations/20261213110000_search_experience_analytics.sql",import.meta.url);
try {
 await client.connect();
 const exists = (await client.query("select to_regclass('private.site_usage_daily') is not null as present")).rows[0].present;
 if (!exists) await client.query("begin;"+fs.readFileSync(base,"utf8")+"commit;");
 await client.query(fs.readFileSync(update,"utf8"));
 // Smoke test within a rolled-back transaction. No synthetic metrics remain.
 await client.query("begin");
 try {
  await client.query("set local role anon; select public.record_site_metric('event','booking_request',null); select public.record_site_metric('explore','referral_ai',null); select public.record_site_metric('explore','cls_milli',150); reset role");
  const result = await client.query("select metric,sample_count,slow_count from private.site_usage_daily where day=(now() at time zone 'Asia/Kolkata')::date and ((route='event' and metric='booking_request') or (route='explore' and metric in ('referral_ai','cls_milli')))");
  assert.equal(result.rows.length,3);
  assert.ok(result.rows.every(row=>Number(row.sample_count)>0));
  assert.ok(result.rows.find(row=>row.metric==="cls_milli").slow_count>0);
 } finally { await client.query("rollback"); }
 console.log("Isolated staging analytics migration and aggregate smoke test passed.");
 // Apply the private album migration only to the exact isolated staging DB.
 const photoMigration=new URL("../../supabase/migrations/20261214120000_private_event_photo_albums.sql",import.meta.url);
 const photoExists=(await client.query("select to_regclass('private.event_photo_albums') is not null as present")).rows[0].present;
 if(!photoExists) await client.query(fs.readFileSync(photoMigration,"utf8"));
 const permissions=(await client.query(`select
  has_function_privilege('anon','public.get_event_photo_album(text)','execute') as anon_get,
  has_function_privilege('anon','public.publish_event_photo_album(text,text,integer)','execute') as anon_publish,
  has_function_privilege('authenticated','public.get_event_photo_album(text)','execute') as member_get,
  has_table_privilege('authenticated','private.event_photo_albums','select') as member_table,
  private.event_photo_whatsapp_enabled() as photo_whatsapp`)).rows[0];
 assert.equal(permissions.anon_get,false);assert.equal(permissions.anon_publish,false);
 assert.equal(permissions.member_get,true);assert.equal(permissions.member_table,false);
 assert.equal(permissions.photo_whatsapp,false);
 console.log("Staging private event photo migration and access/disabled WhatsApp smoke passed.");
 // Additive Familiar Faces preferences; never enable anyone or write booking rows.
 const ffMigration=new URL("../../supabase/migrations/20261216120000_familiar_faces.sql",import.meta.url);
 await client.query(fs.readFileSync(ffMigration,"utf8"));
 const ff=(await client.query(`select
   has_function_privilege('anon','public.my_familiar_faces()','execute') as anon_view,
   has_function_privilege('anon','public.set_my_familiar_faces(boolean)','execute') as anon_set,
   has_function_privilege('authenticated','public.my_familiar_faces()','execute') as member_view,
   has_table_privilege('authenticated','private.familiar_face_preferences','select') as member_table`)).rows[0];
 assert.deepEqual(ff,{anon_view:false,anon_set:false,member_view:true,member_table:false});
 console.log("Isolated staging Familiar Faces migration and privilege smoke passed.");
} finally { await client.end(); }
