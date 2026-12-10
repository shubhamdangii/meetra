// Hosts edit their own profile with no admin approval (name, bio, photo, mobile, contact email, Instagram) and upload
// their own photo; they can never touch another host's profile, their status, city or account. Runs against the real
// database inside ONE transaction that is always ROLLED BACK. Run: npm run test:host-profile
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
const VS = ["20261205070000_host_self_edit", "20261205080000_host_self_edit_fixes"];
const BASE = liveConfig().url.replace(/\/$/,"") + "/storage/v1/object/public/host-media/";

await c.connect();
await c.query("begin");
try {
  for (const V of VS) if (!(await c.query("select 1 from supabase_migrations.schema_migrations where version = $1", [V.slice(0, 14)])).rows.length) {
    let f = `${root}/supabase/migrations/${V}.sql`;
    if (!fs.existsSync(f) && process.env.MIGRATION_DRAFT_DIR) f = `${process.env.MIGRATION_DRAFT_DIR}/${V}.sql`;   // dry run of a migration still waiting for approval
    if (fs.existsSync(f)) { await c.query(fs.readFileSync(f, "utf8")); console.log(`  (migration ${V} applied inside this rolled-back transaction: dry run)`); }
    else console.log(`  (migration ${V} not written yet: testing the database as it is today)`);
  }
  const tag = Date.now().toString(36);
  const mk = async (name) => {
    const a = await q1(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $1, now(), '{"provider":"email"}', $2::jsonb, now(), now()) returning id`,
      [`db-test-hostprof-${name}-${tag}@example.invalid`, JSON.stringify({ full_name: name })]);
    let row = await q1("select id from public.users where auth_id = $1", [a.id]);
    if (!row) row = await q1("insert into public.users (auth_id, display_name) values ($1, $2) returning id", [a.id, name]);
    return { auth: a.id, uid: row.id };
  };
  const A = await mk("hosta"), B = await mk("hostb"), M = await mk("member");
  const city = (await q1("select slug from public.cities where is_live order by slug limit 1")).slug;
  const hA = (await q1("insert into public.host_profiles (name, city_slug, bio, user_id, status) values ('Host Alpha', $1, 'old bio', $2, 'active') returning id", [city, A.uid])).id;
  const hB = (await q1("insert into public.host_profiles (name, city_slug, bio, user_id, status) values ('Host Beta', $1, 'b bio', $2, 'active') returning id", [city, B.uid])).id;
  const admin = await q1("select au.id auth from public.main_admin_emails m join auth.users au on lower(au.email) = lower(m.email) order by au.created_at limit 1");
  const put = (who, name) => as(who, "insert into storage.objects (bucket_id, name, owner_id) values ('host-media', $1, $2) returning name", [name, who]);
  const edit = (who, p) => as(who, "select public.host_update_my_profile($1::jsonb) j", [JSON.stringify(p)]);
  const full = (over = {}) => ({ name: "Host Alpha New", bio: "I run walks and board games.", photo_url: BASE + `hosts/${A.auth}/p1.jpg`, phone: "9876543210", email: "alpha@example.com", instagram: "alpha.walks", ...over });

  // 1. photo upload (the reported bug)
  let r = await put(A.auth, `hosts/${A.auth}/p1.jpg`);
  ok("a host uploads a photo into their own folder", r.ok, r.err);
  r = await put(A.auth, `hosts/${A.auth}/p2.webp`);
  ok("a host uploads a second photo (replace)", r.ok, r.err);
  r = await put(A.auth, `hosts/${B.auth}/evil.jpg`);
  ok("a host cannot upload into another host's folder", !r.ok);
  r = await put(A.auth, `stolen.jpg`);
  ok("a host cannot upload outside their folder", !r.ok);
  r = await put(M.auth, `hosts/${M.auth}/x.jpg`);
  ok("a member who is not a host cannot upload host photos", !r.ok);
  r = await put(admin.auth, `${tag}-admin.jpg`);
  ok("main admins still upload host photos as before", r.ok, r.err);

  // 2. editing the profile, saved at once
  r = await edit(A.auth, full());
  ok("a host saves their profile (no approval)", r.ok, r.err);
  const row = await q1("select name, bio, photo_url, phone, email, instagram, status, city_slug, user_id from public.host_profiles where id = $1", [hA]);
  ok("the changes are live at once with tidy values", row?.name === "Host Alpha New" && row.bio === "I run walks and board games." && row.phone === "+919876543210"
    && row.email === "alpha@example.com" && row.instagram === "alpha.walks" && row.photo_url === BASE + `hosts/${A.auth}/p1.jpg`, JSON.stringify(row));
  ok("status, city and account are unchanged", row?.status === "active" && row.city_slug === city && row.user_id === A.uid);
  ok("nothing waits in the admin approval queue", !(await c.query("select 1 from information_schema.tables where table_schema='public' and table_name='change_requests'")).rows.length
    || Number((await q1("select count(*) n from public.change_requests where created_at >= now()")).n) === 0);
  r = await as("anon", "select name, bio, photo_url from public.host_profiles where id = $1", [hA]);
  ok("visitors see the new name, bio and photo", r.row?.name === "Host Alpha New" && r.row.photo_url === BASE + `hosts/${A.auth}/p1.jpg`, r.err);
  r = await as(A.auth, "select public.my_host() j");
  ok("my_host gives the host their own mobile, email and Instagram for the form", r.row?.j?.phone === "+919876543210" && r.row.j.email === "alpha@example.com" && r.row.j.instagram === "alpha.walks", r.err);
  r = await as(B.auth, "select public.my_host() j");
  ok("another host's my_host shows only their own profile", Number(r.row?.j?.id) === Number(hB) && r.row.j.phone == null, r.err);
  r = await edit(A.auth, full({ photo_url: null, email: "", instagram: "", phone: "" }));
  const row2 = await q1("select photo_url, email, instagram, phone from public.host_profiles where id = $1", [hA]);
  ok("a host removes their photo and clears optional details", r.ok && row2.photo_url === null && row2.email === null && row2.instagram === null && row2.phone === null, r.err || JSON.stringify(row2));
  r = await edit(A.auth, full({ instagram: "https://instagram.com/alpha.walks/" }));
  ok("an Instagram link is stored as the username", r.ok && (await q1("select instagram from public.host_profiles where id = $1", [hA])).instagram === "alpha.walks", r.err);

  // 3. validation
  for (const [label, p] of [["a one-letter name", { name: "A" }], ["a 401-character bio", { bio: "x".repeat(401) }], ["a bad mobile", { phone: "12345" }],
    ["a bad email", { email: "nope" }], ["a bad Instagram", { instagram: "bad handle!" }], ["a photo link from another site", { photo_url: "https://evil.example/p.jpg" }],
    ["another host's photo file", { photo_url: BASE + `hosts/${B.auth}/x.jpg` }]]) {
    r = await edit(A.auth, full(p));
    ok(`refused: ${label}`, !r.ok, r.err);
  }

  // 4. protection
  r = await as(A.auth, "update public.host_profiles set name = 'Hacked' where id = $1 returning id", [hB]);
  ok("a host cannot update another host's row directly", !r.ok || r.rows.length === 0);
  r = await as(A.auth, "update public.host_profiles set status = 'active', city_slug = city_slug where id = $1 returning id", [hA]);
  ok("a host cannot change their own status or city directly", !r.ok || r.rows.length === 0);
  r = await edit(A.auth, { ...full(), status: "inactive", city_slug: "zzz", user_id: B.uid, id: hB });
  const row3 = await q1("select status, user_id from public.host_profiles where id = $1", [hA]);
  const rowB = await q1("select name from public.host_profiles where id = $1", [hB]);
  ok("extra fields (status, city, account, another id) are ignored", row3.status === "active" && row3.user_id === A.uid && rowB.name === "Host Beta");
  r = await edit(M.auth, full());
  ok("a member who is not a host cannot use it", !r.ok);
  r = await edit("anon", full());
  ok("a visitor cannot use it", !r.ok);
  // reviewer findings: a photo link that climbs out of the host's folder, a paused host, details the team typed in
  r = await edit(A.auth, full({ photo_url: BASE + `hosts/${A.auth}/../${B.auth}/x.jpg` }));
  ok("refused: a photo link that climbs out of the host's own folder (../)", !r.ok, r.err);
  r = await edit(A.auth, full({ photo_url: BASE + `hosts/${A.auth}/sub/x.jpg` }));
  ok("refused: a photo link in a sub-folder", !r.ok, r.err);
  await c.query("update public.host_profiles set phone = '+447700900123', instagram = '@Alpha Walks!' where id = $1", [hA]);
  r = await edit(A.auth, full({ phone: "+447700900123", instagram: "@Alpha Walks!" }));
  const kept = await q1("select phone, instagram, photo_url from public.host_profiles where id = $1", [hA]);
  ok("details the team typed in earlier are kept when the host doesn't change them", r.ok && kept.phone === "+447700900123" && kept.instagram === "@Alpha Walks!", r.err || JSON.stringify(kept));
  await c.query("update public.host_profiles set status = 'inactive' where id = $1", [hA]);
  r = await edit(A.auth, full({ name: "Paused Host" }));
  ok("a paused (inactive) host cannot edit their profile", !r.ok && (await q1("select name from public.host_profiles where id = $1", [hA])).name !== "Paused Host", r.err);
  await c.query("update public.host_profiles set status = 'active' where id = $1", [hA]);
  await c.query("update public.host_profiles set deleted_at = now() where id = $1", [hB]);
  r = await edit(B.auth, { name: "Beta Back", bio: "", photo_url: null, phone: "", email: "", instagram: "" });
  ok("a removed host cannot edit", !r.ok);
} catch (e) { fail++; fails.push("CRASH " + e.message); console.log("  ✗ CRASH", e.message); }
await c.query("rollback");
await c.end();
console.log(`\nHost profile suite: ${pass} passed, ${fail} failed (everything rolled back)`);
if (fail) { console.log("Failed:", fails.join(" | ")); process.exit(1); }
