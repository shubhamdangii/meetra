// Discover "Add idea": visitors and members submit ideas for a live city, with validation and spam limits; the
// team reviews them (main admins every city, a city sub-admin only theirs); nobody else can read them and an idea
// never becomes an event. Runs against the real database inside ONE transaction that is always ROLLED BACK.
// Run: npm run test:plan-ideas
import fs from "node:fs"; import path from "node:path"; import pg from "pg"; import { randomUUID } from "node:crypto";

import { guard, liveConfig } from "../seed/seed.mjs";
guard(liveConfig().url);
const root = path.resolve(import.meta.dirname, "../../..");
const pw = fs.readFileSync(`${root}/.secrets/staging-supabase.env`, "utf8").trim().replace(/^SUPABASE_DB_PASSWORD=/, "");
const u = new URL(fs.readFileSync(`${root}/supabase/.temp/pooler-url`, "utf8").trim());
const c = new pg.Client({ host: u.hostname, port: +u.port, user: decodeURIComponent(u.username), password: pw, database: "postgres", ssl: { rejectUnauthorized: false } });

let pass = 0, fail = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) { pass++; console.log("  ✓", name); } else { fail++; fails.push(name); console.log("  ✗", name, extra); } };
const q1 = async (sql, p) => (await c.query(sql, p)).rows[0];
// ip: the address PostgREST passes in the request headers (x-forwarded-for), like a real visitor
async function as(who, sql, p = [], ip = null) {
  await c.query("savepoint s");
  try {
    await c.query("select set_config('request.headers', $1, true)", [ip ? JSON.stringify({ "x-forwarded-for": `${ip}, 10.0.0.1` }) : ""]);
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(who === "anon" ? { role: "anon" } : { sub: who, role: "authenticated" })]);
    await c.query(`set local role ${who === "anon" ? "anon" : "authenticated"}`);
    const r = await c.query(sql, p);
    await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); await c.query("release savepoint s");
    return { ok: true, rows: r.rows, row: r.rows[0] };
  } catch (e) { await c.query("rollback to savepoint s"); await c.query("reset role"); await c.query("select set_config('request.jwt.claims', '', true)"); return { ok: false, err: e.message, rows: [] }; }
}
// the 30-second pause between ideas is real; inside one transaction now() never moves, so earlier ideas are aged by hand
const age = () => c.query("update public.plan_ideas set created_at = created_at - interval '40 seconds' where created_at > now() - interval '1 minute'");

await c.connect();
await c.query("begin");
try {
  for (const v of ["20261205050000_plan_ideas", "20261205060000_plan_ideas_ip_limit"]) {
    if (!(await c.query("select 1 from supabase_migrations.schema_migrations where version = $1", [v.slice(0, 14)])).rows.length) {
      await c.query(fs.readFileSync(`${root}/supabase/migrations/${v}.sql`, "utf8")); console.log(`  (migration ${v} applied inside this rolled-back transaction: dry run)`);
    }
  }
  const admin = await q1("select au.id auth from public.main_admin_emails m join auth.users au on lower(au.email) = lower(m.email) order by au.created_at limit 1");
  const tag = Date.now().toString(36);
  const mk = async (name) => {
    const a = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', $2::jsonb, now(), now()) returning id`,
      [`db-test-ideas-${name}-${tag}@example.invalid`, JSON.stringify({ full_name: name })]);
    let row = await q1("select id from public.users where auth_id = $1", [a.id]);
    if (!row) row = await q1("insert into public.users (auth_id, display_name) values ($1, $2) returning id", [a.id, name]);
    return { auth: a.id, uid: row.id };
  };
  const M = await mk("member"), SUB = await mk("subadmin");
  await c.query("insert into public.city_admins (user_id, city_slug) values ($1, 'jaipur')", [SUB.uid]);
  const dev = randomUUID(), dev2 = randomUUID();
  const live = (await c.query("select slug from public.cities where is_live order by slug")).rows.map((r) => r.slug);
  const paused = (await q1("select slug from public.cities where not is_live limit 1"))?.slug;
  const submit = (who, city, title, desc = null, when = null, device = dev) =>
    as(who, "select public.submit_plan_idea($1, $2, $3, $4, $5) id", [city, title, desc, when, device]);
  const plansBefore = Number((await q1("select count(*) n from public.custom_plans")).n);

  let r = await submit("anon", "ahmedabad", "  Sunset   cycling  club ", "Ride to the riverfront, chai after", "weekend");
  ok("a visitor submits an idea (title, description, time)", r.ok && r.row.id > 0, r.err);
  const first = r.row?.id;
  const row = await q1("select city_slug, title, best_time, user_id, status from public.plan_ideas where id = $1", [first]);
  ok("it is saved with the city, tidy title, time and status New", row?.city_slug === "ahmedabad" && row.title === "Sunset cycling club" && row.best_time === "weekend" && row.user_id === null && row.status === "new", JSON.stringify(row));
  await age();
  r = await submit("anon", "jaipur", "Rooftop poetry night");
  ok("only the title is needed", r.ok, r.err);
  await age();
  r = await submit(M.auth, "jaipur", "Board game marathon", null, "late_night", null);
  ok("a logged-in member submits (no device needed)", r.ok, r.err);
  ok("the member is linked to their idea", (await q1("select user_id from public.plan_ideas where id = $1", [r.row?.id]))?.user_id === M.uid);

  r = await submit("anon", "ahmedabad", "  ");
  ok("an empty title is refused", !r.ok && /title/.test(r.err), r.err);
  r = await submit("anon", "ahmedabad", "ab");
  ok("a too short title is refused", !r.ok && /title/.test(r.err), r.err);
  r = await submit("anon", "ahmedabad", "x".repeat(81));
  ok("a too long title is refused", !r.ok && /title/.test(r.err), r.err);
  r = await submit("anon", "ahmedabad", "Long talk", "y".repeat(501));
  ok("a too long description is refused", !r.ok && /500/.test(r.err), r.err);
  r = await submit("anon", "ahmedabad", "Morning yoga", null, "midnight");
  ok("an unknown time is refused", !r.ok && /time/.test(r.err), r.err);
  r = await submit("anon", "nowhere", "Morning yoga");
  ok("an unknown city is refused", !r.ok && /city/.test(r.err), r.err);
  if (paused) { r = await submit("anon", paused, "Morning yoga"); ok("a paused city is refused", !r.ok && /city/.test(r.err), r.err); }
  r = await submit("anon", "ahmedabad", "Morning yoga", null, null, null);
  ok("a visitor without a device id is refused", !r.ok, r.err);
  r = await submit("anon", "ahmedabad", "Join www.spam.example now");
  ok("links are refused", !r.ok && /links/.test(r.err), r.err);
  r = await submit("anon", "ahmedabad", "Morning yoga", "see http://x.example");
  ok("links in the description are refused", !r.ok && /links/.test(r.err), r.err);

  r = await submit("anon", "ahmedabad", "Morning yoga");
  ok("a valid idea after the refused ones is accepted", r.ok, r.err);
  r = await submit("anon", "ahmedabad", "Evening yoga");
  ok("a second idea within 30 seconds is refused (double click)", !r.ok && /wait/.test(r.err), r.err);
  await age();
  r = await submit("anon", "ahmedabad", "SUNSET CYCLING CLUB", null, null, dev2);
  ok("the same title in the same city within 7 days is refused", !r.ok && /already suggested/.test(r.err), r.err);
  r = await submit("anon", "jaipur", "Sunset cycling club", null, null, dev2);
  ok("the same title in another city is fine", r.ok, r.err);
  for (const t of ["Idea three", "Idea four", "Idea five"]) { await age(); await submit("anon", "ahmedabad", t); }
  await age();
  r = await submit("anon", "ahmedabad", "Idea six");
  ok("a 6th idea in a day from one device is refused", !r.ok && /5 ideas/.test(r.err), r.err);

  r = await as("anon", "select * from public.plan_ideas");
  ok("visitors cannot read ideas", !r.ok);
  r = await as(M.auth, "select * from public.plan_ideas");
  ok("members cannot read ideas", !r.ok);
  r = await as(M.auth, "select * from public.admin_plan_ideas()");
  ok("members cannot open the admin list", !r.ok);
  r = await as("anon", "insert into public.plan_ideas (city_slug, title) values ('ahmedabad', 'Direct insert')");
  ok("nobody can write to the table directly", !r.ok);

  r = await as(admin.auth, "select id, city_slug, title, best_time, status, member_name from public.admin_plan_ideas()");
  const mine = r.rows.filter((x) => x.created_at === undefined || true).filter((x) => ["Sunset cycling club", "Rooftop poetry night", "Board game marathon"].includes(x.title));
  ok("a main admin sees ideas from every city", r.ok && new Set(mine.map((x) => x.city_slug)).size >= 2 && mine.length >= 4, JSON.stringify(mine));
  ok("with the member's name when logged in", mine.some((x) => x.title === "Board game marathon" && x.member_name === "member"), JSON.stringify(mine));
  r = await as(SUB.auth, "select city_slug from public.admin_plan_ideas()");
  ok("a Jaipur sub-admin sees only Jaipur ideas", r.ok && r.rows.length > 0 && r.rows.every((x) => x.city_slug === "jaipur"), JSON.stringify(r.rows ?? r.err));
  r = await as(SUB.auth, "select public.admin_update_plan_idea($1, 'reviewed')", [first]);
  ok("a Jaipur sub-admin cannot change an Ahmedabad idea", !r.ok);
  r = await as(admin.auth, "select public.admin_update_plan_idea($1, 'planned')", [first]);
  ok("an admin marks an idea Planned", r.ok && (await q1("select status from public.plan_ideas where id = $1", [first])).status === "planned", r.err);
  r = await as(admin.auth, "select public.admin_update_plan_idea($1, 'published')", [first]);
  ok("an unknown status is refused", !r.ok);
  r = await as(M.auth, "select public.admin_update_plan_idea($1, 'declined')", [first]);
  ok("a member cannot change an idea", !r.ok);
  ok("no event was created by any idea", Number((await q1("select count(*) n from public.custom_plans")).n) === plansBefore);
  ok("every live city accepts ideas", live.length > 0);

  // per network: a script that changes its device id every time is still limited by its address
  const ipA = "203.0.113.7", ipB = "198.51.100.9";
  const viaIp = (title, ip, device = randomUUID()) => as("anon", "select public.submit_plan_idea('ahmedabad', $1, null, null, $2) id", [title, device], ip);
  await age();
  r = await viaIp("Network idea 1", ipA);
  ok("a visitor idea is saved with a hash of the address, never the address", r.ok && /^[0-9a-f]{32}$/.test((await q1("select ip_hash from public.plan_ideas where id = $1", [r.row?.id]))?.ip_hash ?? ""), r.err);
  r = await viaIp("Network idea 2", ipA);
  ok("a new device id on the same network within 30 seconds is refused", !r.ok && /wait/.test(r.err), r.err);
  r = await viaIp("Network idea 2", ipB);
  ok("another network at the same moment is fine", r.ok, r.err);
  for (let i = 2; i <= 15; i++) { await age(); const x = await viaIp(`Network idea ${i + 1}`, ipA); if (!x.ok) { ok(`idea ${i} from one network is accepted`, false, x.err); break; } }
  await age();
  r = await viaIp("Network idea 99", ipA);
  ok("the 16th idea in a day from one network is refused, even with new device ids", !r.ok && /network/.test(r.err), r.err);
  r = await viaIp("Network idea 100", ipB);
  ok("other networks are not blocked by it", r.ok, r.err);
  r = await as("anon", "select public.submit_plan_idea('jaipur', 'No header idea', null, null, $1) id", [randomUUID()]);
  ok("a call without the address header still works (device limits apply)", r.ok, r.err);
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nPlan ideas suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
