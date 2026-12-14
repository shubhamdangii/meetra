// Local exported UI regression with all external requests intercepted; no live writes.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
const base = "http://localhost:3100/meetra/";
const browser = await chromium.launch();
let checked = 0;
try {
 for (const width of [390,1366]) {
  const ctx = await browser.newContext({viewport:{width,height:850},serviceWorkers:"block"});
  await ctx.routeWebSocket("**/*",socket=>socket.close());
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url());
   return u.hostname==="localhost" ? route.continue() : route.fulfill({json:u.pathname.endsWith("/cities")?[{slug:"ahmedabad",name:"Ahmedabad",is_live:true}]:[]});
  });
  const page=await ctx.newPage();
  let errors=[]; page.on("pageerror",e=>errors.push(e.message));
  for (const path of ["guides/","guides/first-solo-meetup/","guides/find-local-events/","guides/booking-prices-and-cancellations/","guides/meetup-safety/"]) {
   errors=[];
   const response=await page.goto(base+path,{waitUntil:"domcontentloaded"});assert.ok(response?.ok());
   await expect(page.locator("main h1")).toBeVisible();
   assert.equal(await page.locator("main h1").count(),1);
   await page.waitForTimeout(400);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Horizontal overflow: "+path);
   await expect(page.locator('main a[href$="/events/"]').first()).toBeVisible();
   assert.deepEqual(errors,[]);
   checked++; console.log("PASS",width,path);
  }
  await page.locator('main a[href$="/events/"]').first().click();
  await page.waitForURL("**/events/");
  await expect(page.locator("main")).toBeVisible();
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
} finally { await browser.close(); }
console.log("PASS "+checked+" guide page desktop/mobile checks and both Explore CTAs");

/* Isolated production public smoke test. Reads only; no accounts, bookings, payments or messages.
   All unsafe HTTP methods are blocked except the known read-only catalogue verification RPC.
   Runs from a QA-only pull request, never merged or deployed. */
const liveOrigin = "https://minglos.in";
const publicPaths = ["/", "/events/", "/swipe/", "/saved/", "/login/", "/host/", "/hosts/",
 "/hosts/akash-124/", "/merch/", "/merch/come-alone-baby-tee/", "/games/", "/games/first-table/",
 "/game/?id=secret-santa", "/play/", "/santa/", "/past/", "/about/", "/safety/", "/partners/",
 "/guides/", "/guides/first-solo-meetup/", "/guides/find-local-events/",
 "/guides/booking-prices-and-cancellations/", "/guides/meetup-safety/", "/meetups/ahmedabad/",
 "/meetups/ahmedabad/weekend/", "/meetups/delhi/"];
const liveBrowser = await chromium.launch();
const failures = [];
let passed = 0;
async function verify(name, fn) {
  try { await fn(); passed++; console.log("LIVE PASS | "+name); }
  catch (err) { failures.push(name); console.log("LIVE FAIL | "+name+" | "+String(err.message).split("\n")[0].slice(0,220)); }
}
async function liveContext(width) {
  const ctx = await liveBrowser.newContext({viewport:{width,height:850},serviceWorkers:"block"});
  await ctx.routeWebSocket("**/*", socket => socket.close());
  await ctx.route("**/*", route => {
    const r = route.request(), u = new URL(r.url()), method = r.method();
    const readOnlyRpc = u.hostname.endsWith(".supabase.co") &&
      u.pathname === "/rest/v1/rpc/event_catalog_verification";
    return ["GET","HEAD","OPTIONS"].includes(method) || (method==="POST" && readOnlyRpc)
      ? route.continue() : route.abort("blockedbyclient");
  });
  return ctx;
}
async function visit(page, path) {
  const r = await page.goto(liveOrigin+path, {waitUntil:"domcontentloaded",timeout:20000});
  assert.ok(r?.ok(), "HTTP "+r?.status());
  await expect(page.locator("main").first()).toBeVisible({timeout:10000});
  assert.equal(new URL(page.url()).origin,liveOrigin,"Unexpected off-site navigation");
}
async function withPage(ctx, fn) {
  const page=await ctx.newPage();
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  try { await fn(page); assert.deepEqual(errors,[],"Uncaught JS errors"); }
  finally { await page.close(); }
}
try {
  const probe=await liveContext(1366);
  try { await withPage(probe,page=>visit(page,"/")); console.log("LIVE REACHABLE | production homepage"); }
  finally { await probe.close(); }
  for (const width of [390,1366]) {
    const ctx=await liveContext(width);
    for (const path of publicPaths) {
      await verify(width+"px "+path,()=>withPage(ctx,async page=>{
        await visit(page,path);
        await page.waitForTimeout(450);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Horizontal overflow");
      }));
    }
    await verify(width+"px Explore city switch and filters",()=>withPage(ctx,async page=>{
      await visit(page,"/events/?when=weekend");
      const picker=page.locator("header .city-btn");
      await expect(picker).not.toHaveAttribute("aria-label","Choose city",{timeout:25000});
      await picker.click();
      const dialog=page.getByRole("dialog",{name:"Choose your city"});
      const other=dialog.locator('button[data-city]:not([aria-current="true"])').first();
      await expect(other).toBeVisible({timeout:20000});
      const city=await other.getAttribute("data-city");
      await other.click();
      await expect(page).toHaveURL(liveOrigin+"/events/?when=weekend");
      await expect(page.getByRole("heading",{name:/Explore meetups/i})).toBeVisible();
      await picker.click();
      await expect(dialog.locator('button[data-city="'+city+'"]')).toHaveAttribute("aria-current","true");
      await dialog.getByRole("button",{name:"Close city selector"}).click();
    }));
    await verify(width+"px Explore search and map controls",()=>withPage(ctx,async page=>{
      await visit(page,"/events/");
      const search=page.getByRole("searchbox",{name:"Search plans"});
      await expect(search).toBeVisible();
      await search.fill("chai");
      await expect(search).toHaveValue("chai");
      await search.clear();
      await page.getByRole("tab",{name:"Map view"}).click();
      await expect(page.getByRole("tab",{name:"Map view"})).toHaveAttribute("aria-selected","true");
      await page.getByRole("tab",{name:"List view"}).click();
      await expect(page.getByRole("tab",{name:"List view"})).toHaveAttribute("aria-selected","true");
    }));
    await verify(width+"px Google login button present (no sign-in)",()=>withPage(ctx,async page=>{
      await visit(page,"/login/");
      await expect(page.getByRole("button",{name:/Continue with Google/})).toBeVisible();
    }));
    await verify(width+"px merchandise images",()=>withPage(ctx,async page=>{
      await visit(page,"/merch/");
      const imgs=page.locator("main img");
      await expect(imgs.first()).toBeVisible({timeout:20000});
      assert.ok(await imgs.count()>=20,"Expected at least twenty product images");
      for (const img of await imgs.all()) {
        await img.scrollIntoViewIfNeeded();
        await expect.poll(()=>img.evaluate(el=>el.naturalWidth),{timeout:10000}).toBeGreaterThan(0);
      }
    }));
    await verify(width+"px guest profile access gate",()=>withPage(ctx,async page=>{
      await visit(page,"/profile/");
      await expect(page).toHaveURL(/\/login\/?(?:[?#]|$)/,{timeout:20000});
    }));
    await ctx.close();
  }
  const ctx=await liveContext(1366);
  await verify("desktop footer clear of interactive decoration at 1366/1200",()=>withPage(ctx,async page=>{
    await visit(page,"/saved/");
    for(const width of [1366,1200]){
      await page.setViewportSize({width,height:850});
      await expect(page.locator('footer [aria-label="Swing the nimbu-mirchi"]')).toBeAttached();
      assert.ok(await page.evaluate(()=>{
        const decoration=document.querySelector('footer [aria-label="Swing the nimbu-mirchi"]')?.parentElement?.getBoundingClientRect();
        return !!decoration && [...document.querySelectorAll("footer .foot-grid a")].every(el=>{
          const r=el.getBoundingClientRect();
          return !r.width || r.right<=decoration.left || r.left>=decoration.right || r.bottom<=decoration.top || r.top>=decoration.bottom;
        });
      }),"Footer overlap at "+width);
    }
  }));
  await ctx.close();
} finally { await liveBrowser.close(); }
console.log("LIVE SUMMARY | "+passed+" passed, "+failures.length+" failed");
if(failures.length) throw Error(failures.length+" live public checks failed");
