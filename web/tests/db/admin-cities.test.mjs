// Admin visibility across cities: a main admin sees host applications from EVERY city (nothing depends on a
// selected city), a city sub-admin only their own cities, a member none. Uses temporary users and applications
// inside ONE transaction that is always ROLLED BACK. Run: npm run test:admin-cities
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
    return { ok: true, rows: r.rows };
  } catch (e) { await c.query("rollback to savepoint s"); await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); return { ok: false, err: e.message, rows: [] }; }
}

await c.connect();
await c.query("begin");
try {
  const admin = await q1("select au.id auth from public.main_admin_emails m join auth.users au on lower(au.email) = lower(m.email) order by au.created_at limit 1");
  const tag = Date.now().toString(36);
  const mk = async (name) => {
    const a = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', $2::jsonb, now(), now()) returning id`,
      [`db-test-cityvis-${name}-${tag}@example.invalid`, JSON.stringify({ full_name: name })]);
    let row = await q1("select id from public.users where auth_id = $1", [a.id]);
    if (!row) row = await q1("insert into public.users (auth_id, display_name) values ($1, $2) returning id", [a.id, name]);
    await c.query("insert into public.user_private (user_id, phone) values ($1, '+919800000001') on conflict (user_id) do update set phone = excluded.phone", [row.id]);
    return { auth: a.id, uid: row.id };
  };
  const live = (await c.query("select slug from public.cities order by slug")).rows.map((r) => r.slug);
  const want = ["ahmedabad", "jaipur", "bhilwara"].filter((s) => live.includes(s));
  const apps = {};
  for (const city of want) { const m = await mk(city); apps[city] = (await q1("insert into public.host_applications (user_id, city_slug) values ($1, $2) returning id", [m.uid, city])).id; }
  const ids = Object.values(apps);

  let r = await as(admin.auth, "select id, city_slug from public.admin_host_applications() where id = any($1)", [ids]);
  ok(`main admin sees applications from every city (${want.join(", ")})`, r.ok && r.rows.length === want.length, JSON.stringify(r.rows ?? r.err));
  ok("each application keeps its own city", r.ok && want.every((city) => r.rows.find((x) => x.id === apps[city])?.city_slug === city));
  r = await as(admin.auth, "select count(*)::int n from public.host_applications where id = any($1)", [ids]);
  ok("main admin can read them directly too (row level security)", r.ok && r.rows[0].n === want.length);

  // a city sub-admin for Jaipur only
  const sub = await mk("subadmin");
  await c.query("insert into public.city_admins (user_id, city_slug) values ($1, 'jaipur')", [sub.uid]);
  r = await as(sub.auth, "select city_slug from public.admin_host_applications() where id = any($1)", [ids]);
  ok("a Jaipur sub-admin sees only the Jaipur application", r.ok && r.rows.length === 1 && r.rows[0].city_slug === "jaipur", JSON.stringify(r.rows ?? r.err));
  const member = await mk("member");
  r = await as(member.auth, "select * from public.admin_host_applications()");
  ok("a normal member cannot open the admin list", !r.ok);
  r = await as(member.auth, "select count(*)::int n from public.host_applications where id = any($1)", [ids]);
  ok("a normal member cannot read other people's applications", r.ok && r.rows[0].n === 0);
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nAdmin city visibility suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
