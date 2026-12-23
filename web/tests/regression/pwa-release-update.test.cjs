const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { stripTypeScriptTypes } = require("node:module");
const { chromium, webkit } = require("playwright");
const root = path.resolve(__dirname, "../..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const helper = stripTypeScriptTypes(read("src/lib/pwa-updates.ts"));
const sw = read("public/sw.js");
const { isNewerRelease } = require(path.join(root, "src/lib/pwa-updates.ts"));
assert.equal(isNewerRelease("100-aaa1111", "200-bbb2222"), true);
assert.equal(isNewerRelease("200-bbb2222", "100-aaa1111"), false);
assert.equal(isNewerRelease("200-bbb2222", "200-bbb2222"), false);
assert.equal(isNewerRelease("200-bbb2222", "not a version"), false);
assert.match(read("src/components/InstallApp.tsx"), /startAppReleaseUpdates\(\{base: BASE, currentBuild, isInstalled: standalone/);
assert.match(read("src/components/InstallApp.tsx"), /updateViaCache: "none"/);
assert.match(sw, /cache: "no-store"/);
assert.match(sw, /if \(url.pathname === B \+ "\/app-version.json"\) return;/);
if (process.argv.includes("--export")) {
  const { build } = JSON.parse(read("out/app-version.json"));
  assert.match(build, /^\d+-[0-9a-z]+$/);
  assert.ok(read("out/sw.js").includes('const BUILD = "' + build + '";'));
  for (const file of ["index.html", "events/index.html", "event/index.html", "saved/index.html", "admin/index.html"]) {
    const html = read("out/" + file);
    assert.ok(html.includes('name="minglos-build" content="' + build + '"') ||
      html.includes('content="' + build + '" name="minglos-build"'), "matching release meta in " + file);
  }
  console.log("PASS exported HTML, worker and app-version endpoint share one release");
}

// Fast DOM/storage simulation also covers environments without a locally installed browser.
async function unitChecks() {
  const vm = require("node:vm");
  const { setImmediate: tick } = require("node:timers/promises");
  function harness(route, installed = true, data = new Map(), currentBuild = "100-aaa1111") {
    const events = new Map(), notices = [], reloads = [];
    let response = "200-bbb2222", online = true, fetches = 0;
    const loc = { href: "https://minglos.test" + route, replace(v) { reloads.push(v); loc.href = v; } };
    const document = {visibilityState:"visible",activeElement:null,querySelector:()=>null,querySelectorAll:()=>[],
      addEventListener:(key,fn)=>events.set(key,fn),removeEventListener:key=>events.delete(key)};
    const win = {location:loc,scrollY:0,setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>2,clearInterval:()=>{},
      addEventListener:(key,fn)=>events.set(key,fn),removeEventListener:key=>events.delete(key)};
    const ctx = {URL, AbortController, document, window:win, location:loc, history:{state:null,replaceState:()=>{}},
      navigator:{get onLine(){return online}},sessionStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
      fetch:async (url,opts)=>{fetches++; assert.equal(opts.cache,"no-store");assert.match(url,/app-version\.json\?check=/);return {ok:true,json:async()=>({build:response})}}};
    vm.createContext(ctx);
    vm.runInContext(helper.replace(/export function /g,"function ")+'\nthis.start = startAppReleaseUpdates; this.apply = applyAppRelease;',ctx);
    const stop = ctx.start({base:"",currentBuild,isInstalled:()=>installed,onAvailable:b=>notices.push(b)});
    return { events, notices, reloads, document, stop, apply:ctx.apply, update:v=>{response=v}, offline:()=>{online=false},
      get fetches(){return fetches}, probe:async()=>{events.get("online")?.();await tick();} };
  }
  const home=harness("/?source=app");await home.probe();
  assert.equal(home.reloads.length,1);assert.equal(new URL(home.reloads[0]).searchParams.get("source"),"app");
  await home.probe();assert.equal(home.reloads.length,1);assert.deepEqual(home.notices,["200-bbb2222"]);home.stop();
  const booking=harness("/event/?id=42");await booking.probe();
  assert.deepEqual(booking.reloads,[]);assert.deepEqual(booking.notices,["200-bbb2222"]);booking.stop();
  const sharedStorage=new Map(), previousRoute=harness("/event/?id=42",true,sharedStorage);
  previousRoute.apply("200-bbb2222");previousRoute.stop();
  const cachedHome=harness("/?source=app",true,sharedStorage);await cachedHome.probe();
  assert.equal(cachedHome.reloads.length,1,"update on a booking route cannot suppress refresh of a stale homepage");cachedHome.stop();
  const refreshedHome=harness("/?source=app&__minglos_update=200-bbb2222.123",true,sharedStorage,"200-bbb2222");refreshedHome.stop();
  const restoredOldHome=harness("/?source=app",true,sharedStorage);await restoredOldHome.probe();
  assert.equal(restoredOldHome.reloads.length,1,"successful refresh releases the guard for a later cached document");restoredOldHome.stop();
  const focused=harness("/");focused.document.activeElement={matches:()=>true};await focused.probe();
  assert.deepEqual(focused.reloads,[]);assert.deepEqual(focused.notices,["200-bbb2222"]);focused.stop();
  const offline=harness("/");offline.offline();await offline.probe();assert.equal(offline.fetches,0);offline.stop();
  const ordinary=harness("/",false);await ordinary.probe();assert.equal(ordinary.fetches,0);ordinary.stop();
  const older=harness("/");older.update("50-aaa1111");await older.probe();assert.equal(older.reloads.length,0);assert.equal(older.notices.length,0);older.stop();

  // Actual worker: mutable HTML is fetched no-store, a release probe is not intercepted,
  // and an offline read prefers the current build's canonical cached response.
  const listeners = {}, stores = new Map(), calls = [];
  const key = req => typeof req === "string" ? req : req.url;
  const open = async name => {
    if (!stores.has(name)) stores.set(name,new Map());
    const rows=stores.get(name);
    return {match:async req=>rows.get(key(req))?.clone(),put:async(req,r)=>rows.set(key(req),r.clone())};
  };
  let network = true;
  const ctx = {self:{registration:{scope:"https://minglos.test/"},location:{origin:"https://minglos.test"},addEventListener:(n,f)=>listeners[n]=f},URL,Response,
    fetch:async(req,opts)=>{calls.push(opts);if(!network)throw Error("offline");return new Response("fresh")},
    caches:{open,match:async req=>{for(const rows of stores.values()){const hit=rows.get(key(req));if(hit)return hit.clone()}}}};
  vm.runInNewContext(sw.replace('"__BUILD__"','"200-bbb2222"'),ctx);
  async function request(url,mode="navigate"){let promise;const waits=[];listeners.fetch({request:{url,method:"GET",mode},respondWith:p=>promise=p,waitUntil:p=>waits.push(p)});
    const result=promise?await promise:null;await Promise.all(waits);return result;}
  const url="https://minglos.test/?source=app",nonce=url+"&__minglos_update=200-bbb2222.123";
  await (await open("meetra-100-aaa1111")).put(url,new Response("old"));
  assert.equal(await (await request(nonce)).text(),"fresh");assert.equal(calls[0].cache,"no-store");
  network=false;
  assert.equal(await (await request(url)).text(),"fresh");
  assert.equal(await request("https://minglos.test/app-version.json?check=1","cors"),null);
  assert.equal(await request("https://api.example.test/rest/v1/private","cors"),null);
  console.log("PASS unit: new release, safe refresh, protected draft, offline/ordinary window, cache priority and uncached release probe");
}

const builds = ["100-aaa1111", "200-bbb2222", "300-ccc3333", "400-ddd4444"];
let release = builds[0], htmlRelease = builds[0], freezeHtml = false;
let versionReads = 0, htmlReads = 0;
const base = process.env.PWA_TEST_BASE || "";
const browserName = process.env.PWA_BROWSER || "chromium";
const site = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  if (p === base + "/updater.js") { res.writeHead(200, {"content-type":"text/javascript","cache-control":"no-store"}); return res.end(helper); }
  if (p === base + "/sw.js") { res.writeHead(200, {"content-type":"text/javascript","cache-control":"public, max-age=600"}); return res.end(sw.replace('"__BUILD__"', JSON.stringify(release))); }
  if (p === base + "/app-version.json") { versionReads++; res.writeHead(200, {"content-type":"application/json","cache-control":"public, max-age=600"}); return res.end(JSON.stringify({build:release})); }
  if (p === base + "/" || p === base + "/event/") {
    htmlReads++;
    if (!freezeHtml) htmlRelease = release;
    res.writeHead(200, {"content-type":"text/html","cache-control":"public, max-age=600"});
    return res.end(`<!doctype html><html><head><meta name="minglos-build" content="${htmlRelease}"></head><body>
      <h1>${htmlRelease}</h1><input id="draft" aria-label="Booking draft"><div id="update" hidden>New version available <button id="apply">Update now</button></div>
      <script type="module">
        import { startAppReleaseUpdates, applyAppRelease } from "${base}/updater.js";
        const currentBuild = document.querySelector('meta[name=minglos-build]').content;
        const isInstalled = () => !new URL(location.href).searchParams.has("browser");
        startAppReleaseUpdates({base: ${JSON.stringify(base)}, currentBuild, isInstalled,
          onAvailable: build => { document.querySelector("#update").hidden = false; document.querySelector("#apply").onclick = () => applyAppRelease(build); }});
        window.releaseSetup = true;
        if ("serviceWorker" in navigator) navigator.serviceWorker.register("${base}/sw.js", {scope:"${base}/",updateViaCache:"none"}).catch(()=>{});
      </script>
    </body></html>`);
  }
  res.writeHead(404); res.end("not found");
});

(async () => {
  await unitChecks();
  if (process.argv.includes("--unit-only")) return;
  await new Promise(r => site.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + site.address().port;
  let browser;
  try {
    browser = browserName === "webkit" ? await webkit.launch() : await chromium.launch({
      executablePath: process.env.HOST_CHROMIUM_PATH || undefined, args: ["--no-sandbox"],
    });
    const ctx = await browser.newContext({viewport:{width:390,height:844}});
    const page = await ctx.newPage(), errors=[];
    page.on("pageerror", e => errors.push(e.message));
    const begin = async suffix => {
      await page.goto(origin + base + suffix, {waitUntil:"domcontentloaded"});
      await page.waitForFunction(() => window.releaseSetup === true);
    };
    const current = async build => {
      try { await page.waitForFunction(b => document.querySelector("h1")?.textContent === b, build); }
      catch (e) { console.error("Expected",build,"at",page.url(),"got",await page.locator("h1").textContent(),"seen releases",versionReads,"HTML reads",htmlReads); throw e; }
    };
    const probe = async () => {
      // A real installed page may already be navigating to the current release
      // while the fixture dispatches this event. Wait for that navigation once,
      // then retry; all release and no-reload-loop assertions still run below.
      try { await page.evaluate(() => window.dispatchEvent(new Event("online"))); }
      catch (error) {
        if (!/Execution context was destroyed|Cannot find context with specified id/i.test(String(error))) throw error;
        await page.waitForFunction(() => window.releaseSetup === true);
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
      }
    };
    const prompt = () => page.waitForFunction(() => !document.querySelector("#update").hidden);
    await begin("/?source=app");
    await current(builds[0]);
    // Test a real, already-controlled service worker on Chromium; Safari's home screen
    // capability is emulated by the installed predicate, not claimed as physical-device coverage.
    if (browserName !== "webkit") await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.evaluate(() => localStorage.setItem("fixture-session", "keep-me"));
    release = builds[1];
    await probe();
    await current(builds[1]);
    await page.waitForFunction(() => !new URL(location.href).searchParams.has("__minglos_update"));
    assert.equal(new URL(page.url()).searchParams.get("source"), "app");
    assert.equal(await page.evaluate(() => localStorage.getItem("fixture-session")), "keep-me");
    console.log("PASS already-open installed home updates automatically; URL and local session preserved");

    await begin("/event/?id=fixture");
    await current(builds[1]);
    await page.locator("#draft").fill("Do not lose this booking draft");
    release = builds[2]; await probe(); await prompt();
    assert.equal(await page.locator("h1").textContent(), builds[1]);
    assert.equal(await page.locator("#draft").inputValue(), "Do not lose this booking draft");
    await page.locator("#apply").click(); await current(builds[2]);
    await page.waitForFunction(() => !new URL(location.href).searchParams.has("__minglos_update"));
    assert.equal(new URL(page.url()).pathname, base + "/event/");
    assert.equal(new URL(page.url()).searchParams.get("id"), "fixture");
    console.log("PASS booking draft is not reloaded; explicit update retains booking route");

    // A stale CDN response cannot cause an automatic reload loop.
    await begin("/?source=app");
    // Safari may reopen the cached home from the previous release. It must
    // refresh even when this same release was already applied on /event/.
    await probe(); await current(builds[2]);
    await page.waitForFunction(() => !new URL(location.href).searchParams.has("__minglos_update"));
    freezeHtml = true; release = builds[3];
    await probe();
    await page.waitForFunction(() => new URL(location.href).searchParams.has("__minglos_update"));
    await prompt();
    const reads = htmlReads;
    await probe(); await page.waitForTimeout(300);
    assert.equal(htmlReads, reads, "no automatic retry loop with stale HTML");
    freezeHtml = false;
    await page.locator("#apply").click(); await current(builds[3]);
    await page.waitForFunction(() => !new URL(location.href).searchParams.has("__minglos_update"));
    console.log("PASS stale CDN response is bounded; user can retry");

    const versionKeys = await page.evaluate(async () => {
      if (!("caches" in window)) return [];
      const names = await caches.keys();
      return (await Promise.all(names.map(async name => (await (await caches.open(name)).keys()).map(r => r.url)))).flat();
    });
    assert.ok(!versionKeys.some(key => key.includes("/app-version.json")), "release checks never enter the service worker cache");
    const ordinary = await browser.newContext(), ordinaryPage = await ordinary.newPage();
    await ordinaryPage.goto(origin + base + "/?browser=1", {waitUntil:"domcontentloaded"});
    await ordinaryPage.waitForFunction(() => window.releaseSetup === true);
    const readsBefore = versionReads;
    await ordinaryPage.evaluate(() => window.dispatchEvent(new Event("online")));
    await ordinaryPage.waitForTimeout(1700);
    assert.equal(versionReads, readsBefore, "ordinary browser does not poll release marker");
    await ordinary.close();
    assert.deepEqual(errors, []);
    await ctx.close();
    console.log("PASS release probe uncached; ordinary browser not polled; no page errors");
  } finally { await browser?.close(); await new Promise(r => site.close(r)); }
})().catch(e => { console.error(e); process.exitCode=1; });
