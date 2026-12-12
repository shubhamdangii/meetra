const fs=require("node:fs"),http=require("node:http"),path=require("node:path");
const {chromium,webkit,expect,devices}=require("@playwright/test");
const root=process.env.CITY_OUT || path.resolve(__dirname,"../../out");
(async()=>{
 const server=http.createServer((req,res)=>{const url=decodeURIComponent(new URL(req.url,"http://localhost").pathname);const f=path.resolve(root,"."+url+(url.endsWith("/")?"index.html":""));if(!f.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(f,(e,d)=>{res.writeHead(e?404:200,{"Content-Type":{".html":"text/html",".css":"text/css",".js":"application/javascript",".webp":"image/webp",".png":"image/png",".svg":"image/svg+xml",".woff2":"font/woff2"}[path.extname(f)]||"application/octet-stream"});res.end(e?"Missing":f.endsWith(".html")?d.toString().replaceAll("; upgrade-insecure-requests",""):d)})});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port;
 const config=process.env.CHROMIUM_MODULE?(await import(process.env.CHROMIUM_MODULE)).default:null;
 const browser=process.env.HOST_WEBKIT?await webkit.launch():await chromium.launch(config?{executablePath:await config.executablePath(),args:config.args}:{});
 try{
 const cities=["Ahmedabad/Gandhinagar","Bhilwara","Jaipur","Delhi","Mumbai"].map((name,i)=>({slug:["ahmedabad","bhilwara","jaipur","delhi","mumbai"][i],name,is_live:true,is_new:i===4,image_url:"/images/landing/book-swap.webp",latitude:24,longitude:75}));
 for(const width of [320,390,430,1280]){
  const ctx=await browser.newContext({...(width<800?(process.env.HOST_WEBKIT?devices["iPhone 13"]:devices["Pixel 7"]):{}),deviceScaleFactor:1,viewport:{width,height:width===320?568:844},serviceWorkers:"block",reducedMotion:"reduce"});
  await ctx.routeWebSocket("**/*",s=>s.close());
  await ctx.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin===base)return route.continue();return route.fulfill({json:u.pathname.endsWith("/cities")?cities:[]});});
  await ctx.addInitScript(()=>localStorage.setItem("mt-city",JSON.stringify("bhilwara")));
  const page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));await page.goto(base+"/",{waitUntil:"domcontentloaded"});
  await expect(page.locator(".city-btn")).toHaveAccessibleName("Bhilwara",{timeout:20000});
  await page.locator(".city-btn").click();const dialog=page.getByRole("dialog",{name:"Choose your city"});
  await expect(dialog).toBeVisible();
  const close=dialog.getByRole("button",{name:"Close city selector"});
  const closeBox=await close.boundingBox();
  const title=await dialog.locator("h2, .city-picker-head > b").boundingBox();
  expect(closeBox.x).toBeGreaterThanOrEqual(title.x+title.width-1);
  expect(closeBox.width).toBeGreaterThanOrEqual(40);
  expect(await dialog.evaluate(el=>el.parentElement.parentElement===document.body)).toBe(true);
  const cards=dialog.locator(".mg-city-list button, .city-picker-list button");await expect(cards).toHaveCount(5);
  const boxes=await cards.evaluateAll(els=>els.map(e=>({y:e.getBoundingClientRect().y,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,name:e.querySelector(".mg-city-name, .city-card-name").textContent,clip:e.querySelector(".mg-city-name, .city-card-name").scrollHeight>e.querySelector(".mg-city-name, .city-card-name").clientHeight+1})));
  expect(new Set(boxes.map(b=>Math.round(b.w))).size).toBe(1);expect(new Set(boxes.map(b=>Math.round(b.h))).size).toBe(1);
  for(let i=2;i<boxes.length;i++)expect(boxes[i].y).toBeGreaterThanOrEqual(boxes[i-2].y+boxes[i-2].h+3);
  expect(boxes.find(b=>b.name.replaceAll(" ","")==="Ahmedabad/Gandhinagar").clip).toBe(false);
  const db=await dialog.boundingBox();expect(db.x).toBeGreaterThanOrEqual(0);expect(db.x+db.width).toBeLessThanOrEqual(width+1);
  await expect.poll(()=>cards.locator("img").evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0))).toBe(true);
  expect(await cards.locator("img").evaluateAll(imgs=>imgs.filter(i=>i.src.includes("/images/cities/")).length)).toBe(5);
  if(process.env.CITY_SHOTS)await page.screenshot({path:process.env.CITY_SHOTS+"/city-selector-"+width+".png"});
  expect(await page.evaluate(()=>document.body.style.overflow)).toBe("hidden");
  await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0);
  await expect(page.locator(".city-btn")).toBeFocused();
  expect(await page.evaluate(()=>document.body.style.overflow)).toBe("");
  await page.locator(".city-btn").click();await expect(dialog).toBeVisible();
  await dialog.getByRole("searchbox",{name:"Search city"}).fill("Ahmedabad");await expect(cards).toHaveCount(1);
  await cards.first().click();await expect(page.locator(".city-btn")).toHaveAccessibleName("Ahmedabad/Gandhinagar");
  await page.locator(".city-btn").click();await expect(dialog).toBeVisible();
  const selected=dialog.locator('[aria-current="true"]');await expect(selected).toContainText("Ahmedabad / Gandhinagar");
  const fit=await selected.evaluate(e=>{const name=e.querySelector(".mg-city-name").getBoundingClientRect(), check=e.querySelector(".mg-city-check").getBoundingClientRect(), copy=e.querySelector(".mg-city-copy").getBoundingClientRect();return name.right<=check.left+1&&name.bottom<=copy.bottom+1;});expect(fit).toBe(true);
  if(process.env.CITY_SHOTS&&width===390)await page.screenshot({path:process.env.CITY_SHOTS+"/city-selector-long-name.png"});
  await dialog.getByRole("button",{name:"Close city selector"}).click();await expect(dialog).toHaveCount(0);
  await page.locator(".city-btn").click();await expect(dialog).toBeVisible();await page.locator(".mg-city-overlay").click({position:{x:2,y:2}});await expect(dialog).toHaveCount(0);expect(errors).toEqual([]);
  console.log("PASS",width,"equal cards, long city name, search and selection",boxes[0].w,boxes[0].h);
  await ctx.close();
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
