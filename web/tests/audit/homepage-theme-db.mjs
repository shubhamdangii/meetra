import assert from "node:assert/strict";
import fs from "node:fs";
const {PGlite}=await import(process.env.PGLITE_MODULE);
const db=new PGlite();
const sql=fs.readFileSync(new URL("../../../supabase/migrations/20261219090000_homepage_theme.sql",import.meta.url),"utf8");
await db.exec("create role anon; create role authenticated; create schema private; create function private.is_admin() returns boolean language sql as $$select current_setting('test.admin',true)='yes'$$;");
await db.exec(sql);
const read=async()=> (await db.query("select mode,month,revision from homepage_theme")).rows[0];
const set=(mode,month,revision)=>db.query("select admin_set_homepage_theme($1,$2,$3)",[mode,month,revision]);
await db.exec("set role anon");
assert.deepEqual(await read(),{mode:"default",month:null,revision:0});
for(const role of ["anon","authenticated"]){
 await db.exec("set role "+role);
 await assert.rejects(db.exec("update homepage_theme set mode='automatic'"),{code:"42501"});
 await assert.rejects(set("automatic",null,0),{code:"42501"});
}
await db.exec("set test.admin='yes'");
for(const m of [null,0,13]) await assert.rejects(set("manual",m,0),{code:"23514"});
for(let m=1;m<=12;m++){
 await set("manual",m,m-1);
 assert.deepEqual(await read(),{mode:"manual",month:m,revision:m});
}
await assert.rejects(set("default",null,0),/changed elsewhere/);
await set("automatic",null,12);
await db.exec("reset role");
await db.exec(sql);
assert.equal((await read()).mode,"automatic");
await set("default",null,13);
assert.deepEqual(await read(),{mode:"default",month:null,revision:14});
await db.close();
console.log("PASS theme migration, roles, all months, conflict, restore and rerun");
