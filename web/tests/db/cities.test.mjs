// City management: activation time, NEW badge (30 days, database clock), unique names, who may change cities,
// and that a city with events cannot be deleted. Runs against the real database inside ONE transaction that
// is always ROLLED BACK. Run: npm run test:cities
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
    return { ok: true, rows: r.rows, row: r.rows[0], count: r.rowCount };
  } catch (e) { await c.query("rollback to savepoint s"); await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); return { ok: false, err: e.message, rows: [] }; }
}

await c.connect();
await c.query("begin");
try {
  for (const v of ["20261205000000_city_activation_new_badge", "20261205010000_city_first_activation_only"]) {
    const done = (await c.query("select 1 from supabase_migrations.schema_migrations where version = $1", [v.slice(0, 14)])).rows.length;
    if (!done) { await c.query(fs.readFileSync(`${root}/supabase/migrations/${v}.sql`, "utf8")); console.log(`  (migration ${v} applied inside this rolled-back transaction: dry run)`); }
  }
  const admin = await q1("select au.id auth from public.main_admin_emails m join auth.users au on lower(au.email) = lower(m.email) order by au.created_at limit 1");
  const tag = Date.now().toString(36);
  const a = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', '{"full_name":"Member"}', now(), now()) returning id`, [`db-test-city-${tag}@example.invalid`]);
  if (!(await q1("select id from public.users where auth_id = $1", [a.id]))) await c.query("insert into public.users (auth_id, display_name) values ($1, 'Member')", [a.id]);
  const M = a.id;

  let r = await as("anon", "select slug, cities.is_new from public.cities where slug in ('ahmedabad','jaipur') order by slug");
  ok("visitors can read cities and the is_new field", r.ok && r.rows.length === 2, r.err);
  ok("Ahmedabad and Jaipur are not NEW", r.ok && r.rows.every((x) => x.is_new === false));
  r = await as(M, "insert into public.cities (slug, name, is_live) values ('test-city', 'Testpur', true)");
  ok("a member cannot add a city", !r.ok);
  r = await as(admin.auth, "insert into public.cities (slug, name, description, is_live) values ('test-city', 'Testpur', 'x', false) returning activated_at");
  ok("an admin adds an inactive city (no activation time yet)", r.ok && r.row.activated_at === null, r.err);
  r = await as("anon", "select public.is_new(cities.*) n from public.cities where slug = 'test-city'");
  ok("an inactive city is never NEW", r.ok && r.row.n === false);
  r = await as(admin.auth, "update public.cities set is_live = true where slug = 'test-city' returning activated_at");
  ok("switching it on records the activation time", r.ok && r.row.activated_at !== null, r.err);
  r = await as("anon", "select public.is_new(cities.*) n from public.cities where slug = 'test-city'");
  ok("a freshly activated city is NEW", r.ok && r.row.n === true);
  // pretend 31 days have passed: only the test can do this (the trigger ignores hand-set dates), so it is switched off for this one step
  await c.query("alter table public.cities disable trigger cities_activated");
  await c.query("update public.cities set activated_at = now() - interval '31 days' where slug = 'test-city'");
  await c.query("alter table public.cities enable trigger cities_activated");
  r = await as("anon", "select public.is_new(cities.*) n from public.cities where slug = 'test-city'");
  ok("after 30 days the NEW badge is gone", r.ok && r.row.n === false);
  await as(admin.auth, "update public.cities set is_live = false where slug = 'test-city'");
  r = await as(admin.auth, "update public.cities set is_live = true where slug = 'test-city' returning activated_at < now() - interval '30 days' kept, cities.is_new n");
  ok("switching off and on again keeps the FIRST activation date (no NEW again)", r.ok && r.row.kept === true && r.row.n === false, JSON.stringify(r.row));
  r = await as(admin.auth, "update public.cities set activated_at = now() where slug = 'test-city' returning activated_at < now() - interval '30 days' kept");
  ok("an activation date typed in by hand is ignored", r.ok && r.row.kept === true, JSON.stringify(r.row));
  r = await as(admin.auth, "insert into public.cities (slug, name, is_live, activated_at) values ('test-city-3', 'Livepur', true, '2020-01-01') returning activated_at > now() - interval '1 minute' fresh");
  ok("a city added as active gets today as its first activation", r.ok && r.row.fresh === true, r.err);
  r = await as(admin.auth, "update public.cities set description = 'changed' where slug = 'test-city' returning activated_at < now() - interval '30 days' kept");
  ok("editing the description does not change the activation time", r.ok && r.row.kept === true);
  r = await as(admin.auth, "insert into public.cities (slug, name) values ('test-city-2', '  testpur ')");
  ok("a duplicate city name (any case, spaces) is refused", !r.ok && /cities_name_unique/.test(r.err), r.err);
  r = await as(admin.auth, "select slug, events, plans from public.admin_city_usage() where slug in ('ahmedabad','test-city') order by slug");
  ok("admin sees events and plans per city", r.ok && r.rows.length === 2 && Number(r.rows[1].events) === 0, JSON.stringify(r.rows));
  r = await as(M, "select * from public.admin_city_usage()");
  ok("a member cannot see the usage counts", !r.ok);
  r = await as(admin.auth, "delete from public.cities where slug = 'ahmedabad'");
  ok("a city with events cannot be deleted (history stays)", !r.ok, r.err);
  r = await as(M, "delete from public.cities where slug = 'test-city'");
  ok("a member cannot delete a city", r.ok && r.count === 0);
  r = await as(admin.auth, "delete from public.cities where slug = 'test-city'");
  ok("an admin deletes a city with no events", r.ok && r.count === 1, r.err);
  r = await as("anon", "select count(*)::int n from public.cities where is_live and slug in ('ahmedabad','jaipur')");
  ok("Ahmedabad and Jaipur are still live", r.ok && r.row.n === 2);
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nCities DB suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
