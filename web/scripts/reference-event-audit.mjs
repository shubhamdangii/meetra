// Exact exported app, full official device profiles, native touch and read-only
// synthetic services. No external request is ever allowed through this audit.
import { chromium, webkit, devices, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('out'), prefix='/meetra-staging';
const evidence=resolve(process.env.UI_AUDIT_SCREENSHOT_DIR||'test-results/reference-event');
await mkdir(evidence,{recursive:true});
const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.json':'application/json','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2','.svg':'image/svg+xml','.ico':'image/x-icon'};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    if(!url.pathname.startsWith(prefix+'/'))return res.writeHead(404).end();
    const rel=decodeURIComponent(url.pathname.slice(prefix.length));
    const file=resolve(root,'.'+rel+(rel.endsWith('/')?'index.html':''));
    if(!file.startsWith(root+sep))return res.writeHead(403).end();
    const data=await readFile(file), type=extname(file);
    res.writeHead(200,{'Content-Type':mime[type]||'application/octet-stream'});
    res.end(type==='.html'?data.toString().replaceAll('; upgrade-insecure-requests',''):data);
  }catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port, base=origin+prefix+'/';
const engine=process.env.UI_AUDIT_BROWSER==='webkit'?'webkit':'chromium';
const model=engine==='webkit'?'iPhone 13':'Pixel 7';
let browser;const results=[];
try{
  browser=await (engine==='webkit'?webkit:chromium).launch({headless:process.env.UI_AUDIT_HEADED!=='1'});
  for(const slow of [false,true]){
    const ctx=await browser.newContext({...devices[model],serviceWorkers:'block',reducedMotion:'reduce'});
    try{
      await ctx.addInitScript(()=>localStorage.setItem('mt-browsing-city',JSON.stringify('ahmedabad')));
      await ctx.routeWebSocket('**/*',s=>s.close());
      const plan={id:1985,plan_ref:'ui-reference-1985',city_slug:'ahmedabad',title:'Board Games & Chai',category:'games',status:'approved',is_active:true,starts_on:'2027-01-02',starts_at:'2027-01-02T12:00:00Z',ends_at:'2027-01-02T14:00:00Z',time_label:'5:30 PM',end_label:'7:30 PM',hidden:false,price:0,price_type:'free',seats:10,area:'Riverfront',event_type:'Boards & Chai',verified:true,blurb:'Meet new people over board games and chai. Final details are shared after confirmation.',steps:['Meet the group','Choose a game together','Play and chat'],tags:[]};
      await ctx.route('**/*',async route=>{
        const u=new URL(route.request().url());
        if(u.origin===origin)return route.continue();
        if(!u.pathname.startsWith('/rest/v1/'))return route.abort();
        if(slow)await new Promise(r=>setTimeout(r,1400));
        const endpoint=u.pathname.split('/').pop();
        const tables={cities:[{slug:'ahmedabad',name:'Ahmedabad / Gandhinagar',is_live:true,timezone:'Asia/Kolkata'}],custom_plans:[plan,{...plan,id:1986,plan_ref:'ui-reference-1986',title:'Another table',starts_on:'2027-01-03',starts_at:'2027-01-03T12:00:00Z',ends_at:'2027-01-03T14:00:00Z'}],homepage_theme:{mode:'default',month:null,revision:0},event_catalog_verification:[{plan_ref:plan.plan_ref,ready:true}],plan_counts:[{plan_ref:plan.plan_ref,approved_seats:3,waitlisted:0,interested:0}],event_preview_photos:['IMG_1898.jpg','IMG_1901.jpg','IMG_1902.jpg'].map(name=>({url:base+'images/events/Boards%20%26%20Chai/'+name}))};
        // Unknown writes, including analytics, cannot reach a backend.
        if(route.request().method()!=='GET'&&!u.pathname.includes('/rpc/'))return route.abort();
        return route.fulfill({json:tables[endpoint]??[]});
      });
      const p=await ctx.newPage(), errors=[], consoleMessages=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{
        if(m.type()!=='error')return;
        const message=m.text();consoleMessages.push(message);
        // Safari reports the existing Chromium keyboard-resize viewport hint
        // as unsupported. Retain it in evidence; it is not a runtime failure.
        if(engine==='webkit'&&message==='Viewport argument key "interactive-widget" not recognized and ignored.')return;
        if(!message.includes('net::ERR_FAILED'))errors.push(message);
      });
      await p.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
      await p.goto(base+'event/?id='+plan.plan_ref,{waitUntil:'domcontentloaded'});
      const page=p.locator('[data-simple-event-detail]');
      await expect(page.getByRole('heading',{name:plan.title,exact:true})).toBeVisible({timeout:20000});
      const runtime=await p.evaluate(()=>({width:innerWidth,dpr:devicePixelRatio,ua:navigator.userAgent,touch:navigator.maxTouchPoints,coarse:matchMedia('(pointer:coarse)').matches}));
      assert.equal(runtime.width,devices[model].viewport.width);assert.ok(runtime.dpr>=2&&runtime.coarse);
      assert.match(runtime.ua,engine==='webkit'?/iPhone/:/Android/);
      const collage=page.locator('[class*="referenceCollage"]');
      await expect(collage.getByRole('button',{name:'Open photo',exact:true})).toHaveCount(3);
      await collage.getByRole('button',{name:'Open photo',exact:true}).first().tap();
      const viewer=p.getByRole('dialog',{name:'Photo viewer'});await expect(viewer).toBeVisible();
      await viewer.getByRole('button',{name:'Next photo',exact:true}).tap();
      await viewer.getByRole('button',{name:'Close',exact:true}).tap();
      const tabs=page.getByRole('navigation',{name:'Event information'});
      await tabs.getByRole('button',{name:'The plan',exact:true}).tap();
      await expect(page.locator('#event-details-panel')).toBeHidden();
      await expect(page.locator('#where')).toBeVisible();
      await expect(page.locator('#where')).not.toContainText('Private street address');
      await p.screenshot({path:resolve(evidence,engine+'-'+(slow?'slow':'normal')+'-the-plan.png'),scale:'css'});
      await tabs.getByRole('button',{name:'FAQs',exact:true}).tap();
      await page.locator('#before').getByText('How does my seat get confirmed?',{exact:true}).tap();
      await expect(page.locator('#before')).toContainText('There is no booking fee.');
      await tabs.getByRole('button',{name:'Details',exact:true}).tap();
      await expect(page.locator('#phone-agenda')).toContainText('Choose a game together');
      await expect(page.locator('#book')).toHaveCount(1);
      await expect(page.locator('#book button').filter({hasText:'Log in to request a free seat'})).toBeVisible();
      await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      await p.screenshot({path:resolve(evidence,engine+'-'+(slow?'slow':'normal')+'-event.png'),scale:'css'});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.deepEqual(errors,[]);
      results.push({engine,model,slow,runtime,result:'PASS',consoleErrors:errors,consoleMessages});
      console.log('PASS | '+model+' native touch, collage, tabs, booking and '+(slow?'slow':'normal')+' loading');
    }finally{await ctx.close()}
  }
}finally{
  await writeFile(resolve(evidence,engine+'-results.json'),JSON.stringify(results,null,2));
  await browser?.close();server.close();
}
