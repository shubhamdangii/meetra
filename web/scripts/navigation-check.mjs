import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch();
const root = "http://localhost:3100/meetra";
try {
 for (const width of [390,1366]) {
  const ctx = await browser.newContext({viewport:{width,height:740},serviceWorkers:"block"});
  await ctx.route("**/*",r=>r.request().url().startsWith(root+"/") ? r.continue() : r.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(9000);
  await page.goto(root+"/guides/");
  const nav = page.locator(width<600 ? ".tabbar" : ".nav-links");
  const down = async () => {
    await page.evaluate(()=>window.scrollTo({top:document.body.scrollHeight,behavior:"instant"}));
    await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(100);
    await page.evaluate(()=>{
      window.samples = new Set();
      window.onscroll = ()=>{ if(scrollY>2) window.samples.add(scrollY); };
    });
  };
  const top = async () => expect.poll(()=>page.evaluate(()=>scrollY)).toBeLessThan(2);
  const plans = nav.locator('a[href$="/saved/"]');
  await expect(plans).toBeVisible();
  await down();
  await plans.click();
  await page.waitForURL("**/saved/");
  await top();
  expect(await page.evaluate(()=>window.samples.size)).toBeGreaterThan(2);
  await down();
  await plans.click();
  await top();
  expect(await page.evaluate(()=>window.samples.size)).toBeGreaterThan(2);
  await page.emulateMedia({reducedMotion:"reduce"});
  await down();
  await plans.click();
  await top();
  expect(await page.evaluate(()=>window.samples.size)).toBeLessThan(2);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.goto(root+"/game/?id=first-table");
  await page.getByRole("button",{name:/start playing/i}).click();
  const games=page.getByRole("link",{name:/all games/i}).first();
  await games.click();
  await page.getByRole("button",{name:"Keep playing"}).click();
  await expect(page.getByRole("button",{name:"Keep playing"})).toHaveCount(0);
  await games.click();
  await page.getByRole("button",{name:"Exit game",exact:true}).click();
  await page.waitForURL("**/games/");
  await top();
  console.log("Navigation and single game exit passed",width);
  await ctx.close();
 }
} finally {await browser.close();}

await import("./layout-survey.mjs");
