// Run only against the isolated review export; never against a live service.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const root = path.resolve(process.env.UI_REVIEW_EXPORT || path.join(__dirname, "../../out"));
const mime = { ".html":"text/html", ".css":"text/css", ".js":"application/javascript", ".woff2":"font/woff2", ".webp":"image/webp", ".png":"image/png", ".svg":"image/svg+xml", ".txt":"text/plain", ".json":"application/json" };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  let file = path.resolve(root, "." + decodeURIComponent(url.pathname).replace(/^\/meetra(?:-staging)?(?=\/|$)/, ""));
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  assert.ok(fs.existsSync(path.join(root, "ui-preview/index.html")), "Build the isolated review route first.");
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const base = origin + "/meetra/";
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args:["--no-sandbox"] });
  try {
    for (const width of [320, 390, 768, 1366]) {
      const context = await browser.newContext({ viewport:{width, height:900}, reducedMotion:"reduce", serviceWorkers:"block" });
      await context.route("**/*", route => {
        const target = route.request().url();
        if (target.startsWith(origin + "/") || target.startsWith("data:")) return route.continue();
        if (target.includes(".supabase.co/")) return route.fulfill({status:200, contentType:"application/json", headers:{"access-control-allow-origin":"*"}, body:"[]"});
        return route.abort();
      });
      const page = await context.newPage();
      const failures = [];
      page.on("pageerror", e => failures.push(e.message));
      page.on("response", r => { if(r.url().startsWith(origin) && r.status() >= 400) failures.push(r.status() + " " + r.url()); });
      try {
        await page.goto(base + "about/");
        await page.evaluate(() => document.fonts.ready);
        const about = page.locator('[class*="About_page"], [class*="About-module"][class*="page"]');
        assert.ok(await about.evaluate(e => e.scrollWidth <= e.clientWidth+1), "About Us must not overflow");
        const faq = page.locator("details").filter({hasText:"Priority by profile"});
        await faq.locator("summary").click();
        assert.ok(await faq.evaluate(e=>e.open));
        await faq.locator("summary").click();
        assert.ok(!(await faq.evaluate(e=>e.open)));
        await page.goto(base + "ui-preview/");
        await page.evaluate(() => document.fonts.ready);
        const sheet=page.locator('[class*="ticketSheet"]');
        assert.equal(await sheet.evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(" ").length), width>=900?2:1);
        const cards=page.locator("article");
        assert.equal(await cards.count(),4);
        const full=await cards.first().innerText();
        assert.ok(full.includes("Today, 8 PM · ₹999 · M3M 65th Avenue"));
        assert.ok(full.includes("Also 13 and 20 Jan"));
        assert.ok(full.includes("Group forming · Planned for 16"));
        assert.ok(!(await cards.last().innerText()).includes("Planned for"));
        assert.ok(!full.includes("Sports") && !(await cards.nth(1).innerText()).includes("Conversation"), "No redundant category");
        assert.ok(await cards.evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)), "Ticket must not overflow");
        const mark=page.locator('[role="img"][class*="MinglosUiPreview"]');
        assert.equal(await mark.count(),1);
        assert.equal(await mark.locator('[class*="wordmarkSlot"]').evaluate(e=>getComputedStyle(e).animationName),"none");
        const detail=page.locator('[class*="eventPreview"]');
        assert.equal(await detail.getByRole("heading",{name:"What's included"}).count(),1);
        const eventFaq=detail.locator("details").first();
        await eventFaq.locator("summary").click();
        assert.ok(await eventFaq.evaluate(e=>e.open));
        await eventFaq.locator("summary").click();
        assert.ok(!(await eventFaq.evaluate(e=>e.open)));
        if(width===390){
          await page.emulateMedia({reducedMotion:"no-preference"});
          const spriteLoaded=await mark.evaluate(async e=>{
            const css=getComputedStyle(e.querySelector('[class*="wordmarkElement"]')).backgroundImage;
            const image=new Image();image.src=css.slice(5,-2);await image.decode();return image.naturalWidth===288;
          });
          assert.ok(spriteLoaded,"3D icon sprite must load");
          for(const [i,time] of [1300,2350,3400,4450].entries()){
            const symbols=await mark.evaluate((e,t)=>{for(const a of e.getAnimations({subtree:true})){a.pause();a.currentTime=t;}return Array.from(e.querySelectorAll('[class*="wordmarkElement"]')).map(x=>Number(getComputedStyle(x).opacity));},time);
            assert.ok(symbols[i]>.9, "Expected activity pop-in "+(i+1));
          }
          const closed=await mark.evaluate(e=>{for(const a of e.getAnimations({subtree:true}))a.currentTime=9400;return parseFloat(getComputedStyle(e.querySelector('[class*="wordmarkSlot"]')).width);});
          assert.equal(closed,0, "Wordmark must close");
        }
        assert.deepEqual(failures, []);
        console.log(`PASS ${width}px: About Us FAQ and overflow, ticket data and layout, reduced motion`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); server.close(); }
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
