import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
const base = new URL("../../", import.meta.url);
const cssPaths = ["src/app/route-styles/workspaces.css","public/styles.css", "public/mobile.css", "public/spacing-explore.css", "public/mobile-discovery.css","public/your-plans.css","public/customer-ux.css","public/typography.css","public/free-booking.css","src/app/landing-desktop.css","src/components/host/host-studio.css","src/components/pages/admin-premium.css","public/responsive-wrap.css"];
const css = (await Promise.all(cssPaths.map(p => readFile(new URL(p, base), "utf8")))).join("\n");
const labels = ["All meetups","Free booking","Food & cafés","Sports","Games & talk","Nightlife","City outings","Art","Chai","Music","Books","Workshops","Bhajan & Bhakti","Fitness & yoga","Film","Trips","Tech","Dance","Comedy","Networking","Volunteering"];
const buttons = labels.map(l => "<button>"+l+"</button>");
const rowGroups = async (page, selector) => page.locator(selector).evaluateAll(items => {
  const rows = new Map();
  for (const el of items) {
    const y=Math.round(el.getBoundingClientRect().top);
    rows.set(y,(rows.get(y)||0)+1);
  }
  return [...rows.values()];
});
const noHorizontalOverflow = async (page, selector) => {
  assert.equal(await page.locator(selector).evaluate(el=>el.scrollWidth <= el.clientWidth+1),true,selector);
};
const html = (count) => '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><main><div class="landing-below"><div class="wrap"><div class="laptop-discovery"><div class="laptop-search-panel"><div class="laptop-filters" style="--filter-columns:'+Math.ceil(count/Math.ceil(count/6))+'">'+buttons.slice(0,count).join("")+'</div></div></div></div></div><div class="wrap explore"><div class="x-quick-dates x-category-quick">'+buttons.map(b=>b.replace("<button>","<button class=x-quick-date>")).join("")+'</div></div><div class="wrap"><div class="deck-tabs">'+buttons.slice(0,8).map(b=>b.replace("<button>","<button class=pill>")).join("")+'</div></div><section class="your-plans wrap"><div class="yp-actions"><button class="btn">View event</button><button class="btn">Notify me when seats open</button><button class="btn">Remove</button></div><div class="plan-btns"><button class=btn>Add to calendar</button><button class=btn>Confirm attendance</button></div></section><div class="wrap hd"><nav class="hs-tabs" aria-label="Host workspace"><button>Overview</button><button>My events</button><button>Guests</button><button>Help</button></nav><div class="hd-actions"><button class="btn">Create an event</button><button class="btn">Browse event templates</button><button class="btn">Door check-in</button></div></div><div class="wrap"><h2>Come solo and meet new people in your city</h2><p class="hero-sub">Find small group meetups near you and meet people in real life.</p></div></main>';
try {
  const page=await browser.newPage();
  for (const width of [1024,1366,1728]) {
    await page.setViewportSize({width,height:900});
    await page.setContent(html(12));
    for(let count=2;count<=21;count++){
      await page.locator(".laptop-filters").evaluate((element,{count,buttons})=>{
        element.style.setProperty("--filter-columns",String(Math.ceil(count/Math.ceil(count/6))));
        element.innerHTML=buttons.slice(0,count).join("");
      },{count,buttons});
      const rows=await rowGroups(page,".laptop-filters>button");
      assert.equal(rows.reduce((a,b)=>a+b,0),count);
      assert.ok(rows.at(-1)>=Math.ceil(rows[0]/2),`orphan row ${width} ${count}: ${rows}`);
      if(count===12)assert.deepEqual(rows,[6,6]);
      await noHorizontalOverflow(page,".laptop-filters");
    }
  }
  for(const width of [320,390,768,1024,1366,1728]){
    await page.setViewportSize({width,height:900});
    await page.setContent(html(12));
    assert.deepEqual(await rowGroups(page,".x-category-quick>button"),[21]);
    assert.deepEqual(await rowGroups(page,".deck-tabs>button"),[8]);
    assert.deepEqual(await rowGroups(page,".yp-actions>button"),[1,2]);
    assert.deepEqual(await rowGroups(page,".plan-btns>button"),[2]);
    assert.deepEqual(await rowGroups(page,".hd-actions>button"),width<=600?[1,1,1]:[3]);
    assert.deepEqual(await rowGroups(page,".hs-tabs>button"),width<=600?[2,2]:[4]);
    for(const selector of [".yp-actions",".plan-btns",".hd-actions"])await noHorizontalOverflow(page,selector);
    assert.equal(await page.locator("h2").evaluate(el=>getComputedStyle(el).textWrapStyle),"balance");
    assert.equal(await page.locator(".hero-sub").evaluate(el=>getComputedStyle(el).textWrapStyle),"balance");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`page overflow at ${width}`);
    await page.locator(".x-category-quick>button:last-child").focus();
    assert.ok(await page.locator(".x-category-quick").evaluate(el=>el.scrollWidth===el.clientWidth||el.scrollLeft>0));
    console.log("PASS viewport",width);
  }
} finally { await browser.close(); }
