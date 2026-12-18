// Local exported UI regression with all external requests intercepted; no live writes.
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
const base = "http://localhost:3100/meetra/";
const browser = await chromium.launch(process.env.HOST_CHROMIUM_PATH ? {executablePath:process.env.HOST_CHROMIUM_PATH} : {});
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
