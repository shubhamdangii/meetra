// Apply and test only the WhatsApp staging migration, using the existing isolated
// staging DB workflow. Never touches the production project or real accounts.
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import pg from "pg";
const ref = "xzpujadspyhrtassekkd";
assert.equal(process.env.STAGING_SUPABASE_URL, "https://" + ref + ".supabase.co");
assert.ok(process.env.STAGING_DB_PASSWORD);
const db = new pg.Client({
  host: "aws-1-ap-northeast-1.pooler.supabase.com", port: 5432, user: "postgres." + ref,
  database: "postgres", password: process.env.STAGING_DB_PASSWORD, ssl: { rejectUnauthorized: true },
});
const q = async (sql, params = []) => (await db.query(sql, params)).rows;
const pass = (s) => console.log("PASS | " + s);
const name = "20261212010000_secure_wa_login.sql";
try {
  await db.connect();
  assert.ok((await q("select to_regclass('staging_provisioning.applied') as t"))[0].t);
  await q("begin");
  try {
    if (!(await q("select name from staging_provisioning.applied where name=$1", [name])).length) {
      await q(fs.readFileSync(new URL("../../supabase/migrations/" + name, import.meta.url), "utf8"));
      await q("insert into staging_provisioning.applied(name) values($1)", [name]);
    }
    for (const role of ["anon", "authenticated"]) {
      for (const table of ["wa_login_challenges", "wa_login_bindings"]) {
        const result = (await q("select has_table_privilege($1,$2,'SELECT') or has_table_privilege($1,$2,'INSERT') or has_table_privilege($1,$2,'UPDATE') or has_table_privilege($1,$2,'DELETE') as allowed", [role,"public."+table]))[0];
        assert.equal(result.allowed,false);
      }
      for (const fn of ["wa_start_challenge(text,text,text,uuid)","wa_account_lookup(text)","wa_member_eligible(uuid)"])
        assert.equal((await q("select has_function_privilege($1,$2,'execute') as allowed",[role,"public."+fn]))[0].allowed,false);
    }
    pass("Anon/authenticated cannot read/write challenge or binding tables or execute server RPCs");
    await q("savepoint qa");
    const phone = "919" + String(crypto.randomInt(10 ** 9)).padStart(9,"0");
    const hash = () => crypto.randomBytes(32).toString("hex");
    const h = hash(), secret = hash();
    const start = async () => (await q("select public.wa_start_challenge($1,$2,$3,null) as r",[phone,hash(),hash()]))[0].r;
    const r = (await q("select public.wa_start_challenge($1,$2,$3,null) as r",[phone,h,secret]))[0].r;
    assert.ok(r.id);
    const verify = (s) => q("update public.wa_login_challenges set status='verified',verified_at=now() where expected_phone=$1 and message_hash=$2 and status='pending' and expires_at>now() returning id",[s,h]);
    assert.equal((await verify("918888888888")).length,0);
    assert.equal((await verify(phone)).length,1);
    assert.equal((await verify(phone)).length,0);
    const claim = (s) => q("update public.wa_login_challenges set status='used' where id=$1 and secret_hash=$2 and status='verified' and expires_at>now() returning id",[r.id,s]);
    assert.equal((await claim(hash())).length,0);
    assert.equal((await claim(secret)).length,1);
    assert.equal((await claim(secret)).length,0);
    pass("Wrong sender, wrong secret and reused messages/claims rejected");
    assert.ok(await start()); assert.ok(await start()); assert.ok(await start());
    assert.equal(await start(),null);
    pass("Atomic per-phone rate limit blocks fifth attempt");
    await q("update public.wa_login_challenges set status='verified',expires_at=now()-interval '1 second' where id=$1",[r.id]);
    assert.equal((await claim(secret)).length,0);
    pass("Expired verified challenges cannot be redeemed");
    await q("rollback to savepoint qa");
    await q("commit");
    await q("notify pgrst, 'reload schema'");
    pass("Staging migration committed; synthetic challenge fixtures rolled back");
  } catch (error) { await q("rollback"); throw error; }
} finally { await db.end(); }
