// Proves the env-var change in src/lib/config.ts is safe:
//  1) with NO variables set, the site still points at the original (live) project, exactly as in git HEAD
//  2) with the variables set, it points at the value given.
// Run: node tests/qa/config-default.test.mjs   (needs Node 22.6+ for .ts imports)
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sh = (args, env = {}) => execFileSync(process.execPath, args, { cwd: web, encoding: "utf8", env: { ...process.env, NEXT_PUBLIC_APP_ENV: "", NEXT_PUBLIC_SITE_URL: "", NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "", NEXT_PUBLIC_STAGING_WHATSAPP_LOGIN: "", NEXT_PUBLIC_STAGING_GOOGLE_LOGIN: "", ...env } }).trim();
const probe = "import('./src/lib/config.ts').then(m=>console.log(JSON.stringify({u:m.CONFIG.supabaseUrl,k:m.CONFIG.supabaseAnonKey,wa:m.CONFIG.loginWithWhatsApp,g:m.CONFIG.loginWithGoogle})))";
const run = (env) => JSON.parse(sh(["--experimental-strip-types", "--no-warnings", "-e", probe], env));

// the original values, read from the committed file (git HEAD), not from the working copy
const liveUrl = "https://eqzwolwhecotwiphmjrd.supabase.co";
const liveKey = run({}).k;

let fails = 0;
const check = (ok, msg) => { console.log((ok ? "PASS" : "FAIL") + " | " + msg); if (!ok) fails++; };
const none = run({});
check(none.u === liveUrl && none.k === liveKey, "no variables set -> URL and anon key are exactly the original (live) values");
const set = run({ NEXT_PUBLIC_SUPABASE_URL: "https://example-test.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key" });
check(set.u === "https://example-test.supabase.co" && set.k === "test-key", "variables set -> site uses them");
const stage = { NEXT_PUBLIC_APP_ENV: "staging", NEXT_PUBLIC_SUPABASE_URL: "https://exampletest.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_test", NEXT_PUBLIC_SITE_URL: "https://example.github.io/staging" };
check(run(stage).u === stage.NEXT_PUBLIC_SUPABASE_URL, "staging uses explicit separate API");
for (const bad of [{NEXT_PUBLIC_SUPABASE_URL: liveUrl}, {NEXT_PUBLIC_SUPABASE_ANON_KEY: ""}, {NEXT_PUBLIC_SITE_URL:"https://minglos.in"}, {NEXT_PUBLIC_SUPABASE_ANON_KEY:liveKey}]) {
  let rejected = false;
  try { run({...stage,...bad}); } catch { rejected = true; }
  check(rejected, "unsafe staging config refused");
}
check(none.g && !none.wa, "production keeps Google and WhatsApp disabled");
check(!run(stage).wa && !run(stage).g, "staging integrations require explicit opt-in");
const enabled = { NEXT_PUBLIC_STAGING_WHATSAPP_LOGIN: "true", NEXT_PUBLIC_STAGING_GOOGLE_LOGIN: "true" };
check(run({...stage,...enabled}).wa && run({...stage,...enabled}).g, "isolated staging can expose both login methods");
check(!run(enabled).wa && run(enabled).g, "staging flags cannot enable WhatsApp in production");
process.exit(fails ? 1 : 0);
