import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch(process.env.HOST_CHROMIUM_PATH ? {executablePath:process.env.HOST_CHROMIUM_PATH} : {});
const root = "http://localhost:3100"+(process.env.QA_BASE_PATH === "/meetra-staging" ? "/meetra-staging" : "/meetra");
try {
 for (const width of [390,1366]) {
  const ctx = await browser.newContext({viewport:{width,height:740},serviceWorkers:"block"});
  // A failed catalogue is a different state from a successful empty search.
  let offline = true;
  await ctx.routeWebSocket("**/*", socket => socket.close());
  await ctx.route("**/*",r=>{
    const url = new URL(r.request().url());
    if(url.href.startsWith(root+"/")) return r.continue();
    if(url.pathname.startsWith("/rest/v1/")){
      if(offline) return r.fulfill({status:400,json:{message:"Catalogue unavailable"}});
      return r.fulfill({json:url.pathname.endsWith("/cities") ? [{slug:"jaipur",name:"Jaipur",is_live:true}] : []});
    }
    return r.abort();
  });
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
  await page.goto(root+"/events/?q=zz-no-match-9832&when=tomorrow");
  await expect(page.locator("#explore-error")).toContainText("Plans couldn’t load");
  await expect(page.locator("#explore-empty-title")).toHaveCount(0);
  await expect(page.locator("#explore-search")).toHaveValue("zz-no-match-9832");
  offline = false;
  await page.getByRole("button",{name:"Retry",exact:true}).click();
  await expect(page).toHaveURL(/when=tomorrow/);
  await expect(page.locator("#explore-empty-title")).toContainText(/No meetups match|No upcoming meetups/);
  await page.getByRole("button",{name:"Browse all dates",exact:true}).click();
  await expect(page).not.toHaveURL(/when=/);
  await expect(page.locator("#explore-search")).toHaveValue("zz-no-match-9832");
  await page.locator("#explore-search").fill("");
  await expect(page).not.toHaveURL(/q=/);
  if(width>600){
   const more=page.locator(".more-nav button");
   await more.click();
   await page.getByRole("menuitem",{name:/Party games/}).click();
   await page.waitForURL("**/games/");
   await more.click();
   await page.getByRole("menuitem",{name:/Party games/}).click();
   await expect(more).toHaveAttribute("aria-expanded","false");
  }
  console.log("Explore recovery and navigation passed",width);
  await ctx.close();
 }
} finally {await browser.close();}

await import("./layout-survey.mjs");
