const fs=require("node:fs"),http=require("node:http"),path=require("node:path");
const {chromium,webkit,expect,devices}=require("@playwright/test");
const root=path.resolve(__dirname,"../../out");
(async()=>{
 const server=http.createServer((req,res)=>{const url=decodeURIComponent(new URL(req.url,"http://localhost").pathname);const f=path.resolve(root,"."+url+(url.endsWith("/")?"index.html":""));if(!f.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(f,(e,d)=>{res.writeHead(e?404:200,{"Content-Type":{".html":"text/html",".css":"text/css",".js":"application/javascript",".webp":"image/webp",".png":"image/png",".svg":"image/svg+xml",".woff2":"font/woff2"}[path.extname(f)]||"application/octet-stream"});res.end(e?"Missing":f.endsWith(".html")?d.toString().replaceAll("; upgrade-insecure-requests",""):d)})});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port, config=process.env.CHROMIUM_MODULE?(await import(process.env.CHROMIUM_MODULE)).default:null;
 const browser=process.env.WEBKIT_EXECUTABLE?await webkit.launch({executablePath:process.env.WEBKIT_EXECUTABLE}):await chromium.launch(config?{executablePath:await config.executablePath(),args:config.args}:{});
 try{
 for(const width of (process.env.WIDTHS||"710,601,768,820,900,1024,1199,1280,1366,390,320").split(",").map(Number)){
  const ctx=await browser.newContext({...(width<600?devices[process.env.WEBKIT_EXECUTABLE?"iPhone 13":"Pixel 7"]:{}),deviceScaleFactor:1,viewport:{width,height:790},serviceWorkers:"block",reducedMotion:"reduce"});
  await ctx.routeWebSocket("**/*",s=>s.close());
  await ctx.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin===base)return route.continue();const op=u.pathname.split("/").pop();return route.fulfill({json:op==="public_hosts"?[{id:1,name:"Host One",city_slug:"ahmedabad",bio:"A short verified host intro.",photo_url:null,avg_rating:4.8,reviews:3,events:4},{id:2,name:"Host Two",city_slug:"ahmedabad",bio:"",photo_url:null,reviews:0,events:0}]:[]});});
  const page=await ctx.newPage();await page.goto(base+"/",{waitUntil:"domcontentloaded"});
  const footer=page.locator("footer.site-footer");await expect(footer).toBeVisible();
  const hostCard=page.locator(".hosts-band .host-gallery-item .host");
  await expect(hostCard).toHaveCount(2);
  await hostCard.first().scrollIntoViewIfNeeded();
  const hostMetrics=await hostCard.evaluateAll(els=>els.map(e=>({width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height,avatar:e.querySelector(".av").getBoundingClientRect().width,scroll:e.scrollWidth,client:e.clientWidth})));
  if(width<=900||width>=1024){expect(hostMetrics.every(m=>m.avatar<=84&&m.scroll<=m.client+1)).toBe(true);}
  if(width<=900){expect(Math.abs(hostMetrics[0].height-hostMetrics[1].height)).toBeLessThanOrEqual(2);}
  if(process.env.FOOTER_SHOTS)await page.locator(".hosts-band").screenshot({path:process.env.FOOTER_SHOTS+"/hosts-"+width+".png"});
  if(width>=601){
   const grid=footer.locator(".foot-grid");await expect(grid).toBeVisible();
   const cols=await grid.locator("h5").evaluateAll(els=>els.map(e=>({x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,w:e.parentElement.getBoundingClientRect().width,heading:e.scrollWidth,client:e.clientWidth})));
   expect(cols).toHaveLength(4);expect(cols.every(c=>c.heading<=c.client+1&&c.w>100)).toBe(true);
   expect(new Set(cols.map(c=>Math.round(c.y))).size).toBe(width<1200?2:1);
   const broken=await grid.locator("a:not(.logo)").evaluateAll(anchors=>anchors.flatMap(a=>{let bad=[];const walker=document.createTreeWalker(a,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const node=walker.currentNode;for(const m of node.textContent.matchAll(/\S+/g)){if(m[0].includes('@'))continue;const range=document.createRange();range.setStart(node,m.index);range.setEnd(node,m.index+m[0].length);if(range.getClientRects().length>1)bad.push(m[0]);}}return bad;}));
   expect(broken).toEqual([]);
   const email=grid.getByRole("link",{name:"support.minglos@gmail.com",exact:true});await expect(email).toBeVisible();
   expect(await email.evaluate(a=>{const r=document.createRange();r.selectNodeContents(a);const b=r.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&r.getClientRects().length===1})).toBe(true);
   await grid.scrollIntoViewIfNeeded();
   if(process.env.FOOTER_SHOTS)await page.screenshot({path:process.env.FOOTER_SHOTS+"/footer-"+width+".png"});
  }else{
   await expect(footer.locator(".foot-mobile")).toBeVisible();await footer.locator(".foot-mobile").getByText("Minglos",{exact:true}).click();
   const em=footer.locator(".foot-mobile").getByRole("link",{name:"support.minglos@gmail.com",exact:true});await expect(em).toBeVisible();
   expect(await em.evaluate(e=>e.getBoundingClientRect().right<=innerWidth)).toBe(true);
  }
  await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"}));
  await page.waitForTimeout(350);
  await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"}));
  const legal=await footer.locator(".foot-bottom").boundingBox();const nav=page.locator(".tabbar");
  if(await nav.isVisible()){const n=await nav.boundingBox();if(n.y<790){expect(legal.y+legal.height).toBeLessThanOrEqual(n.y+1);expect(n.y-(legal.y+legal.height)).toBeLessThanOrEqual(35);}else{expect(790-(legal.y+legal.height)).toBeLessThanOrEqual(28);}}
  const whiteGap=await footer.evaluate(e=>document.documentElement.scrollHeight-(e.getBoundingClientRect().bottom+scrollY));expect(whiteGap).toBeLessThanOrEqual(2);
  if(process.env.FOOTER_SHOTS)await page.screenshot({path:process.env.FOOTER_SHOTS+"/footer-end-"+width+".png"});
  await ctx.close();console.log("PASS footer",width);
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
