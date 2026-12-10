// Host application status -> applicant notification (bell history + phone push trigger) and live updates.
// Shortlisted, call scheduled (and call details updated), trial, approved, rejected each send ONE message with
// the agreed text and a link to /host/; no duplicates; only the team can change a status. Runs against the real
// database inside ONE transaction that is always ROLLED BACK. Run: npm run test:host-app-notify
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
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who, role: "authenticated" })]);
    await c.query("set local role authenticated");
    const r = await c.query(sql, p);
    await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); await c.query("release savepoint s");
    return { ok: true, rows: r.rows, row: r.rows[0] };
  } catch (e) { await c.query("rollback to savepoint s"); await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); return { ok: false, err: e.message, rows: [] }; }
}

const TEXT = {
  shortlisted: "Great news! 🎉 Your Minglos Host application has been shortlisted. Our team will contact you soon.",
  call_scheduled: "Your Minglos Host verification call has been scheduled. Check your application for details.",
  trial: "You're one step closer! Your Minglos Host application has moved to the Trial Plan stage.",
  approved: "Congratulations! 🎉 Your Minglos Host application has been approved. Welcome to the Minglos community!",
  rejected: "Your Minglos Host application status has been updated. Please check your application for details.",
};

await c.connect();
await c.query("begin");
try {
  for (const v of ["20261205030000_host_application_notify_applicant", "20261205040000_host_application_notify_fixes"]) {
    if (!(await c.query("select 1 from supabase_migrations.schema_migrations where version = $1", [v.slice(0, 14)])).rows.length) {
      await c.query(fs.readFileSync(`${root}/supabase/migrations/${v}.sql`, "utf8")); console.log(`  (migration ${v} applied inside this rolled-back transaction: dry run)`);
    }
  }
  const admin = await q1("select au.id auth from public.main_admin_emails m join auth.users au on lower(au.email) = lower(m.email) order by au.created_at limit 1");
  const tag = Date.now().toString(36);
  const mk = async (name, phone) => {
    const a = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', $2::jsonb, now(), now()) returning id`,
      [`db-test-hanotify-${name}-${tag}@example.invalid`, JSON.stringify({ full_name: name })]);
    let row = await q1("select id from public.users where auth_id = $1", [a.id]);
    if (!row) row = await q1("insert into public.users (auth_id, display_name) values ($1, $2) returning id", [a.id, name]);
    await c.query("insert into public.user_private (user_id, phone) values ($1, $2) on conflict (user_id) do update set phone = excluded.phone", [row.id, phone]);
    return { auth: a.id, uid: row.id };
  };
  const A = await mk("applicant", "+919811111111"), B = await mk("second", "+919822222222"), O = await mk("other", "+919833333333");
  const notes = async (uid, kind) => (await c.query("select kind, title, body, link, read_at from public.admin_notifications where user_id = $1 and ($2::text is null or kind = $2) order by id", [uid, kind ?? null])).rows;
  const setStatus = (id, s) => as(admin.auth, "update public.host_applications set status = $2 where id = $1", [id, s]);

  ok("host_applications streams live (Realtime publication)", !!(await q1("select 1 x from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'host_applications'")));
  let r = await as(A.auth, "insert into public.host_applications (city_slug, pitch) values ('ahmedabad', 'I run a book club') returning id");
  const app = r.row?.id;
  ok("applicant submits an application", r.ok, r.err);
  ok("submitting sends the applicant no status message", (await notes(A.uid)).filter((n) => n.kind.startsWith("host_app_")).length === 0);
  r = await as(A.auth, "select id, status from public.host_applications where id = $1", [app]);
  ok("the applicant can read their own row (needed for live updates)", r.ok && r.rows.length === 1);
  r = await as(O.auth, "select id from public.host_applications where id = $1", [app]);
  ok("another member cannot read it (live updates stay private)", r.ok && r.rows.length === 0);

  r = await as(A.auth, "update public.host_applications set status = 'shortlisted' where id = $1", [app]);
  ok("the applicant cannot shortlist themselves", !r.ok);
  r = await as(O.auth, "update public.host_applications set status = 'shortlisted' where id = $1 returning id", [app]);
  ok("another member cannot change the status", !r.ok || r.rows.length === 0);
  ok("no message after refused changes", (await notes(A.uid, "host_app_shortlisted")).length === 0);

  r = await setStatus(app, "shortlisted");
  let n = await notes(A.uid, "host_app_shortlisted");
  ok("admin shortlists: the applicant gets ONE message with the agreed text", r.ok && n.length === 1 && n[0].body === TEXT.shortlisted, JSON.stringify(n));
  ok("the message is unread and opens the host application page", n[0]?.read_at === null && n[0]?.link === "/host/");
  await setStatus(app, "shortlisted");
  ok("saving the same status again sends nothing", (await notes(A.uid, "host_app_shortlisted")).length === 1);
  await setStatus(app, "applied"); await setStatus(app, "shortlisted");
  ok("a quick double change (double click) sends no duplicate", (await notes(A.uid, "host_app_shortlisted")).length === 1);

  r = await setStatus(app, "call_scheduled");
  n = await notes(A.uid, "host_app_call_scheduled");
  ok("call scheduled: one message with the agreed text", r.ok && n.length === 1 && n[0].body === TEXT.call_scheduled, JSON.stringify(n));
  r = await as(admin.auth, "update public.host_applications set team_note = 'Call on Sat 6 Dec, 5 pm' where id = $1", [app]);
  ok("editing the call details (team note) sends 'call updated'", r.ok && (await notes(A.uid, "host_app_call_updated")).length === 1, r.err);
  await as(admin.auth, "update public.host_applications set team_note = '   ' where id = $1", [app]);
  ok("clearing the note sends nothing", (await notes(A.uid, "host_app_call_updated")).length === 1);

  r = await setStatus(app, "trial");
  n = await notes(A.uid, "host_app_trial");
  ok("trial plan: one message with the agreed text", r.ok && n.length === 1 && n[0].body === TEXT.trial, JSON.stringify(n));
  await as(admin.auth, "update public.host_applications set team_note = 'Buddy host: Riya' where id = $1", [app]);
  ok("a note change outside the call step sends nothing extra", (await notes(A.uid, "host_app_call_updated")).length === 1);

  r = await as(admin.auth, "select public.admin_approve_host_application($1, 'Verified on call', null, null, true)", [app]);
  n = await notes(A.uid, "host_app_approved");
  ok("admin approves (Approve as host): one message with the agreed text", r.ok && n.length === 1 && n[0].body === TEXT.approved, r.err ?? JSON.stringify(n));
  ok("and the host profile is active", (await q1("select status from public.host_profiles where user_id = $1 and deleted_at is null", [A.uid]))?.status === "active");
  r = await as(A.auth, "select kind from public.admin_notifications where kind like 'host_app_%'");
  ok("the applicant reads all their messages (history)", r.ok && r.rows.length === 5, JSON.stringify(r.rows));
  r = await as(O.auth, "select count(*)::int n from public.admin_notifications where user_id = $1", [A.uid]);
  ok("another member cannot read them", r.ok && r.row.n === 0);
  r = await as(A.auth, "select public.admin_notifications_mark_read(null)");
  ok("the applicant marks them read", r.ok && (await notes(A.uid)).every((x) => x.read_at !== null), r.err);

  r = await as(B.auth, "insert into public.host_applications (city_slug) values ('jaipur') returning id");
  const app2 = r.row?.id;
  r = await setStatus(app2, "rejected");
  n = await notes(B.uid, "host_app_rejected");
  ok("reject: one message with the agreed text", r.ok && n.length === 1 && n[0].body === TEXT.rejected, JSON.stringify(n));
  r = await as(B.auth, "insert into public.host_applications (city_slug) values ('jaipur') returning id");
  const app3 = r.row?.id;
  r = await as(B.auth, "update public.host_applications set status = 'withdrawn' where id = $1", [app3]);
  ok("withdrawing your own application sends you nothing", r.ok && (await notes(B.uid, "host_app_withdrawn")).length === 0, r.err);
  await setStatus(app3, "waitlisted").catch(() => {});
  ok("no messages for statuses outside the list", (await notes(B.uid)).filter((x) => x.kind.startsWith("host_app_")).length === 1);
  // a quick correction is never swallowed: shortlisted, rejected by mistake, shortlisted again (within 2 minutes)
  const C = await mk("corrected", "+919844444444");
  r = await as(C.auth, "insert into public.host_applications (city_slug) values ('ahmedabad') returning id");
  const app4 = r.row?.id;
  await setStatus(app4, "shortlisted"); await setStatus(app4, "rejected"); await setStatus(app4, "shortlisted");
  n = await notes(C.uid);
  ok("a quick correction still reaches the applicant (last message is the right one)", n.map((x) => x.kind).join() === "host_app_shortlisted,host_app_rejected,host_app_shortlisted", JSON.stringify(n.map((x) => x.kind)));
  // removing a host closes their approved application as rejected, without a message
  const before = await notes(A.uid);
  // exactly what the admin Hosts tab does for "Remove"
  const hp = await q1("select id from public.host_profiles where user_id = $1 and deleted_at is null", [A.uid]);
  r = await as(admin.auth, "select public.admin_submit_request('host', 'delete', $1, '{}'::jsonb, 'Not hosting any more')", [hp.id]);
  const closed = await q1("select status from public.host_applications where id = $1", [app]);
  ok("removing a host closes their application (rejected)", r.ok && closed.status === "rejected", r.err ?? JSON.stringify(closed));
  const after = await notes(A.uid);
  ok("and sends them no 'application update' message", after.filter((x) => x.kind === "host_app_rejected").length === 0 && after.filter((x) => x.kind.startsWith("host_app_")).length === before.filter((x) => x.kind.startsWith("host_app_")).length, JSON.stringify(after.map((x) => x.kind)));
  ok("every message fires the phone push trigger (the same one the bell uses)", !!(await q1("select 1 x from pg_trigger where tgname = 'admin_notifications_push' and tgrelid = 'public.admin_notifications'::regclass")));
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nHost application notification suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
