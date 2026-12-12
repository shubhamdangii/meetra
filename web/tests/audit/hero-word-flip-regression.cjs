/* Browser regression for restored word-only swap, current hanging cards, and headline timing. */
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit, devices, expect } = require('@playwright/test');

const root = process.env.CITY_OUT || path.resolve(__dirname, '../../out');
const mime = {'.html':'text/html','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};

async function main() {
  const server = http.createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try { res.writeHead(200, {'Content-Type': mime[path.extname(file)] || 'application/octet-stream'}).end(path.extname(file)==='.html' ? (await fs.readFile(file,'utf8')).replaceAll('; upgrade-insecure-requests','') : await fs.readFile(file)); }
    catch { res.destroy(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    const config = process.env.CHROMIUM_MODULE ? (await import(process.env.CHROMIUM_MODULE)).default : null;
    browser = process.env.WEBKIT_EXECUTABLE ? await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE,headless:true}) : await chromium.launch(config ? {executablePath:await config.executablePath(),args:config.args} : {});
    const start = new Date(Date.now() + 48 * 3600000);
    const events = [
      ['Board Games & Chai', 'games', 'Boards & Chai'], ['Cake Painting', 'art', 'Cake Painting'],
      ['Book Swap', 'books', 'Book Swap'], ['Pottery & Chai', 'workshops', 'Pottery & Chai'],
    ].map(([title,category,event_type], index) => ({
      title, category, event_type, id:index+1, plan_ref:'hero-fixture-'+index, city_slug:'ahmedabad', area:'Test area',
      starts_on:start.toISOString().slice(0,10), starts_at:start.toISOString(), ends_at:new Date(+start + 3600000).toISOString(),
      time_label:'5 PM', end_label:'6 PM', price:0, price_type:'free', status:'approved', is_active:true, seats:12,
    }));

    for (const width of (process.env.WIDTHS||"320,390,430,768,1024,1366").split(",").map(Number)) {
      const context = await browser.newContext({...(process.env.WEBKIT_EXECUTABLE && width<800 ? devices[width===768?"iPad (gen 7)":width<=375?"iPhone SE (3rd gen)":"iPhone 13"] : {}),viewport:{width,height:900},isMobile:width<800,hasTouch:width<800,serviceWorkers:"block",deviceScaleFactor:1});
      await context.routeWebSocket("**/*", socket=>socket.close());
      await context.route("**/*", async route=>{
        const url=new URL(route.request().url());
        if(url.origin===base)return route.continue();
        const operation=url.pathname.split("/").pop();
        const data=operation==="cities"?[{slug:"ahmedabad",name:"Ahmedabad/Gandhinagar",is_live:true}]:operation==="custom_plans"?events:operation==="event_catalog_verification"?events.map(e=>({plan_ref:e.plan_ref,ready:true,completed:false})):[];
        return route.fulfill({json:data});
      });
      const page=await context.newPage();
      const errors=[];page.on("pageerror",e=>errors.push(e.message));
      await page.goto(base+"/",{waitUntil:"domcontentloaded"});
      const hero=page.locator(".swap-hero"), headline=hero.locator("h1");
      await expect(hero.locator(".swap-art .pol")).toHaveCount(4);
      await expect(page.locator(".city-btn")).toHaveAccessibleName("Ahmedabad/Gandhinagar",{timeout:15000});
      const snapshot=()=>headline.evaluate(el=>{
        const rect=el.getBoundingClientRect(), sub=el.closest(".swap-text").querySelector(".hero-sub").getBoundingClientRect();
        const visible=[...el.querySelectorAll("a")].filter(e=>getComputedStyle(e).visibility==="visible" && +getComputedStyle(e).opacity>0);
        const fixed=[...el.querySelectorAll(".swap-fixed")].map(x=>[x.textContent,getComputedStyle(x).transform]);
        const from=el.querySelector(".swap-from").getBoundingClientRect(), to=el.querySelector(".swap-to").getBoundingClientRect();
        const [swap,forWord]=[...el.querySelectorAll(".swap-fixed")].map(e=>e.getBoundingClientRect());
        const ornament=el.parentElement.querySelector("button")?.getBoundingClientRect();
        const intersects=(a,b)=>a&&b&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
        const overlap=intersects(swap,from)||intersects(forWord,to)||intersects(from,to)||intersects(from,ornament)||intersects(to,ornament);
        const words=[...el.querySelectorAll(".swap-word-enter")];
        const flipping=words.some(w=>w.getAnimations().some(a=>a.playState==="running")&&getComputedStyle(w).transform!=="none");
        return {flipping,overlap,text:el.innerText.trim(),gap:sub.top-rect.bottom,visible:visible.length,fixed,overflow:document.documentElement.scrollWidth,headingTransform:getComputedStyle(el).transform};
      });
      let previous=(await snapshot()).text, changed=[];
      for(let i=0;i<85&&changed.length<3;i++){
        await page.waitForTimeout(100);
        const s=await snapshot();
        if(s.text!==previous){changed.push({time:Date.now(),...s});previous=s.text;}
      }
      console.log("TIMING",width,changed.map((s,i)=>({text:s.text,delta:i?s.time-changed[i-1].time:0,gap:s.gap})));
      expect(changed.length).toBe(3);
      expect(changed.some(s=>s.flipping)).toBe(true);
      await expect(hero.locator(".swap-word-enter").first()).toHaveCSS("animation-duration","0.42s");
      expect(changed.some(s=>s.text.includes("Board Games & Chai"))).toBe(true);
      expect(changed.some(s=>s.text.includes("Cake Painting"))).toBe(true);
      for(let i=1;i<changed.length;i++){
        expect(changed[i].time-changed[i-1].time).toBeGreaterThanOrEqual(1550);
        expect(changed[i].time-changed[i-1].time).toBeLessThanOrEqual(2550);
      }
      for(const s of changed){
        expect(s.fixed).toEqual([["swap","none"],["for","none"]]);
        expect(s.visible).toBe(1);expect(s.overlap).toBeFalsy();expect(s.headingTransform).toBe("none");
        expect(s.overflow).toBeLessThanOrEqual(width+1);
        if(width<800)expect(s.gap).toBeLessThanOrEqual(30);
      }
      await page.waitForTimeout(450);
      if(process.env.SWAP_SHOTS)await hero.screenshot({path:process.env.SWAP_SHOTS+"/swap-"+width+".png"});
      await hero.getByRole("button",{name:"Pause headline animation"}).click();
      const paused=(await snapshot()).text;await page.waitForTimeout(2250);expect((await snapshot()).text).toBe(paused);
      await hero.getByRole("button",{name:"Resume headline animation"}).click();
      await expect(hero.getByRole("button",{name:"Pause headline animation"})).toBeVisible();
      await expect.poll(async()=>(await snapshot()).text,{timeout:6000,intervals:[100]}).not.toBe(paused);
      if(width===390) {
        await page.keyboard.press("Tab");
        await headline.locator("a").focus();
        await expect.poll(()=>headline.locator("a").evaluate(el=>el.matches(":focus-visible"))).toBe(true);
        const held=(await snapshot()).text;
        await page.waitForTimeout(2250);expect((await snapshot()).text).toBe(held);
        await hero.getByRole("button",{name:"Pause headline animation"}).focus();
        await expect.poll(async()=>(await snapshot()).text,{timeout:6000,intervals:[100]}).not.toBe(held);
      }
      await page.emulateMedia({reducedMotion:"reduce"});
      await expect(hero.getByRole("button",{name:"Play headline animation"})).toBeVisible();
      await expect(hero.locator(".swap-word-enter").first()).toHaveCSS("animation-name","none");
      const still=(await snapshot()).text;await page.waitForTimeout(2250);expect((await snapshot()).text).toBe(still);
      await hero.getByRole("button",{name:"Play headline animation"}).click();
      await expect(hero.getByRole("button",{name:"Pause headline animation"})).toBeVisible();
      await expect.poll(async()=>(await snapshot()).text,{timeout:6000,intervals:[100]}).not.toBe(still);
      await expect(hero.locator(".swap-word-enter").first()).toHaveCSS("animation-duration","0.42s");
      await expect(hero.locator(".swap-word-enter").first()).not.toHaveCSS("animation-name","none");
      if(process.env.SWAP_SHOTS && width===390) {
        await page.waitForTimeout(450);
        await hero.screenshot({path:process.env.SWAP_SHOTS+"/swap-reduced-motion-play-390.png"});
      }
      expect(errors).toEqual([]);console.log("PASS",width,"2-second flip, single phrase, compact gap, pause, reduced motion");await context.close();
    }
    for(const count of [0,1]){
      const context=await browser.newContext({...(process.env.WEBKIT_EXECUTABLE ? devices["iPhone 13"] : {}),viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
      await context.routeWebSocket("**/*",socket=>socket.close());
      await context.route("**/*",route=>{
        const url=new URL(route.request().url());if(url.origin===base)return route.continue();
        const operation=url.pathname.split("/").pop(),selected=events.slice(0,count);
        return route.fulfill({json:operation==="cities"?[{slug:"ahmedabad",name:"Ahmedabad/Gandhinagar",is_live:true}]:operation==="custom_plans"?selected:operation==="event_catalog_verification"?selected.map(e=>({plan_ref:e.plan_ref,ready:true,completed:false})):[]});
      });
      const page=await context.newPage();await page.goto(base+"/",{waitUntil:"domcontentloaded"});
      const title=page.locator(".swap-hero h1");
      if(count){
        await expect(title.getByRole("link",{name:"Board Games & Chai.",exact:true})).toBeVisible({timeout:7000});
        await expect(title.getByRole("link",{name:"a table of new friends.",exact:true})).toBeVisible({timeout:3500});
      }else{
        await expect(title.getByRole("link",{name:"board games and chai.",exact:true})).toBeVisible({timeout:5000});
        await expect(title.getByRole("link",{name:"a table of new friends.",exact:true})).toBeVisible({timeout:3500});
      }
      console.log("PASS",count,"city events fallback");await context.close();
    }
    const reduceAtLoad=await browser.newContext({...(process.env.WEBKIT_EXECUTABLE?devices["iPhone 13"]:{}),viewport:{width:390,height:844},reducedMotion:"reduce",serviceWorkers:"block"});
    await reduceAtLoad.routeWebSocket("**/*",socket=>socket.close());
    await reduceAtLoad.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.fulfill({json:[]}));
    const reducePage=await reduceAtLoad.newPage();await reducePage.goto(base+"/",{waitUntil:"domcontentloaded"});
    const initialHero=reducePage.locator(".swap-hero"), initialTitle=initialHero.locator("h1");
    await expect(initialHero.getByRole("button",{name:"Play headline animation"})).toBeVisible();
    const initial=await initialTitle.innerText();await reducePage.waitForTimeout(2250);expect(await initialTitle.innerText()).toBe(initial);
    await initialHero.getByRole("button",{name:"Play headline animation"}).click();
    await expect.poll(()=>initialTitle.innerText(),{timeout:6000,intervals:[100]}).not.toBe(initial);
    await expect(initialHero.locator(".swap-word-enter").first()).toHaveCSS("animation-duration","0.42s");
    console.log("PASS Reduce Motion enabled before first load, explicit Play");await reduceAtLoad.close();
    const noScripts=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844},serviceWorkers:"block"});
    const staticPage=await noScripts.newPage();await staticPage.goto(base+"/",{waitUntil:"domcontentloaded"});
    await expect(staticPage.locator(".swap-hero h1")).toContainText("a table of new friends.");
    await noScripts.close();
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
