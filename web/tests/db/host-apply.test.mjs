// Short host application, end to end in the database: apply (no event, mobile required) -> the admin sees it
// with mobile and email -> admin approves -> the host profile is active (Host Dashboard unlocks).
// Runs against the real database inside ONE transaction that is always ROLLED BACK. Run: npm run test:host-apply
import fs from "node:fs"; import path from "node:path"; import pg from "pg";

import { guard, liveConfig } from "../seed/seed.mjs";
guard(liveConfig().url);
const root = path.resolve(import.meta.dirname, "../../..");
const pw = fs.readFileSync(`${root}/.secrets/staging-supabase.env`, "utf8").trim().replace(/^SUPABASE_DB_PASSWORD=/, "");
const u = new URL(fs.readFileSync(`${root}/supabase/.temp/pooler-url`, "utf8").trim());
const c = new pg.Client({ host: u.hostname, port: +u.port, user: decodeURIComponent(u.username), password: pw, database: "postgres", ssl: { rejectUnauthorized: false } });

let pass = 0, fail = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  ✓", name); } else { fail++; fails.push(name); console.log("  ✗", name, extra); } };
const q1 = async (sql, p) => (await c.query(sql, p)).rows[0];
async function as(who, sql, p = []) {
  await c.query("savepoint s");
  try {
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(who === "anon" ? { role: "anon" } : { sub: who, role: "authenticated" })]);
    await c.query(`set local role ${who === "anon" ? "anon" : "authenticated"}`);
    const r = await c.query(sql, p);
    await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); await c.query("release savepoint s");
    return { ok: true, rows: r.rows, row: r.rows[0] };
  } catch (e) { await c.query("rollback to savepoint s"); await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); return { ok: false, err: e.message, rows: [] }; }
}

await c.connect();
await c.query("begin");
try {
  for (const v of ["20261205020000_host_application_short", "20261205020001_host_application_no_event_fix"]) {
    const done = (await c.query("select 1 from supabase_migrations.schema_migrations where version = $1", [v.slice(0, 14)])).rows.length;
    if (!done) { await c.query(fs.readFileSync(`${root}/supabase/migrations/${v}.sql`, "utf8")); console.log(`  (migration ${v} applied inside this rolled-back transaction: dry run)`); }
  }
  const admin = await q1("select au.id auth from public.main_admin_emails m join auth.users au on lower(au.email) = lower(m.email) order by au.created_at limit 1");
  const tag = Date.now().toString(36);
  const mk = async (name) => {
    const a = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', $2::jsonb, now(), now()) returning id`,
      [`db-test-host-${name}-${tag}@example.invalid`, JSON.stringify({ full_name: name })]);
    let row = await q1("select id from public.users where auth_id = $1", [a.id]);
    if (!row) row = await q1("insert into public.users (auth_id, display_name) values ($1, $2) returning id", [a.id, name]);
    return { auth: a.id, uid: row.id };
  };
  const A = await mk("applicant"), O = await mk("other");

  let r = await as(A.auth, "insert into public.host_applications (city_slug, pitch) values ('ahmedabad', 'I run a book club')");
  ok("without a mobile number the application is refused", !r.ok && /mobile number/.test(r.err), r.err);
  // the profile row is made at sign-up; the form saves with a plain UPDATE of it (exactly like HostPage.tsx)
  ok("a profile row exists from sign-up", !!(await q1("select 1 x from public.user_private where user_id = $1", [A.uid]))); 
  r = await as(A.auth, "insert into public.user_private (user_id, phone) values ($1, '+919876543210') on conflict (user_id) do update set phone = excluded.phone", [A.uid]);
  ok("an insert-or-update (upsert) into the profile is refused, so the form must not use it", !r.ok && /permission denied/.test(r.err), r.err);
  r = await as(A.auth, "update public.user_private set phone = '+919876543210', email = 'me@example.com', instagram_url = 'https://instagram.com/bookclub' where user_id = $1 returning user_id", [A.uid]);
  r.ok = r.ok && r.rows.length === 1;
  ok("the applicant saves mobile, email and Instagram to their own profile", r.ok, r.err);
  r = await as(A.auth, "update public.user_private set phone = '98765' where user_id = $1", [A.uid]);
  ok("an invalid mobile number is refused by the database", !r.ok);
  r = await as(A.auth, "insert into public.host_applications (city_slug, pitch) values ('ahmedabad', 'I run a book club') returning id, status, plan_title");
  ok("the short application (no event) is saved as Pending (applied)", r.ok && r.row.status === "applied" && r.row.plan_title === null, r.err);
  const appId = r.row?.id;
  r = await as(A.auth, "insert into public.host_applications (city_slug) values ('ahmedabad')");
  ok("a second open application is refused", !r.ok, r.err);
  r = await as(A.auth, "insert into public.host_applications (city_slug, status) values ('jaipur', 'approved')");
  ok("an applicant cannot approve themselves on insert", !r.ok);
  r = await as(A.auth, "update public.host_applications set status = 'approved' where id = $1", [appId]);
  ok("an applicant cannot approve their own application", !r.ok);
  r = await as(O.auth, "select count(*)::int n from public.host_applications where id = $1", [appId]);
  ok("another member cannot see the application", r.ok && r.row.n === 0);
  r = await as(admin.auth, "select id, status, phone, email, instagram_url, pitch, plan_title from public.admin_host_applications() where id = $1", [appId]);
  ok("the admin panel receives it with mobile, email, Instagram and reason", r.ok && r.row?.phone === "+919876543210" && r.row.email === "me@example.com" && /bookclub/.test(r.row.instagram_url) && r.row.pitch === "I run a book club", JSON.stringify(r.row ?? r.err));
  r = await as(O.auth, "select * from public.admin_host_applications()");
  ok("a member cannot open the admin list", !r.ok);
  r = await as(admin.auth, "select public.admin_approve_host_application($1, 'Verified on call', null, null, true) v", [appId]);
  ok("the admin approves with no event (after the verification call)", r.ok, r.err);
  const hp = await q1("select status, deleted_at from public.host_profiles where user_id = $1", [A.uid]);
  const app = await q1("select status from public.host_applications where id = $1", [appId]);
  ok("approval makes an active host profile (Host Dashboard unlocks)", hp?.status === "active" && hp.deleted_at === null && app.status === "approved", JSON.stringify({ hp, app }));
  r = await as(A.auth, "insert into public.host_applications (city_slug) values ('ahmedabad')");
  ok("an approved host cannot apply again", !r.ok && /already a minglos host/i.test(r.err), r.err);
  // reject path, on a second applicant
  await c.query("insert into public.user_private (user_id, phone) values ($1, '+919812345678') on conflict (user_id) do update set phone = excluded.phone", [O.uid]);
  r = await as(O.auth, "insert into public.host_applications (city_slug) values ('jaipur') returning id");
  ok("a minimal application (city + mobile only) is accepted", r.ok, r.err);
  const app2 = r.row?.id;
  r = await as(admin.auth, "update public.host_applications set status = 'rejected', team_note = 'Not right now' where id = $1", [app2]);
  ok("the admin can reject an application", r.ok && (await q1("select status from public.host_applications where id = $1", [app2])).status === "rejected", r.err);
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nHost application suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
