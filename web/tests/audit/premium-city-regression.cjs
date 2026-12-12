const fs=require("node:fs"),http=require("node:http"),path=require("node:path");
const {chromium,webkit,expect,devices}=require("@playwright/test");
const root=path.resolve(__dirname,"../../out");
(async()=>{
 const server=http.createServer((req,res)=>{const url=decodeURIComponent(new URL(req.url,"http://localhost").pathname);const f=path.resolve(root,"."+url+(url.endsWith("/")?"index.html":""));if(!f.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(f,(e,d)=>{res.writeHead(e?404:200,{"Content-Type":{".html":"text/html",".css":"text/css",".js":"application/javascript",".webp":"image/webp",".png":"image/png",".svg":"image/svg+xml",".woff2":"font/woff2"}[path.extname(f)]||"application/octet-stream"});res.end(e?"Missing":f.endsWith(".html")?d.toString().replaceAll("; upgrade-insecure-requests",""):d)})});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port;
 const config=process.env.CHROMIUM_MODULE?(await import(process.env.CHROMIUM_MODULE)).default:null;
 const browser=process.env.HOST_WEBKIT?await webkit.launch():await chromium.launch(config?{executablePath:await config.executablePath(),args:config.args}:{});
 try{
 const cities=["Ahmedabad/Gandhinagar","Bhilwara","Jaipur","Delhi","Mumbai"].map((name,i)=>({slug:["ahmedabad","bhilwara","jaipur","delhi","mumbai"][i],name,is_live:true,is_new:i===4,image_url:"/images/landing/book-swap.webp",latitude:24,longitude:75}));
 for(const width of [320,390,430,1280]){
  const ctx=await browser.newContext({...(process.env.HOST_WEBKIT&&width<800?devices["iPhone 13"]:{}),viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce"});
  await ctx.routeWebSocket("**/*",s=>s.close());
  await ctx.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin===base)return route.continue();return route.fulfill({json:u.pathname.endsWith("/cities")?cities:[]});});
  await ctx.addInitScript(()=>localStorage.setItem("mt-city",JSON.stringify("bhilwara")));
  const page=await ctx.newPage();await page.goto(base+"/",{waitUntil:"domcontentloaded"});
  await expect(page.locator(".city-btn")).toHaveAccessibleName("Bhilwara",{timeout:20000});
  await page.locator(".city-btn").click();const dialog=page.getByRole("dialog",{name:"Choose your city"});
  await expect(dialog).toBeVisible();const cards=dialog.locator(".city-picker-list button");await expect(cards).toHaveCount(5);
  const boxes=await cards.evaluateAll(els=>els.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,name:e.querySelector(".city-card-name").textContent,clip:e.querySelector(".city-card-name").scrollHeight>e.querySelector(".city-card-name").clientHeight+1})));
  expect(new Set(boxes.map(b=>Math.round(b.w))).size).toBe(1);expect(new Set(boxes.map(b=>Math.round(b.h))).size).toBe(1);
  expect(boxes.find(b=>b.name==="Ahmedabad/Gandhinagar").clip).toBe(false);
  const db=await dialog.boundingBox();expect(db.x).toBeGreaterThanOrEqual(0);expect(db.x+db.width).toBeLessThanOrEqual(width+1);
  if(process.env.CITY_SHOTS&&width===390)await dialog.screenshot({path:process.env.CITY_SHOTS+"/city-selector.png"});
  await dialog.getByRole("searchbox",{name:"Search city"}).fill("Ahmedabad");await expect(cards).toHaveCount(1);
  await cards.first().click();await expect(page.locator(".city-btn")).toHaveAccessibleName("Ahmedabad/Gandhinagar");
  console.log("PASS",width,"equal cards, long city name, search and selection",boxes[0].w,boxes[0].h);
  await ctx.close();
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
