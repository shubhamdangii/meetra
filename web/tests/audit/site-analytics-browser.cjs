/* Run against the exported build with NEXT_PUBLIC_SITE_ANALYTICS_ENABLED=true. Never contacts live Supabase. */
const fs=require("node:fs"),http=require("node:http"),path=require("node:path");
const {chromium,expect}=require("@playwright/test");
const root=path.resolve(__dirname,"../../out");
(async()=>{
 const server=http.createServer((req,res)=>{const url=decodeURIComponent(new URL(req.url,"http://localhost").pathname);const f=path.resolve(root,"."+url+(url.endsWith("/")?"index.html":""));if(!f.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(f,(e,d)=>{res.writeHead(e?404:200,{"Content-Type":{".html":"text/html",".css":"text/css",".js":"application/javascript",".webp":"image/webp",".png":"image/png",".svg":"image/svg+xml",".woff2":"font/woff2"}[path.extname(f)]||"application/octet-stream"});res.end(e?"Missing":f.endsWith(".html")?d.toString().replaceAll("; upgrade-insecure-requests",""):d)})});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const base="http://127.0.0.1:"+server.address().port;
 const config=process.env.CHROMIUM_MODULE?(await import(process.env.CHROMIUM_MODULE)).default:null;
 const browser=await chromium.launch(config?{executablePath:await config.executablePath(),args:config.args}:{});
 try{
 for(const optout of [false,true]){
  const recorded=[];const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  if(optout)await ctx.addInitScript(()=>Object.defineProperty(navigator,"doNotTrack",{value:"1"}));
  await ctx.routeWebSocket("**/*",s=>s.close());
  await ctx.route("**/*",async route=>{
   const u=new URL(route.request().url());if(u.origin===base)return route.continue();
   if(u.pathname.endsWith("/record_site_metric")){recorded.push(route.request().postDataJSON());return route.fulfill({status:204});}
   return route.fulfill({json:u.pathname.endsWith("/cities")?[{slug:"jaipur",name:"Jaipur",is_live:true}]:[]});
  });
  const page=await ctx.newPage();await page.goto(base+"/?secret=not-analytics",{waitUntil:"domcontentloaded"});
  await expect(page.locator(".city-btn")).toHaveAccessibleName("Jaipur",{timeout:15000});
  if(!optout){
   await expect.poll(()=>recorded.filter(r=>r.p_metric==="page_view").length).toBe(1);
   expect(recorded[0]).toEqual({p_route:"home",p_metric:"page_view",p_milliseconds:null});
   await page.goto(base+"/events/?q=privateSearch");
   await expect.poll(()=>recorded.some(r=>r.p_route==="explore"&&r.p_metric==="page_view")).toBe(true);
   const count=recorded.filter(r=>r.p_metric==="page_view").length;
   await page.goto(base+"/login/");await page.waitForTimeout(1200);
   expect(recorded.filter(r=>r.p_metric==="page_view")).toHaveLength(count);
   for(const rec of recorded)expect(Object.keys(rec).sort()).toEqual(["p_metric","p_milliseconds","p_route"]);
  }else{await page.waitForTimeout(1200);expect(recorded).toHaveLength(0);}
  console.log("PASS",optout?"do-not-track opted out":"coarse page views, no raw paths or identity, private route excluded");
  await ctx.close();
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
