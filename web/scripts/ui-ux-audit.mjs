// Read-only smoke test of a locally served export. Never submit a booking/account form.
import { chromium, webkit, expect, devices } from '@playwright/test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import isolation from '../tests/regression/mobile-isolation.test.cjs';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { runSimpleCustomerChecks } from './simple-customer-checks.mjs';
// Optional disposable server for CI: serve the exact exported staging files.
let server;
let base = process.env.UI_AUDIT_BASE || 'http://localhost:3100/meetra-staging/';
if(process.env.UI_AUDIT_SERVE==='1'){
  const root=resolve(process.env.UI_AUDIT_EXPORT || 'out');
  const prefix=process.env.NEXT_PUBLIC_BASE_PATH??'/meetra-staging';
  const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.txt':'text/plain','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.woff2':'font/woff2','.ico':'image/x-icon'};
  server=createServer(async(req,res)=>{
    try{
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if(!pathname.startsWith(prefix+'/'))return res.writeHead(404).end();
      const relative=pathname.slice(prefix.length);
      const file=resolve(root,'.'+relative+(relative.endsWith('/')?'index.html':''));
      if(!file.startsWith(root+sep))return res.writeHead(403).end();
      const data=await readFile(file);
      const type=extname(file);
      res.writeHead(200,{'Content-Type':mime[type]||'application/octet-stream'});
      res.end(type==='.html'?data.toString().replaceAll('; upgrade-insecure-requests',''):data);
    }catch{res.writeHead(404).end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  base='http://127.0.0.1:'+server.address().port+prefix+'/';
}
const u = new URL(base);
if (!['localhost','127.0.0.1'].includes(u.hostname)) throw Error('UI audit must run against a local export');
const landingOnly = process.argv.includes('--landing-only');
const safari = process.env.UI_AUDIT_BROWSER === 'webkit';
const browser = await (safari ? webkit : chromium).launch({...(!safari && process.env.UI_AUDIT_WINDOWS_DPI === '1' ? {args:['--force-device-scale-factor=1']} : {}),headless:process.env.UI_AUDIT_HEADED !== '1',...(!safari && process.env.HOST_CHROMIUM_PATH ? {executablePath:process.env.HOST_CHROMIUM_PATH} : {})}).catch(error=>{server?.close();throw error;});
const local = u.pathname === '/meetra/';
const failures = [];
async function check(label, fn) {
  if(process.env.UI_AUDIT_CHECK && !label.includes(process.env.UI_AUDIT_CHECK)) return;
  try { await fn(); console.log('PASS | '+label); }
  catch(e) { failures.push(label); console.log('FAIL | '+label+' | '+String(e.message).slice(0,480)); }
}
async function open(ctx, path, errors) {
  const page = await ctx.newPage(); if(errors)page.on('pageerror',e=>errors.push(e.message)); const target = new URL(path, base);
  assert.ok(target.href.startsWith(base));
  const response=await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:30000});
  assert.ok(response?.ok(), 'Page unavailable: '+path);
  return page;
}
async function context(width, mock = local, hasTouch = false, deviceScaleFactor = 1, landing = false, device) {
  const ctx=await browser.newContext({...(device || {hasTouch,deviceScaleFactor,viewport:{width,height:850}}),serviceWorkers:'block',reducedMotion:'reduce'});
  if(landing) await ctx.addInitScript(city=>localStorage.setItem('mt-browsing-city',JSON.stringify(city)), landing==='event-special'?'bhilwara':'ahmedabad');
  if(landing==='schedule'||landing==='polish') await ctx.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
  if (mock) await ctx.routeWebSocket('**/*', socket=>socket.close());
  await ctx.route('**/*',r=>{
    const url=new URL(r.request().url());
    if (mock && url.origin !== u.origin) {
      if (!url.pathname.startsWith('/rest/v1/')) return r.abort();
      const endpoint = url.pathname.split('/').pop();
      const start = new Date(Date.now()+2*86400000).toISOString();
      const sample = {
        cities:[{slug:'ahmedabad',name:'Ahmedabad / Gandhinagar',is_live:true,timezone:'Asia/Kolkata'}],
        homepage_theme:{mode:'default',month:null,revision:0},
        custom_plans:[{id:985,title:'Board Games & Chai',plan_ref:'ui-audit-demo',city_slug:'ahmedabad',
          category:'other',status:'approved',is_active:true,starts_on:start.slice(0,10),starts_at:start,
          ends_at:new Date(Date.parse(start)+7200000).toISOString(),hidden:false,price:0,seats:10,
          area:'Riverfront',price_type:'free',time_label:'5:30 PM',end_label:'7:30 PM',capacity:10,
          starts_time:'17:30',steps:[],tags:[]}],
      };
      if(landing==='error' && endpoint==='custom_plans') return r.fulfill({status:503,json:{message:'Synthetic catalogue failure'}});
      if(landing){
        const city = (slug,name) => ({slug,name,is_live:true,timezone:'Asia/Kolkata'});
        sample.cities = [city('ahmedabad','Ahmedabad / Gandhinagar'),city('jaipur','Jaipur'),city('delhi','Delhi'),city('bhilwara','Bhilwara')];
        if(landing==='polish') sample.cities.push(city('mumbai','Mumbai'));
        const plan = (id,city_slug,title,day,category='games') => {
          const date = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date((['schedule','explore','event-detail','event-special','plans'].includes(landing)?Date.parse('2026-12-30T05:30:00Z'):Date.now())+day*86400000));
          return {...sample.custom_plans[0],id,plan_ref:'ui-audit-demo-'+id,city_slug,title,category,starts_on:date,
            starts_at:date+'T12:00:00Z',ends_at:date+'T14:00:00Z',event_type:'Boards & Chai'};
        };
        sample.custom_plans=[
          plan(985,'ahmedabad','Board Games & Chai',2),plan(986,'ahmedabad','Riverfront Run',6,'sports'),plan(987,'ahmedabad','Later Dinner',7,'food'),
          plan(988,'ahmedabad','QA TEST ONLY',2),plan(989,'ahmedabad','Finished Meetup',-1),
          plan(990,'jaipur','Jaipur Games',2),plan(991,'jaipur','Jaipur Dinner',8,'food'),plan(992,'jaipur','Jaipur Walk',9),plan(993,'jaipur','Jaipur Chai',10),
          plan(994,'bhilwara','Bhilwara Games',2),
        ];
        if(landing==='five-fan'){
          const types=['Bowling Bash','Techies Unwind','Boards & Chai','Acoustic Jam','Cake Painting','Book Swap'];
          sample.custom_plans=types.map((event_type,i)=>({...plan(2000+i,'ahmedabad','Meetup '+(i+1),i+1),event_type}));
        }
        if(landing==='explore'){
          sample.custom_plans=[
            {...plan(985,'ahmedabad','Board Games & Chai',0),tags:['Come Alone Club']},
            {...plan(1005,'ahmedabad','Board Games & Chai',9),tags:['Come Alone Club']},
            {...plan(1000,'ahmedabad','Tomorrow dinner',1,'food'),price:499,price_type:'per person',area:'Bodakdev',audience:'women'},
            ...Array.from({length:7},(_,i)=>plan(1100+i,'ahmedabad','City plan '+(i+2),i+2,'sports')),
            plan(1200,'jaipur','Jaipur meetup',1),plan(1201,'ahmedabad','Already ended',-1),
          ];
        }
        if(landing==='polish'){
          const archived=sample.custom_plans.find(p=>p.id===989);
          sample.custom_plans.push(plan(995,'ahmedabad','Previous Chai Meetup',-3),plan(996,'jaipur','Previous Jaipur Meetup',-3),plan(997,'ahmedabad','Staging audit 1797178216068 hostless',-3),plan(999,'ahmedabad','STAGING FOUR ROLE TEST A',-4),plan(1006,'ahmedabad','Staging practice · Board Games',-5),{...plan(1007,'ahmedabad','Back-to-Back Draw',-5),area:'juygftd'});
          const cover=new URL('images/recaps/shaam-mastani-past/1.webp',base).href;
          const second=new URL('images/recaps/shaam-mastani-past/2.webp',base).href;
          sample.photo_diaries=[{...archived,photos:2,cover,first_at:archived.starts_at,last_at:archived.ends_at}];
          sample.event_photos=[{id:1,url:cover,taken_at:archived.starts_at,caption:'QA fixture photo'},{id:2,url:second,taken_at:archived.ends_at,caption:'QA fixture photo'}];
          if(endpoint==='custom_plans'&&url.searchParams.get('plan_ref')?.startsWith('eq.')) return r.fulfill({json:sample.custom_plans.filter(p=>'eq.'+p.plan_ref===url.searchParams.get('plan_ref'))});
        }
        if(landing==='details'){
          sample.custom_plans=[
            {...plan(985,'ahmedabad','Board Games & Chai',2),blurb:'Meet new people over a table game.',host_id:12,host_name:'Fixture Host',verified:true},
            {...plan(986,'ahmedabad','Long Evening Creative Workshop and Social Meetup',3,'art'),blurb:'Make a colorful keepsake with the group, then enjoy a relaxed conversation.',host_id:13,host_name:'Fixture Artist',verified:true,price:499,price_type:'per person',seats:8,audience:'women',area:'Central Arts District'}
          ];
          sample.plan_counts=[{plan_ref:'ui-audit-demo-985',approved_seats:3,waitlisted:0,interested:0,skipped:0},{plan_ref:'ui-audit-demo-986',approved_seats:8,waitlisted:0,interested:0,skipped:0}];
        }
        if(landing==='event-detail'){
          const free = {...plan(985,'ahmedabad','Board Games & Chai',2),host_id:12,host_name:'Fixture Host',verified:true,
            blurb:'Meet new people over a table game. We start with simple introductions and beginner-friendly games, then rotate through tables at an easy pace. Bring your curiosity, enjoy the conversation, and get to know the rest of the group. Everyone can join at their own pace. Ask the host if you need help. Final details are shared after confirmation.',
            steps:['Meet your host','Introduce yourself','Learn a beginner-friendly game','Play the first round','Swap tables','Try a different game','Enjoy chai','Play another round','Meet another guest','Wrap up together']};
          sample.custom_plans=[
            free,{...free,...plan(1005,'ahmedabad','Board Games & Chai',6),host_id:12,host_name:'Fixture Host',verified:true},
            {...plan(986,'ahmedabad','Long Evening Creative Workshop and Social Meetup',3,'art'),blurb:'Make a colorful keepsake with the group.',verified:true,price:499,price_type:'per person',seats:8,audience:'women',area:'Central Arts District'},
            {...plan(987,'ahmedabad','Registration closed meetup',0),booking_closes_at:'2026-12-30T01:00:00Z',verified:true,blurb:'A meetup with a closed request window.'}
          ];
          sample.host_profiles=[{id:12,name:'Fixture Host',bio:'A friendly host for the group.',photo_url:null}];
          sample.plan_counts=sample.custom_plans.map(plan=>({plan_ref:plan.plan_ref,approved_seats:plan.id===986?8:plan.id===985?3:0,waitlisted:0,interested:0,skipped:0}));
        }
        if(landing==='plans'){
          const planFor=(id,title,day,extra={})=>({...plan(id,'ahmedabad',title,day),host_id:12,host_name:'Fixture Host',verified:true,blurb:'Meet people over a relaxed activity.',...extra});
          sample.custom_plans=[
            planFor(985,'Confirmed boards and chai',2),
            planFor(986,'Paid pottery workshop',3,{price:499,price_type:'per person'}),
            planFor(987,'Awaiting coffee meetup',4),
            planFor(988,'Waitlisted art night',5),
            planFor(989,'Past attended meetup',-2),
            planFor(990,'Cancelled dinner',3),
            planFor(991,'Declined picnic',4),
            planFor(992,'Saved creative workshop',6,{price:299,price_type:'per person'}),
            planFor(993,'Complimentary creator meetup',5,{price:999,price_type:'per person'}),
            planFor(994,'Refunded closed meetup',-2,{price:299,price_type:'per person'}),
          ];
          sample.host_profiles=[{id:12,name:'Fixture Host',bio:'A friendly meetup host.',photo_url:null}];
          sample.event_catalog_verification=sample.custom_plans.map(p=>({plan_ref:p.plan_ref,ready:true,completed:p.id===989||p.id===994}));
          sample.plan_counts=sample.custom_plans.map(p=>({plan_ref:p.plan_ref,approved_seats:p.id===992?3:0,waitlisted:0,interested:0,skipped:0}));
        }
        if(landing==='event-special'){
          const ref=process.env.UI_AUDIT_SPECIAL_REF||(local?'x1139-bhilwara-20261226':'x1221-bhilwara-20261226');
          sample.custom_plans=[{...plan(1221,'bhilwara','BollyTech · Party Night',2),plan_ref:ref,price:999,price_type:'per person',verified:true,seats:12,blurb:'Party night',image_url:'/images/events/bollytech-bhilwara-20261226/cover.webp'}];
          sample.plan_counts=[{plan_ref:ref,approved_seats:0,waitlisted:0,interested:0,skipped:0}];
        }
        if(landing==='schedule'){
          const earlier=plan(998,'ahmedabad','Morning meetup',0);
          const ended=plan(999,'ahmedabad','Already ended today',0);
          sample.custom_plans=[
            plan(1002,'ahmedabad','Outside week',7),plan(1001,'ahmedabad','Board Games & Chai',6),plan(1005,'ahmedabad','Board Games & Chai',8),
            plan(985,'ahmedabad','Board Games & Chai',0),plan(1000,'ahmedabad','Tomorrow dinner',1,'food'),
            {...earlier,starts_at:earlier.starts_on+'T08:00:00Z',ends_at:earlier.starts_on+'T09:00:00Z',time_label:'1:30 PM'},
            {...ended,starts_at:ended.starts_on+'T01:00:00Z',ends_at:ended.starts_on+'T02:00:00Z'},
            plan(1003,'ahmedabad','QA TEST ONLY',0),plan(1004,'jaipur','Jaipur meetup',2)
          ];
          sample.plan_counts=[{plan_ref:'ui-audit-demo-985',approved_seats:3,waitlisted:0,interested:0,skipped:0}];
        }
      }
      if((landing==='event-detail'||landing==='event-special')&&endpoint==='plan_counts'&&r.request().method()==='POST'){
        const refs=r.request().postDataJSON()?.p_refs;
        if(Array.isArray(refs))return r.fulfill({json:(sample.plan_counts??[]).filter(x=>refs.includes(x.plan_ref))});
      }
      return r.fulfill({json:sample[endpoint]??[]});
    }
    return ['minglos.in','www.minglos.in'].includes(url.hostname) || (url.hostname.endsWith('.supabase.co') && url.origin!=='https://xzpujadspyhrtassekkd.supabase.co') ? r.abort() : r.continue();
  });
  return ctx;
}
try {
 await check('Mobile modernization CSS source boundary', async()=>isolation.assertSourceIsolation());
 await check('Phone deck loading has an in-flow placeholder (source regression)', async()=>{
   const css=await readFile('src/app/mobile-modern.css','utf8');
   assert.match(css,/#main #deck > \.deck-skel\s*\{[^}]*position:\s*(?:relative|static)/s,'Catalogue loading must not use the global absolute-positioned deck skeleton');
 });

 for (const width of [320,360,390,412,430,767,768,1024,1366,1440]) await check('Mobile modernization isolation at '+width+'px',async()=>{
   const ctx=await context(width,true,width<1024,1,'schedule');
   try{
     const p=await open(ctx,'');
     await p.evaluate(()=>document.fonts.ready);
     await isolation.assertViewportIsolation(p,width);
     await p.close();
   }finally{await ctx.close()}
 });
 // Hold the catalogue response to prove a pending placeholder stays inside its section.
 for(const width of [320,390,430]) await check('Phone five-card fan and slow catalogue at '+width+'px',async()=>{
   const ctx=await context(width,true,true,1,'five-fan');
   let release;const gate=new Promise(r=>{release=r});
   try{
     await ctx.route('**/rest/v1/custom_plans*',async route=>{await gate;await route.fallback()});
     const page=await open(ctx,'');
     const deck=page.locator('#main #deck'),loading=deck.locator(':scope > .deck-skel');
     // Suspense can replace a hidden fallback during hydration. Measure the
     // visible, connected placeholder atomically, and require exactly one.
     let pending;
     await expect.poll(async()=>{
       pending=await deck.evaluate(el=>{
         const d=el.getBoundingClientRect(),heading=el.querySelector('.feed-heading')?.getBoundingClientRect();
         const visible=[...el.querySelectorAll(':scope > .deck-skel')].filter(node=>{
           const b=node.getBoundingClientRect(),style=getComputedStyle(node);
           return node.isConnected&&node.getClientRects().length>0&&b.width>0&&b.height>0&&style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0;
         });
         const b=visible[0]?.getBoundingClientRect();
         return {count:visible.length,position:visible[0]&&getComputedStyle(visible[0]).position,
           inside:!!(b&&heading&&b.top>=heading.bottom-1&&b.bottom<=d.bottom+1),height:d.height};
       });
       return {count:pending.count,position:pending.position,inside:pending.inside};
     },{message:'Exactly one visible in-flow catalogue placeholder must remain inside its section'}).toEqual({count:1,position:'relative',inside:true});
     const label=loading.locator('.deck-loading-label:visible');
     await expect(label).toHaveText('Loading plans…');
     await expect(label).toBeVisible();
     await expect.poll(()=>label.evaluate(el=>{
       const r=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect(),range=document.createRange();
       range.selectNodeContents(el);const text=range.getBoundingClientRect();
       return {inFlow:getComputedStyle(el).position==='static',
         inside:parent.left>=-1&&parent.right<=innerWidth+1&&r.left>=parent.left-1&&r.right<=parent.right+1&&r.left>=0&&r.right<=innerWidth,
         centered:Math.abs((r.left+r.right-parent.left-parent.right)/2)<2,
         textFits:text.left>=r.left-1&&text.right<=r.right+1&&text.left>=0&&text.right<=innerWidth+1};
     }),{message:'Loading label and its parent must remain fully in viewport during hydration at '+width+'px'}).toEqual({inFlow:true,inside:true,centered:true,textFits:true});
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await page.screenshot({fullPage:true,animations:'disabled',path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/catalogue-loading-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
     release();
     const rail=deck.getByRole('region',{name:'Upcoming events'});
     await expect(rail).toHaveAttribute('data-ready','',{timeout:20000});
     await expect(loading).toHaveCount(0);
     assert.equal(await deck.locator('.landing-carousel-dots button').count(),6);
     assert.equal(await rail.locator('.circular-carousel__photo').evaluateAll(imgs=>new Set(imgs.map(img=>img.getAttribute('src'))).size),6,'Fixture covers must be distinct');
     await rail.scrollIntoViewIfNeeded();
     const visibleCards=()=>rail.evaluate(root=>{
       const box=root.getBoundingClientRect(),seen=new Set();
       // Sample the rendered paint order, not merely the number of slides in the DOM.
       for(let x=box.left+3;x<box.right-3;x+=3){
         const slide=document.elementFromPoint(x,box.top+box.height*.55)?.closest('[data-cc-index]');
         if(slide&&root.contains(slide)&&parseFloat(getComputedStyle(slide).opacity)>.5)seen.add(slide.dataset.ccIndex);
       }
       return seen.size;
     });
     await expect.poll(visibleCards).toBeGreaterThanOrEqual(5);
     const readyHeight=await deck.evaluate(el=>el.getBoundingClientRect().height);
     const jump=Math.abs(readyHeight-pending.height);
     console.log('CATALOGUE HEIGHT '+JSON.stringify({width,pending:pending.height,ready:readyHeight,delta:jump}));
     assert.ok(jump<80,'Catalogue loading causes a large vertical jump: '+width+'px, pending='+pending.height.toFixed(1)+', ready='+readyHeight.toFixed(1)+', delta='+jump.toFixed(1));
     await deck.getByRole('button',{name:'Next plan'}).click();
     await expect(deck.locator('.landing-carousel-dots [aria-current=true]')).toHaveAttribute('aria-label',/Meetup 2/);
     await expect.poll(visibleCards).toBeGreaterThanOrEqual(5);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await page.screenshot({fullPage:true,animations:'disabled',path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/five-fan-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
     await page.close();
   }finally{release();await ctx.close()}
 });
 for(const width of [390,768,1366]) await check('City index and listing responsive at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'schedule');
   try{
     const p=await open(ctx,'meetups/');
     await expect(p.getByRole('heading',{name:'Meetups by city'})).toBeVisible();
     const cityGrid=p.locator('[class*="cityGrid"]');
     await expect(cityGrid).toHaveCSS('display','grid');
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
     const jaipur=cityGrid.getByRole('button',{name:/Jaipur/}).or(cityGrid.getByRole('link',{name:/Jaipur/}));
     await expect(jaipur).toBeVisible({timeout:20000});
     await expect(cityGrid.getByText('Delhi',{exact:true})).toBeVisible();
     await expect(cityGrid.getByText('No scheduled events yet').first()).toBeVisible();
     await jaipur.click();
     await expect(p.locator('main h1')).toBeVisible();
     await expect(p.locator('header .city-btn')).toHaveAttribute('title','Jaipur',{timeout:20000});
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.locator('#main').screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/city-listing-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
     // City picker and directory share the same runtime city catalogue.
     await p.goto(base,{waitUntil:'domcontentloaded'});
     const cityButton=p.locator('header .city-btn');
     // A rendered SSR button is not yet a hydrated picker; the resolved city is the readiness signal.
     await expect(cityButton).toHaveAttribute('title',/Ahmedabad/,{timeout:20000});
     await cityButton.click();
     const dialog=p.getByRole('dialog',{name:'Choose your city'});
     await expect(dialog).toBeVisible();
     // City picker now deliberately uses the same blue action at every width.
     await expect(dialog.locator('.mg-city-done')).toHaveCSS('background-color','rgb(35, 74, 133)');
     await dialog.getByRole('searchbox',{name:'Search city'}).fill('Jaipur');
     await expect(dialog.locator('.mg-city-card')).toHaveCount(1);
     await dialog.locator('.mg-city-card[data-city="jaipur"]').click();
     await expect(dialog).toBeHidden();
     await expect(cityButton).toHaveAttribute('title','Jaipur');
     await expect(p.locator('footer.site-footer').getByRole('link',{name:'City guides',exact:true})).toHaveAttribute('href',/\/meetups\/$/);
     // The fixture seeds the city on each document load, so verify the persisted manual choice directly.
     await expect.poll(()=>p.evaluate(()=>JSON.parse(localStorage.getItem('mt-browsing-city')??'null'))).toBe('jaipur');
     await p.close();
   }finally{await ctx.close()}
 });
 // Ticket content uses only real catalogue fields, and controls remain in place.
 for(const width of [320,390,430,768,1024,1366]) await check('Complete ticket information at '+width+'px',async()=>{
   const ctx=await context(width,true,width<1024,1,'details');
   await ctx.addInitScript(()=>localStorage.setItem('mt-saved',JSON.stringify(['ui-audit-demo-985','ui-audit-demo-986'])));
   try {
     const p=await open(ctx,'');
     const home=p.locator('[data-ticket-card="week"]').filter({hasText:'Long Evening Creative Workshop'});
     await expect(home).toBeVisible({timeout:20000});
     const free=p.locator('[data-ticket-card="week"]').filter({hasText:'Board Games & Chai'});
     await expect(home.locator('[data-week-mobile-meta]')).toBeVisible();
     await expect(home.locator('[data-week-mobile-meta]')).toContainText(/5:30 pm · ₹499 · Central Arts District/);
     await expect(home.locator('[data-week-mobile-status]')).toContainText('Join the waitlist');
     await expect(free.locator('[data-week-mobile-status]')).toHaveText('Group forming · 10 spots total');
     await expect(free.locator('[data-week-mobile-meta]')).toContainText('Free booking');
     for(const card of [home,free]){
       for(const selector of ['[data-plan-time]','[data-plan-host]','[data-plan-description]','[data-plan-price]','[data-plan-place]','[data-ticket-date]','.week-event-status']) await expect(card.locator(selector)).toBeHidden();
       for(const selector of ['.week-event-title','[data-week-mobile-meta]','[data-week-mobile-status]']){
         const line=card.locator(selector);
         await expect(line).toBeVisible();
         const style=await line.evaluate(e=>({ws:getComputedStyle(e).whiteSpace,h:e.getBoundingClientRect().height,line:parseFloat(getComputedStyle(e).lineHeight),padding:parseFloat(getComputedStyle(e).paddingTop)+parseFloat(getComputedStyle(e).paddingBottom)}));
         assert.equal(style.ws,'nowrap');
         assert.ok(style.h<=style.line+style.padding+2,'Card detail wraps: '+selector);
       }
     }

     await expect(home.locator('[data-ticket-date]')).toHaveAttribute('datetime',/^\d{4}-\d{2}-\d{2}$/);
     for(const card of [home,free]){
       const g=await card.evaluate(e=>({overflow:e.scrollWidth>e.clientWidth+1,h:e.getBoundingClientRect().height}));
       assert.equal(g.overflow,false,'Homepage ticket clipped');
       assert.ok(g.h<=108,'Compact homepage ticket is oversized: '+g.h);
     }
     if(process.env.UI_AUDIT_SCREENSHOT_DIR){await home.scrollIntoViewIfNeeded();await home.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/detailed-home-'+(safari?'webkit':'chromium')+'-'+width+'.png'});}
     const ex=await open(ctx,'events/');
     const paid=ex.locator('[data-program-ticket]').filter({hasText:'Long Evening Creative Workshop'});
     await expect(paid).toBeVisible({timeout:20000});
     for(const label of ['5:30 PM','Central Arts District','Full · join the waitlist']) await expect(paid).toContainText(label);
     // Compact Explore cards defer complete details and saving to the event page.
     await expect(paid.locator('.save-btn')).toHaveCount(0);
     await expect(paid.locator('.card-link')).toBeVisible();
     assert.ok(await paid.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Explore ticket clipped');
     // Phone cards intentionally grow for long titles/venues instead of truncating them.
     // Keep a firm compact size budget and verify the important visible text fits.
     const paidGeometry=await paid.evaluate(card=>{
       const cardRect=card.getBoundingClientRect();
       const rows=[...card.querySelectorAll('.event-card-heading h3,.event-card-heading .when,.card-place,.cf-price,.card-stats')].filter(e=>e.getBoundingClientRect().height>0);
       return {height:cardRect.height,width:cardRect.width,bodyWidth:card.querySelector('.card-body').getBoundingClientRect().width,clipped:rows.filter(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1).map(e=>e.textContent),rows:rows.map(e=>({text:e.textContent,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))};
     });
     assert.ok(paidGeometry.height<=(width<768?180:125),'Explore ticket is oversized: '+JSON.stringify(paidGeometry));
     if(width<768) assert.deepEqual(paidGeometry.clipped,[],'Long phone ticket information is clipped');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR){await paid.scrollIntoViewIfNeeded();await paid.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/detailed-explore-'+(safari?'webkit':'chromium')+'-'+width+'.png'});}
     await paid.locator('.card-link').click();
     await expect(ex.locator('h1')).toContainText('Long Evening Creative Workshop');
     for(const label of ['5:30 PM','7:30 PM','Central Arts District','Fixture Artist','Women only','₹499','Make a colorful keepsake']) await expect(ex.locator('#main')).toContainText(label);
     const savedControl=ex.getByRole('navigation',{name:'Breadcrumb'}).locator('..').getByRole('button',{name:'Remove from saved',exact:true});
     await expect(savedControl).toBeVisible(); await expect(savedControl).toHaveAttribute('aria-pressed','true');
     const plans=await open(ctx,'saved/');
     const savedTab=plans.getByRole('button',{name:/^Saved\s+\d+$/});
     await expect(savedTab).toBeVisible({timeout:20000});
     await savedTab.click();
     await expect(savedTab).toHaveAttribute('aria-pressed','true');
     const row=plans.locator('[data-plan-ticket="member"]').filter({hasText:'Long Evening Creative Workshop'});
     await expect(row).toBeVisible({timeout:20000});
     for(const label of ['5:30 PM – 7:30 PM','Central Arts District','Fixture Artist','Women only','₹499','Saved','Full · join the waitlist']) await expect(row).toContainText(label);
     await expect(row.locator('[data-ticket-date]')).toBeVisible();
     assert.ok(await row.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Saved ticket clipped');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR){await row.scrollIntoViewIfNeeded();await row.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/detailed-saved-'+(safari?'webkit':'chromium')+'-'+width+'.png'});}
     await p.close();await ex.close();await plans.close();
   }finally{await ctx.close();}
 });
 // Reference-inspired navigation: phone-only, no changes to wider or special-role layouts.
 for (const width of [320,360,390,412,430,767,768,1024,1366,1440]) await check('Compact navigation responsive at '+width+'px',async()=>{
   const phone=width<768,ctx=await context(width,true,width<=1024,1,'schedule');
   try {
     const p=await open(ctx,'');
     const header=p.locator('header.site-header'),nav=p.getByRole('navigation',{name:'Main (mobile)'});
     const logo=header.getByRole('link',{name:/minglos home/i}),city=header.locator('.city-btn');
     const login=header.getByRole('link',{name:'Log in or sign up'});
     await expect(login).toBeVisible({timeout:15000});
     if(!phone) {
       await expect(header.getByRole('navigation',{name:'Main',exact:true})).toBeVisible();
       await expect(header.locator('.nav-links')).toHaveCSS('display','flex');
       await expect(p.locator('.mg-floating-menu')).toBeHidden();
       if(process.env.UI_AUDIT_SCREENSHOT_DIR) await header.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/protected-header-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
       if(width===768) {
         await expect(nav.getByRole('link')).toHaveCount(5);
         for(const link of await nav.getByRole('link').all()) await expect(link).toBeVisible();
       } else {
         const routes=[['Home',''],['Explore meetups','events'],['Discover','swipe'],['Games','games'],['Past experiences','past'],['Become an IRL Host','host'],['Help & safety','safety'],['Contact support','contact']];
         const checkDesktopMenu=async page=>{
           const trigger=page.locator('header.site-header').getByRole('button',{name:'More',exact:true});
           await trigger.click();
           const dropdown=page.getByRole('menu',{name:'More navigation'});
           await expect(dropdown.getByRole('menuitem')).toHaveCount(routes.length);
           for(const [label,route] of routes){
             const item=dropdown.getByRole('menuitem',{name:label,exact:true});
             await expect(item).toHaveAttribute('href',new RegExp(route?'/'+route+'/$':'/$'));
           }
           const bounds=await dropdown.boundingBox();
           assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=width+1&&bounds.y+bounds.height<=850,'Desktop menu is contained in viewport');
           await page.keyboard.press('Escape');
           await expect(trigger).toBeFocused();
           await expect(trigger).toHaveAttribute('aria-expanded','false');
         };
         await checkDesktopMenu(p);
         if(width===1366){const detail=await open(ctx,'saved/');await checkDesktopMenu(detail);await detail.close();}
       }
       return;
     }
     const menu=nav.getByRole('button',{name:'Menu',exact:true});
     await expect(header.getByRole('navigation',{name:'Main',exact:true})).toBeHidden();
     await expect(menu).toBeVisible();
     await expect(nav.getByRole('link')).toHaveCount(1);
     const plans=nav.getByRole('link',{name:'Your plans',exact:true});
     await expect(plans).toBeVisible();
     const [c,l,a,n,m,h]=await Promise.all([city,logo,login,plans,menu,header].map(e=>e.boundingBox()));
     assert.ok(c&&l&&a&&n&&m&&h,'All controls have rendered bounds');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/phone-navigation-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
     assert.ok(c.x+c.width<=l.x+1&&l.x+l.width<=a.x+1,'Header overlap: '+JSON.stringify({c,l,a}));
     assert.ok(Math.abs(l.x+l.width/2-width/2)<2,'Wordmark center');
     assert.ok([c,l,a,n,m].every(r=>r.height>=44&&r.width>=44),'44px touch targets '+JSON.stringify({city:c,logo:l,account:a,plans:n,menu:m}));
     assert.ok(h.height<=86,'Compact header exceeds 86px: '+h.height);
     assert.ok(await city.evaluate(e=>[...e.querySelectorAll('.city-part')].every(part=>part.getBoundingClientRect().height<=22)),'City names must not break mid-word');
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Phone overflow');
     await expect(header).toHaveCSS('background-image',/linear-gradient/);
     await city.tap();
     const cities=p.getByRole('dialog',{name:'Choose your city'});
     await expect(cities).toBeVisible();
     await cities.getByRole('button',{name:/Close city selector/}).click();
     await expect(cities).toHaveCount(0);
     await menu.tap();
     const dialog=p.getByRole('dialog',{name:'More',exact:true});
     await expect(dialog).toBeVisible();
     await expect(p.locator('.mg-floating-menu-overlay')).toHaveCSS('backdrop-filter','none');
     await expect(menu).toHaveAttribute('aria-expanded','true');
     await expect(dialog.getByRole('button',{name:'Close menu'})).toBeFocused();
     const b=await dialog.boundingBox();
     assert.ok(b&&b.x>=0&&b.y>=0&&b.x+b.width<=width+1&&b.y+b.height<850,'Menu is contained in viewport');
     const routes=[['Home',''],['Explore meetups','events'],['Discover','swipe'],['Games','games'],['Past experiences','past'],['Become an IRL Host','host'],['Help & safety','safety'],['Contact support','contact']];
     await expect(dialog.getByRole('link')).toHaveCount(routes.length);
     for(const [label,path] of routes){
       await expect(dialog.getByRole('link',{name:label,exact:true})).toHaveAttribute('href',new RegExp(path?'/'+path+'/$':'/$'));
     }
     await expect(dialog.getByRole('link',{name:'Contact support',exact:true})).toBeInViewport();
     await p.keyboard.press('Shift+Tab');
     assert.ok(await dialog.evaluate(e=>e.contains(document.activeElement)),'Menu focus escaped');
     await p.keyboard.press('Escape');
     await expect(menu).toBeFocused();
     await expect(menu).toHaveAttribute('aria-expanded','false');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/phone-navigation-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
     await menu.tap();
     await expect(dialog).toBeVisible();
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/phone-menu-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
     if(width===390) {
       // Real link navigation, no app data mutations.
       await dialog.getByRole('link',{name:'Contact support',exact:true}).click();
       await expect(p).toHaveURL(/\/contact\/$/);
       await expect(dialog).toHaveCount(0);
       assert.equal(await p.evaluate(()=>document.documentElement.style.overflow),'');
       await menu.click();
       await expect(dialog).toBeVisible();
       await dialog.getByRole('link',{name:'Home',exact:true}).click();
       await expect(p).toHaveURL(base);
       await expect(dialog).toHaveCount(0);
       await menu.click();
       await expect(dialog).toBeVisible();
       await dialog.getByRole('link',{name:'Explore meetups',exact:true}).click();
       await expect(p).toHaveURL(/\/events\/$/);
       await expect(header).toHaveCSS('background-image',/linear-gradient/);
       await expect(p.locator('nav.mg-compact-tabs')).toHaveCSS('background-color','rgb(248, 251, 255)');
       await expect(p.getByRole('dialog',{name:'More',exact:true})).toHaveCount(0);
       await p.getByRole('navigation',{name:'Main (mobile)'}).getByRole('link',{name:'Your plans',exact:true}).click();
       await expect(p).toHaveURL(/\/saved\/$/);
       const activePlans=p.getByRole('navigation',{name:'Main (mobile)'}).getByRole('link',{name:'Your plans',exact:true});
       await expect(activePlans).toHaveAttribute('aria-current','page');
       await expect(activePlans).toHaveCSS('background-color','rgb(220, 236, 255)');
       await expect(activePlans).toHaveCSS('color','rgb(23, 63, 114)');
       await p.getByRole('button',{name:'Menu',exact:true}).click();
       await expect(p.getByRole('dialog',{name:'More',exact:true})).toBeVisible();
       await p.setViewportSize({width:768,height:850});
       await expect(p.getByRole('dialog',{name:'More',exact:true})).toHaveCount(0);
       await expect(p.locator('.mg-floating-menu')).toBeHidden();
     } else {
       await p.locator('.mg-floating-menu-overlay').click({position:{x:3,y:3}});
       await expect(dialog).toHaveCount(0);
       await expect(menu).toBeFocused();
     }
   } finally {await ctx.close()}
 });
 // Local browser fixtures only: no real accounts, no external network or app mutations.
 for(const variant of ['member-no-photo','member-with-photo','member-incomplete','active-host','team','confirmed-pass']) await check('Compact navigation signed-in '+variant,async()=>{
   const ctx=await context(390,true,true,1,'schedule');
   const uid='10000000-0000-4000-8000-000000000001';
   const user={id:uid,email:'nav-fixture@example.invalid',aud:'authenticated',role:'authenticated',created_at:'2024-01-01T00:00:00Z',app_metadata:{provider:'email'},user_metadata:{full_name:'Navigation Member'}};
   const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
   const exp=Math.floor(Date.now()/1000)+3600;
   const session={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:uid,role:'authenticated',aud:'authenticated',exp,aal:'aal2',session_id:uid})+'.fixture',refresh_token:'mock-navigation',expires_in:3600,expires_at:exp,token_type:'bearer',user};
   const me={id:uid,display_name:'Navigation Member',city_slug:'ahmedabad',avatar_url:variant==='member-with-photo'?new URL('images/brand/compact.webp',base).href:null,profile_score:variant==='member-incomplete'?15:72,role:'member',is_host:variant==='active-host',profile_complete:variant!=='member-incomplete',phone_verified:true,email_verified:true};
   await ctx.addInitScript(({session,uid})=>{
     for(const project of ['localfixture','fixtureqa','xzpujadspyhrtassekkd']) localStorage.setItem('sb-'+project+'-auth-token',JSON.stringify(session));
     localStorage.setItem('mt-setup-skip-'+uid,String(Date.now()+3600000));
     localStorage.setItem('minglos-notify-dismissed:'+uid,'1');
   },{session,uid});
   await ctx.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());
     if(!url.hostname.endsWith('.supabase.co'))return r.fallback();
     const headers={'Access-Control-Allow-Origin':u.origin,'Access-Control-Allow-Headers':req.headers()['access-control-request-headers']||'*','Access-Control-Allow-Methods':'GET,POST,HEAD,OPTIONS'};
     if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
     const endpoint=url.pathname.split('/').pop();
     const fixture={me,plan_requests:variant==='confirmed-pass'?[{id:12345,plan_ref:'ui-audit-demo-985',status:'approved',party_size:2,is_complimentary:true,created_at:new Date().toISOString(),decided_at:new Date().toISOString()}]:[],my_door_token:'synthetic-visual-fixture-not-a-real-pass',my_team_access:variant==='team'?{is_super:true,cities:['ahmedabad']}:null,user_private:{full_name:'Navigation Member',phone:'+919876543210'},my_host:variant==='active-host'?{status:'active',id:12345,name:'Navigation Host',city_slug:'ahmedabad',bio:'Mock host',photo_url:null,avg_rating:null,reviews:0}:null,host_my_events:[],event_extras:[],user,admin_mobile_inbox:{unlocked:true,seats:{count:1,oldest_at:null},hosts:{count:0,oldest_at:null},approvals:{count:0,oldest_at:null}}};
     if(endpoint==='admin_notifications')return r.fulfill({status:200,headers:{...headers,'Content-Range':'0-0/1','Access-Control-Expose-Headers':'Content-Range'},...(req.method()==='HEAD'?{}:{json:[]})});
     if(Object.hasOwn(fixture,endpoint))return r.fulfill({status:200,headers,json:fixture[endpoint]});
     return r.fallback();
   });
   try {
     if(variant==='confirmed-pass'){
       const pass=await open(ctx,'ticket/?id=ui-audit-demo-985');
       const top=pass.locator('.mg-ticket .pass-top');
       await expect(top).toBeVisible({timeout:20000});
       await expect(top).toContainText('Board Games & Chai');
       await expect(top.locator('.pass-title')).toHaveCSS('color','rgb(255, 255, 255)');
       await expect(top.locator('.pass-when')).toHaveCSS('color','rgb(255, 255, 255)');
       await expect(top).toHaveCSS('background-image',/linear-gradient.*rgb\(32, 71, 128\)/);
       await expect(pass.getByRole('img',{name:'Door pass for Navigation'})).toBeVisible({timeout:20000});
       if(process.env.UI_AUDIT_SCREENSHOT_DIR)await pass.locator('.mg-ticket').screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/confirmed-pass-'+(safari?'webkit':'chromium')+'.png'});
       return;
     }
     if(variant==='member-incomplete'){
       const home=await open(ctx,'');
       await expect(home.getByRole('button',{name:/Your account/})).toBeVisible({timeout:20000});
       await expect(home.locator('header .mg-mobile-priority')).toContainText('15%');
       await expect(home.locator('.nudge')).toHaveCount(0);
       await expect(home.getByText(/Finish your profile/)).toHaveCount(0);
       return;
     }
     const p=await open(ctx,'saved/');
     const header=p.locator('header.site-header'),account=header.getByRole('button',{name:/Your account/});
     await expect(account).toBeVisible({timeout:20000});
     if(variant==='team') {
       await expect(header).toHaveClass(/mg-compact-header/);
       await expect(header).toHaveAttribute('data-customer-ui','');
       await account.click();
       await expect(p.getByRole('menu',{name:'Your account'}).getByRole('menuitem',{name:/Admin desk/i})).toHaveAttribute('href',/\/admin\/$/);
       return;
     }
     await expect(header.locator('.mg-mobile-priority')).toBeVisible();
     await expect(header.locator('.mg-mobile-priority')).toContainText('72%');
     await expect(account).toHaveAttribute('aria-describedby','mg-mobile-priority');
     assert.ok(await account.evaluate(e=>[...e.children].filter(c=>!c.classList.contains('mg-mobile-priority')&&!c.classList.contains('avatar-badge')).every(c=>getComputedStyle(c).display==='none')),'Avatar competes with score');
     await account.click();
     const popup=p.getByRole('menu',{name:'Your account'});
     await expect(popup).toBeVisible();
     await expect(popup).toContainText('Navigation Member');
     await expect(popup).toContainText('72');
     if(variant==='active-host') {
       await expect(popup.getByRole('menuitem',{name:/Host Dashboard/})).toBeVisible();
       await expect(popup.getByRole('menuitem',{name:/My Host Profile/})).toBeVisible();
       await expect(popup.getByRole('menuitem',{name:/Create an Event/})).toBeVisible();
     } else {
       await expect(popup.getByRole('menuitem',{name:/Host Dashboard/})).toHaveCount(0);
     }
     await p.keyboard.press('Escape');
     await expect(popup).toHaveCount(0);
     await p.getByRole('navigation',{name:'Main (mobile)'}).getByRole('button',{name:'Menu',exact:true}).click();
     const publicMenu=p.getByRole('dialog',{name:'More',exact:true});
     await expect(publicMenu.getByRole('link')).toHaveCount(8);
     if(variant==='active-host'){
       await expect(publicMenu.getByRole('link',{name:'Host Dashboard',exact:true})).toHaveAttribute('href',/\/host\/\?dashboard=1$/);
       await expect(publicMenu.getByRole('link',{name:'Become an IRL Host',exact:true})).toHaveCount(0);
     } else {
       await expect(publicMenu.getByRole('link',{name:'Become an IRL Host',exact:true})).toHaveAttribute('href',/\/host\/$/);
       await expect(publicMenu.getByRole('link',{name:'Host Dashboard',exact:true})).toHaveCount(0);
     }
     await p.keyboard.press('Escape');
     await expect(publicMenu).toHaveCount(0);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/phone-'+variant+'-'+(safari?'webkit':'chromium')+'.png'});
     await p.setViewportSize({width:768,height:850});
     await expect(header.locator('.mg-mobile-priority')).toBeHidden();
     await expect(account).toBeVisible();
     if(variant==='active-host'){
       const host=await open(ctx,'host/?dashboard=1');
       const dashboard=host.locator('[data-host-dashboard="sapphire"]');
       await expect(dashboard.getByRole('heading',{name:'Host Dashboard',exact:true})).toBeVisible({timeout:20000});
       const tabs=dashboard.getByRole('navigation',{name:'Host workspace'});
       await expect(tabs.getByRole('button',{name:'Overview',exact:true})).toHaveAttribute('aria-pressed','true');
       await expect(dashboard.locator('.hs-overview-stats > div')).toHaveCount(6);
       await expect(dashboard.getByText('No upcoming events',{exact:true})).toBeVisible({timeout:20000});
       const hostHeader=host.locator('header.site-header');
       await expect(hostHeader).toHaveClass(/mg-compact-header/);
       for(const width of [390,1366]){
         await host.setViewportSize({width,height:850});
         if(width<768){
           const dock=host.getByRole('navigation',{name:'Main (mobile)'});
           await expect(dock).toHaveClass(/mg-compact-tabs/);
           await expect(dock.getByRole('button',{name:'Menu',exact:true})).toBeVisible();
           await expect(hostHeader.locator('.mg-mobile-priority')).toBeVisible();
           await dock.getByRole('button',{name:'Menu',exact:true}).click();
           const menu=host.getByRole('dialog',{name:'More',exact:true});
           await expect(menu.getByRole('link',{name:'Host Dashboard',exact:true})).toHaveAttribute('aria-current','page');
           await host.keyboard.press('Escape');
           await expect(menu).toHaveCount(0);
         } else {
           await expect(hostHeader).toHaveClass(/mg-desktop-glass/);
           const mainNav=hostHeader.getByRole('navigation',{name:'Main',exact:true});
           await expect(mainNav.getByRole('link',{name:'Host Dashboard',exact:true})).toHaveAttribute('aria-current','page');
           await expect(hostHeader.getByRole('link',{name:'My plans',exact:true})).toBeVisible();
         }
         await expect(tabs.getByRole('button',{name:'Overview',exact:true})).toHaveCSS('background-color','rgb(35, 74, 133)');
         await expect(dashboard.locator('.hd-head')).toHaveCSS('background-image',/linear-gradient.*rgb\(35, 74, 133\)/);
         assert.ok(await dashboard.evaluate(e=>e.scrollWidth<=e.clientWidth+2),'Host dashboard overflows at '+width);
         if(process.env.UI_AUDIT_SCREENSHOT_DIR) await host.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/host-dashboard-'+width+'-'+(safari?'webkit':'chromium')+'.png'});
       }
       await dashboard.getByRole('button',{name:/Create an event/}).click();
       await expect(host.getByRole('button',{name:/Start fresh/})).toBeVisible();
       await expect(host.getByRole('button',{name:/Use a template/})).toBeVisible();
       await host.keyboard.press('Escape');
       await expect(host.getByRole('button',{name:/Start fresh/})).toBeHidden();
       await tabs.getByRole('button',{name:/My events/}).click();
       await expect(dashboard.getByRole('region',{name:'My events controls'})).toBeVisible();
       await expect(dashboard.getByRole('button',{name:/Create an event/})).toBeVisible();
       await tabs.getByRole('button',{name:'Templates',exact:true}).click();
       await expect(dashboard.getByRole('region',{name:'Event templates'})).toBeVisible();
       await tabs.getByRole('button',{name:'Help',exact:true}).click();
       await expect(dashboard.getByRole('heading',{name:'Host help centre',exact:true})).toBeVisible();
     }
   } finally {await ctx.close()}
 });
 // Run against the exact static export using read-only mock catalogue data.
 await check('Copyright year boundary hydration at 390px',async()=>{
   const html=await readFile('out/index.html','utf8');
   const match=html.match(/©(?:<!--[\s\S]*?-->|\s)*(\d{4})/);
   assert.ok(match,'Exported footer must include its publication year');
   const publishedYear=Number(match[1]);
   for(const year of [publishedYear-1,publishedYear+1]){
     const ctx=await context(390,true,true,1,'schedule');
     try{
       const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
       await p.clock.setFixedTime(new Date(`${year}-01-01T12:00:00Z`));
       await p.goto(base,{waitUntil:'domcontentloaded'});
       await p.waitForLoadState('networkidle');
       await expect(p.locator('footer.site-footer')).toContainText(String(publishedYear));
       assert.deepEqual(errors,[],'Copyright year must hydrate without resetting the page when browser and build years differ');
     }finally{await ctx.close()}
   }
 });
 for(const width of [390,1366]) await check('Public host directory, past archive and WhatsApp account deletion '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'polish');
   try {
     const host=(id,name,bio)=>({id,name,bio,city_slug:'ahmedabad',photo_url:null,gallery:[],avg_rating:null,reviews:0,events:1,upcoming:0});
     await ctx.route('**/rest/v1/rpc/public_hosts*',route=>route.fulfill({json:[host(10201,'QA Host','Synthetic staging-only host for manual QA.'),host(10202,'Real Host','ghgh'),host(10203,'Another Host','I host board games.')]}));
     const p=await open(ctx,'hosts/');
     await expect(p.getByRole('heading',{name:/Real Host/})).toBeVisible({timeout:20000});
     await expect(p.getByRole('heading',{name:/Another Host/})).toBeVisible();
     await expect(p.locator('#main')).not.toContainText('ghgh');
     if(!local) await expect(p.getByRole('heading',{name:/QA Host/})).toHaveCount(0);
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     const past=await open(ctx,'past/');
     const albums=past.getByRole('region',{name:'Meetup photo albums'}),listings=past.getByRole('region',{name:'Past meetup listings'});
     await expect(albums.getByRole('link').filter({hasText:'Finished Meetup'})).toBeVisible({timeout:20000});
     await expect(albums.locator('.diary-card img')).toBeVisible();
     if(width<768) {
       await expect(listings).toHaveCount(0);
       await expect(past.locator('#main')).not.toContainText(/Previous Chai Meetup|Previous Jaipur Meetup|Back-to-Back Draw/);
     } else {
     await expect(listings.getByRole('link').filter({hasText:'Previous Chai Meetup'})).toContainText('No photos yet');
     await expect(listings).not.toContainText('Previous Jaipur Meetup');
     await expect(past.locator('#main')).not.toContainText(/Staging audit|STAGING FOUR ROLE TEST|Staging practice|juygftd/i);
     await expect(listings.getByRole('link').filter({hasText:'Back-to-Back Draw'})).toContainText(/Ahmedabad/);
     await expect(albums.locator('.diary-card img')).toBeVisible();
     const listing=listings.getByRole('link').filter({hasText:'Previous Chai Meetup'});
     await expect(listing).toHaveClass('past-listing-row');
     await expect(listing.locator('img,.memory-photo-unavailable')).toHaveCount(0);
     const geometry=await listing.evaluate(el=>{
       const box=el.getBoundingClientRect(),copy=el.querySelector('.past-listing-copy');
       return {height:box.height,fits:box.left>=-1&&box.right<=innerWidth+1&&copy.scrollWidth<=copy.clientWidth+1};
     });
     assert.ok(geometry.height>=44&&geometry.height<=120&&geometry.fits,'Photo-less archive row should be compact and readable: '+JSON.stringify(geometry));
     }
     assert.ok(await past.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     await past.close();
     await ctx.route(/\/rest\/v1\/rpc\/public_host(?:\?|$)/,route=>{
       const id=route.request().postDataJSON()?.p_id;
       return route.fulfill({json:{id,name:id===10202?'Real Host':'Another Host',city:'ahmedabad',bio:id===10202?'ghgh':'I host board games.',photo_url:null,gallery:[],avg_rating:null,reviews:[],events:[]}});
     });
     const profile=await open(ctx,'host-profile/?id=10202');
     await expect(profile.getByRole('heading',{name:'Real Host',exact:true})).toBeVisible({timeout:20000});
     await expect(profile.locator('.hp2-bio')).toHaveCount(0);
     await expect(profile.locator('header.site-header')).toHaveClass(/mg-compact-header/);
     if(width>=821) await expect(profile.locator('header.site-header')).toHaveClass(/mg-desktop-glass/);
     else await expect(profile.locator('nav.mg-compact-tabs')).toBeVisible();
     await isolation.assertCustomerTheme(profile,width);
     await isolation.assertViewportIsolation(profile,width);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await profile.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/public-host-polish-'+width+'.png',animations:'disabled'});
     await profile.close();
     const genuine=await open(ctx,'host-profile/?id=10203');
     await expect(genuine.locator('.hp2-bio')).toContainText('I host board games.',{timeout:20000});
     await genuine.close();
     const diary=await open(ctx,'past/?diary=ui-audit-demo-1007');
     await expect(diary.getByRole('heading',{name:'Back-to-Back Draw',exact:true})).toBeVisible({timeout:20000});
     await expect(diary.locator('.diary-facts')).toContainText(/Ahmedabad/);
     await expect(diary.locator('.diary-facts')).not.toContainText('juygftd');
     await diary.close();
     const practice=await open(ctx,'past/?diary=ui-audit-demo-1006');
     await expect(practice.getByRole('heading',{name:'Memory not available'})).toBeVisible({timeout:20000});
     await practice.close();
     for(const route of ['contact/','privacy/','safety/']){
       const page=await open(ctx,route);
       await expect(page.locator('#main')).toContainText(/WhatsApp/);
       if(route==='contact/') { await expect(page.locator('#account-deletion')).toBeVisible(); await expect(page.locator('a[href^="tel:"]').first()).toBeVisible(); }
       else await expect(page.locator('a[href$="/contact/#account-deletion"]').first()).toBeAttached();
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
       await page.close();
     }
   }finally{await ctx.close()}
 });
 await runSimpleCustomerChecks({check,context,open,expect,assert});
 for (const width of [320,360,390,430,768,1024,1366]) await check('Responsive accessible footer at '+width+'px',async()=>{
   const ctx=await context(width,true,width<=820,1,'schedule');
   try {
     for(const path of ['','saved/']){
       const p=await open(ctx,path);
       const errors=[];p.on('pageerror',error=>errors.push(error.message));
       const footer=p.locator('footer.site-footer'),grid=footer.locator('.foot-grid');
       await expect(grid).toBeVisible();
       await p.evaluate(()=>document.fonts.ready);
       await expect(footer.getByRole('button',{name:'Swing the lemon and chili charm'})).toHaveCount(0);
       await expect(footer.locator('img[src*="nimbu-mirchi"]')).toHaveCount(0);
       await expect(grid.locator('.foot-heading')).toHaveCount(3);
       await expect(grid.locator('.foot-heading')).toHaveText(['Explore','Minglos','Support']);
       for(const name of ['Explore plans','Past experiences','Games','City guides','About us','Become an IRL host','Partner with us','Contact & business details','Email us','Safety','Instagram']) {
         const link=grid.getByRole('link',{name,exact:true});
         await expect(link).toBeVisible();await expect(link).toHaveAttribute('href',/.+/);
       }
       await expect(footer).toHaveAttribute('data-footer-version','compact');
       const contact=grid.getByRole('link',{name:'Contact & business details',exact:true});
       await expect(contact).toHaveAttribute('href',/\/contact\/$/);
       await expect(grid.getByRole('link',{name:'Email us',exact:true})).toHaveAttribute('href','mailto:support.minglos@gmail.com');
       for(const name of ['Ideas','Room games','Mafia','Things to do','This weekend','Meet people','For introverts','Solo plans','Social club','Games & quizzes','Women-only plans']){
         await expect(grid.getByRole('link',{name,exact:true})).toHaveCount(0);
       }
       await expect(footer.locator('[class*="mobileSlogan"]')).toHaveCount(0);
       const destinations=await footer.locator('a[href]').evaluateAll(links=>links.map(a=>a.getAttribute('href')));
       assert.equal(new Set(destinations).size,destinations.length,'Footer must not repeat a destination');
       for(const link of await grid.locator('[class*="group"] > a').all()) {
         assert.ok((await link.boundingBox()).height >= (width<=820?44:32),'Footer target is too small');
       }
       if(width<768){
         const geometry=await footer.evaluate(f=>{
           const grid=f.querySelector('.foot-grid'),bottom=f.querySelector('.foot-bottom');
           return {gap:parseFloat(getComputedStyle(grid).rowGap),contentHeight:bottom.getBoundingClientRect().bottom-grid.getBoundingClientRect().top,
             legal:[...bottom.querySelectorAll('a')].map(a=>a.getBoundingClientRect().height)};
         });
         assert.ok(geometry.gap<=6,'Phone footer groups have excessive spacing');
         // Horizontal groups wrap on narrow phones while retaining 44px targets.
         assert.ok(geometry.contentHeight<=500,'Phone footer content is too tall: '+geometry.contentHeight);
         assert.ok(geometry.legal.every(h=>h>=44),'Legal links too small');
       }
       if(width===390||width===1366){
         const origin=new URL(p.url()).origin;
         for(const href of destinations) {
           const url=new URL(href,p.url());
           if(url.origin===origin) {
             const res=await ctx.request.get(url.href);
             assert.equal(res.status(),200,'Footer route should resolve: '+url.pathname);
           }
         }
       }
       const mainLogo=grid.locator('img[src$="/images/brand/compact.webp"]');
       await expect(mainLogo).toBeVisible();
       await mainLogo.scrollIntoViewIfNeeded();
       await mainLogo.evaluate(img=>img.decode());
       assert.ok(await mainLogo.evaluate(img=>img.naturalWidth>=72 && img.naturalHeight>=44));
       await expect(grid.locator('img[src*="/images/brand/footer-logo.png"]')).toBeVisible();
       await expect(grid.getByText('Blog',{exact:true})).toHaveCount(0);
       await expect(grid.getByText('Coming soon',{exact:true})).toHaveCount(0);
       for(const name of ['Privacy','Terms','Refunds','Contact & business details']) await expect(footer.getByRole('link',{name,exact:true})).toBeVisible();
       await expect(footer.locator('.foot-bottom')).toContainText('© ');
       await expect(footer.locator('.foot-bottom')).not.toContainText('GSTIN');
       await expect.poll(()=>grid.evaluate(g=>getComputedStyle(g).gridTemplateColumns.split(' ').length)).toBe(1);
       for (const group of await grid.locator('[class*="_group"]').all()) {
         await expect(group).toHaveCSS('display','flex');
         await expect(group).toHaveCSS('flex-wrap','wrap');
       }
       for (const link of await grid.locator('[class*="_group"] > a').all()) {
         await expect(link).toHaveCSS('white-space','nowrap');
         await expect(link).toHaveCSS('text-decoration-line','none');
       }
       await expect(footer).toHaveCSS('background-color','rgb(237, 245, 252)');
       if(width<600) {
         const support=grid.getByRole('heading',{name:'Support',exact:true}).locator('..');
         const sizing=await support.evaluate(el=>({width:el.getBoundingClientRect().width,parent:el.parentElement.getBoundingClientRect().width}));
         assert.ok(Math.abs(sizing.width-sizing.parent)<2,'Support links should span the mobile grid');
       }
       // Scroll without the global smooth-scroll animation, then independently
       // assert stable document-relative geometry and viewport intersection.
       // This distinguishes continuous scrolling from a real layout jump.
       const scrollStable = async locator => {
         await locator.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'start'}));
         await expect.poll(async()=>locator.evaluate(async el=>{
           const samples=[];
           for(let i=0;i<5;i++){
             const r=el.getBoundingClientRect();
             samples.push([r.top+window.scrollY,r.left+window.scrollX,r.width,r.height]);
             await new Promise(resolve=>setTimeout(resolve,50));
           }
           const box=el.getBoundingClientRect();
           return {stable:samples.every(s=>s.every((n,i)=>Math.abs(n-samples[0][i])<=1)),visible:box.bottom>0&&box.top<innerHeight};
         }),{message:'Footer geometry unstable after scrolling: '+path+' at '+width+'px',timeout:10000}).toEqual({stable:true,visible:true});
       };
       await scrollStable(grid);
       const layout=await grid.evaluate(g=>{
         const bad=[];
         for(const col of g.children){
           const box=col.getBoundingClientRect();
           for(const el of col.querySelectorAll('a:not(.logo),p,.foot-heading')){
             const r=el.getBoundingClientRect(), cs=getComputedStyle(el);
             if(!r.width||!r.height){if(el.closest('[class*="mobileLegal"]')&&innerWidth>=768)continue;if(innerWidth<768&&(el.closest('[class*="brandPanel"]')||el.hasAttribute('data-footer-mobile-hide')))continue;bad.push('hidden '+el.textContent);}
             const range=document.createRange();range.selectNodeContents(el);
             if([...range.getClientRects()].some(t=>t.right>box.right+2||t.left<box.left-2))bad.push('overflow '+el.textContent);
             if(parseFloat(cs.fontSize)<12)bad.push('small '+el.textContent);
           }
         }
         return {bad,overflow:document.documentElement.scrollWidth>innerWidth+1};
       });
       assert.deepEqual(layout,{bad:[],overflow:false},'Footer text, layout or spacing is not responsive: '+JSON.stringify(layout));
       if(process.env.UI_AUDIT_SCREENSHOT_DIR) {
         await scrollStable(footer);
         await p.evaluate(()=>document.fonts.ready);
         await footer.screenshot({scale:'css',timeout:60000,animations:'disabled',path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/footer-'+(path?'shared':'home')+'-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
       }
       // A full-footer capture can contain the fixed mobile dock. At the
       // bottom of the page each legal link must actually be tappable above it.
       if(width<768){
         await p.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
         await expect.poll(()=>footer.locator('.foot-bottom a').evaluateAll(links=>links.filter(a=>{
           const r=a.getBoundingClientRect();
           const x=r.left+r.width/2,y=r.top+r.height/2;
           const hit=document.elementFromPoint(x,y);
           return !hit||!a.contains(hit);
         }).map(a=>a.textContent)),{message:'Footer legal links are obscured at maximum scroll: '+path+' at '+width+'px'}).toEqual([]);
         if(process.env.UI_AUDIT_SCREENSHOT_DIR && width===390 && !path){
           await p.screenshot({scale:'css',animations:'disabled',path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/footer-legal-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
         }
       }
       // Verify real browser navigation, not merely an href attribute.
       if(width===390) {
         await grid.getByRole('link',{name:'Explore plans',exact:true}).click();
         await expect(p).toHaveURL(/\/events\/$/);
         await p.locator('footer.site-footer').getByRole('link',{name:'Contact & business details',exact:true}).click();
         await expect(p).toHaveURL(/\/contact\/$/);
         await expect(p.locator('#main')).toBeVisible();
       }
       assert.deepEqual(errors,[],'Footer page emitted runtime errors');await p.close();
     }
   }finally{await ctx.close()}
 });
 for (const [width,touch] of [[320,true],[390,true],[768,true],[1024,true],[1024,false],[1366,false],[1440,false]]) await check('Day-wise homepage schedule at '+width+'px'+(touch&&width>=768?' (touch)':''),async()=>{
   const ctx=await context(width,true,touch,1,'schedule');
   try{
     const page=await ctx.newPage();
     await page.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
     const errors=[]; page.on('pageerror',e=>errors.push(e.message));
     page.on('response',res=>{if(new URL(res.url()).origin===u.origin && res.status()>=400)errors.push(res.status()+' '+new URL(res.url()).pathname)});
     await page.goto(base,{waitUntil:'domcontentloaded'});
     await expect(page.locator('#main #deck .landing-plan-summaries .plan-title').first()).toBeVisible({timeout:20000});
     if(process.env.UI_AUDIT_SCREENSHOT_DIR && width===390 && await page.locator('.home-more').count()){
       await page.locator('.home-more').scrollIntoViewIfNeeded();
       await page.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/before-legacy-390.png'});
     }
     const schedule=page.locator('#weekly-schedule');
     await expect(schedule.locator('.week-day-heading')).toHaveText(['Today Wed 30 Dec','Tomorrow Thu 31 Dec','Tuesday Tue 5 Jan']);
     await expect(schedule.locator('.week-event-title')).toHaveText(['Morning meetup','Board Games & Chai','Tomorrow dinner','Board Games & Chai']);
     await expect(schedule.locator('.week-event-link').nth(1)).toHaveAttribute('href',/event\/\?id=ui-audit-demo-985$/);
     await expect(schedule.locator('.week-event-link').nth(3)).toHaveAttribute('href',/event\/\?id=ui-audit-demo-1001$/);
     await expect(schedule.getByRole('link',{name:'Explore all events'})).toHaveAttribute('href',/\/events\/$/);
     await expect(schedule).not.toContainText(/Outside week|Already ended today|QA TEST ONLY|Jaipur meetup/);
     await expect(page.locator('.home-more,.swap-hero')).toHaveCount(0);
     await expect(page.getByText('More from Minglos',{exact:false})).toHaveCount(0);
     await expect(page.getByRole('heading',{name:/^Next weekend/})).toHaveCount(0);
     if(width<768) {
       await expect(page.locator('#request-plan')).toBeVisible();
       assert.ok(await page.locator('#around-city + #request-plan').count());
     } else await expect(page.locator('#request-plan')).toHaveCount(0);
     const rows=schedule.locator('.week-event-link');
     await expect(schedule.locator('[data-ticket-card="week"]')).toHaveCount(4);
     await expect(rows.first().locator('.week-event-image img')).toBeVisible();
     await expect.poll(()=>schedule.locator('.week-events').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(" ").length)).toBe(1);
     assert.ok(await rows.evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)),'Ticket content overflows');
     await expect(schedule).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
     await expect(schedule.locator('.week-day-heading').first()).toHaveCSS('background-color','rgb(234, 242, 252)');
     if(width<768){await expect(rows.first()).toHaveCSS('border-top-width','0px');const curve=await page.locator('header.home-header').evaluate(el=>({content:getComputedStyle(el,'::after').content,mask:getComputedStyle(el,'::after').maskImage}));assert.notEqual(curve.content,'none','Phone reverse header curve is disabled');assert.match(curve.mask,/radial-gradient/);}
     await expect(rows.first().locator('[data-ticket-date]')).toHaveAttribute('datetime','2026-12-30');
     await expect(rows.first().locator('[data-ticket-date] strong')).toHaveText('30');
     await expect(rows.last().locator('[data-ticket-date]')).toHaveAttribute('datetime','2027-01-05');
     const geometry=await rows.first().evaluate(card=>{
       const r=card.getBoundingClientRect(),stub=card.querySelector('.week-event-image').getBoundingClientRect();
       const title=card.querySelector('.week-event-title').getBoundingClientRect(),date=card.querySelector('[data-ticket-date]').getBoundingClientRect();
       return {width:r.width,height:r.height,stub:stub.width,photo:stub.width/r.width,ordered:stub.right<=title.left+1&&title.right<=r.right+1,perforation:getComputedStyle(card.querySelector('[data-ticket-body]'),'::before').borderLeftStyle};
     });
     const compactDesktop=width>=900&&!touch;
     assert.equal(await page.evaluate(()=>matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)').matches),compactDesktop,'Wrong input-specific desktop layout');
     assert.ok(geometry.ordered&&geometry.perforation==='none','Plain plan rows must retain their image/detail columns: '+JSON.stringify(geometry));
     assert.ok(geometry.stub>=57&&geometry.stub<=89,'Compact cover width changed: '+JSON.stringify(geometry));
     assert.ok(await rows.evaluateAll(els=>els.every(e=>e.getBoundingClientRect().height<=108)),'Homepage tickets are oversized: '+JSON.stringify(geometry));

     await expect(rows.first()).toContainText('Free booking');
     await expect(rows.first()).toContainText('Riverfront');
     await rows.first().scrollIntoViewIfNeeded();
     await expect.poll(()=>rows.first().locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
     await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
     {
       await expect(rows.first().locator('[data-week-mobile-meta]')).toContainText('Today, 1:30 pm · Free booking · Riverfront');
       await expect(rows.nth(2).locator('[data-week-mobile-meta]')).toContainText('Tomorrow, 5:30 pm');
       await expect(rows.last().locator('[data-week-mobile-meta]')).toContainText('5 Jan, 5:30 pm');
       await expect(rows.nth(1).locator('[data-week-mobile-repeat]')).toHaveText('Also 5 Jan and 7 Jan');
       await expect(rows.nth(1).locator('[data-week-mobile-status]')).toHaveText('Group forming · 10 spots total');
       await expect(rows.first().locator('[data-week-mobile-repeat]')).toBeHidden();
     }
     await expect(page.locator('.people-strip,.feed-row,.side-stories,.feed-end')).toHaveCount(0);
     await expect(page.locator('#around-city #weekly-schedule')).toBeVisible();
     await expect(schedule.locator('.week-event-title')).toContainText(['Morning meetup','Board Games & Chai','Tomorrow dinner','Board Games & Chai']);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR){
       await schedule.scrollIntoViewIfNeeded();
       const heading=await schedule.locator('.week-day-heading').first().boundingBox();
       await page.evaluate(y=>{
         const end=Math.max(document.querySelector('.feed-search')?.getBoundingClientRect().bottom??0,document.querySelector('header.site-header')?.getBoundingClientRect().bottom??0);
         window.scrollBy({top:y-end-20,behavior:'instant'});
       },heading.y);
       await page.mouse.move(1,1);
       await page.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/schedule-'+(safari?'webkit':'chromium')+'-'+width+(touch&&width>=768?'-touch':'')+'.png'});
     }
     await schedule.getByRole('link',{name:'Explore all events'}).click();
     await expect(page).toHaveURL(/\/events\/$/);
     const exploreCards=page.locator('.explore .x-grid .card');
     await expect(exploreCards.first()).toBeVisible({timeout:20000});
     await expect(exploreCards.first().locator('.card-link')).toHaveAttribute('href',/event\/\?id=/);
     await expect(exploreCards.first().locator('.save-btn')).toHaveCount(0);
     await expect(exploreCards.first().locator('[data-ticket-date]')).toHaveAttribute('datetime',/^\d{4}-\d{2}-\d{2}$/);
     await expect(exploreCards.first().locator('[data-ticket-perforation]')).toHaveCount(1);
     await expect(exploreCards.first().locator('.dbadge')).toHaveCount(0);
     await expect(exploreCards.first().locator('.card-link')).toBeVisible();
     await expect(page.locator('.explore[data-simple-explore]')).toBeVisible();
     await expect(exploreCards.first().locator('[data-ticket-date]')).toBeHidden();
     if(width<768){
       await expect(exploreCards.first().locator('[data-ticket-perforation]')).toBeHidden();
       await expect(exploreCards.first()).toHaveCSS('border-top-color','rgb(220, 228, 239)');
       await expect(exploreCards.first()).toHaveCSS('border-top-left-radius','12px');
       const cutout=await exploreCards.first().evaluate(el=>getComputedStyle(el,'::before').content);
       assert.equal(cutout,'none','Explore cards must not have ticket cutouts');
     }else await expect(exploreCards.first().locator('[data-ticket-perforation]')).toBeHidden();
     assert.ok(await exploreCards.evaluateAll(cards=>cards.every(card=>{
       const cover=card.querySelector('.poster').getBoundingClientRect(),body=card.querySelector('.card-body').getBoundingClientRect();
       return cover.right<=body.left+1&&Math.abs(cover.width-cover.height)<=2;
     })),'Explore rows must have separate square cover and detail columns');
     assert.ok(await exploreCards.evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)),'Explore row overflow');
     if(width>=768){
       const sizes=await exploreCards.evaluateAll(cards=>cards.map(card=>{
         const r=card.getBoundingClientRect(),cover=card.querySelector('.poster').getBoundingClientRect(),body=card.querySelector('.card-body').getBoundingClientRect(),action=card.querySelector('.card-link').getBoundingClientRect(),foot=card.querySelector('.card-foot')?.getBoundingClientRect();
         return {width:r.width,height:r.height,photo:cover.width,action:action.height,controlsClear:!foot||body.right<=foot.left+1||body.bottom<=foot.top+1};
       }));
       assert.ok(sizes.every(g=>g.width<=960&&g.photo>=72&&g.photo<=88&&g.height<=125&&g.action>=44&&g.controlsClear),'Oversized or obstructed wide Explore row: '+JSON.stringify(sizes));
     }
     await expect.poll(()=>page.locator('.explore .x-grid').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(" ").length)).toBe(1);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR){
       await exploreCards.first().scrollIntoViewIfNeeded();
       await exploreCards.first().screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/explore-ticket-'+(safari?'webkit':'chromium')+'-'+width+(touch&&width>=768?'-touch':'')+'.png'});
     }
     await page.goBack();
     await expect(schedule.locator('.week-event-title')).toHaveCount(4);
     await page.locator('header .city-btn').click();
     await page.locator('.mg-city-card[data-city="jaipur"]').click();
     await expect(schedule.locator('.week-event-title')).toHaveText(['Jaipur meetup']);
     await expect(page.locator('#request-plan')).toBeVisible();
     await page.locator('header .city-btn').click();
     await page.locator('.mg-city-card[data-city="delhi"]').click();
     await expect(schedule.locator('.week-event-title')).toHaveCount(0);
     await expect(schedule.getByRole('link',{name:'Explore all events'})).toBeVisible();
     assert.deepEqual(errors,[]);
   }finally{await ctx.close()}
 });
 for (const width of [320,390,768,1366]) await check('Landing seven-day events and city-specific request threshold at '+width+'px',async()=>{
   const ctx=await context(width,true,width<640,1,true);
   try{
     const page=await open(ctx,'');
     const errors=[]; page.on('pageerror',error=>errors.push(error.message));
     page.on('response',res=>{if(new URL(res.url()).origin===u.origin && res.status()>=400)errors.push(res.status()+' '+new URL(res.url()).pathname)});
     const deck=page.locator('#main #deck');
     const request=page.locator('#request-plan');
     const titles=deck.locator('.landing-plan-summaries .plan-title');
     await expect(deck.getByRole('heading',{name:'Next 7 days'})).toBeVisible();
     await expect(titles).toHaveText(['Board Games & Chai','Riverfront Run']);
     await expect(deck.getByRole('link',{name:'See all'})).toHaveAttribute('href',/\/events\/\?when=week$/);
     await expect(deck.locator('.feed-tabs')).toHaveCount(0);
     await expect(deck.getByText(/Coming soon|Discover ideas|Want to host/)).toHaveCount(0);
     await expect(page.getByRole('heading',{name:/First time\? Start here|^Coming up/})).toHaveCount(0);
     await expect(request).toBeVisible();
     await expect(request.locator('.moods-grid button')).toHaveCount(8);
     const search=page.getByRole('searchbox',{name:'Search plans'});
     await search.fill('not a match');
     await expect(titles).toHaveText(['Board Games & Chai','Riverfront Run']);
     await expect(request).toBeVisible();
     await page.getByRole('button',{name:'Plan filters'}).click();
     const filters=page.locator('dialog.feed-dialog[open]');
     await expect(filters).toHaveCount(1);
     await expect(filters).toBeVisible();
     await filters.locator('[name=when]').selectOption('today');
     await filters.locator('[name=cat]').selectOption('sports');
     await filters.getByRole('button',{name:'Clear filters'}).click();
     await expect(filters.locator('[name=when]')).toHaveValue('all');
     await expect(filters.locator('[name=cat]')).toHaveValue('all');
     await filters.locator('[name=when]').selectOption('tomorrow');
     await filters.locator('[name=cat]').selectOption('sports');
     await filters.getByRole('button',{name:'Apply filters'}).click();
     await expect(page).toHaveURL(/\/events\/\?q=not\+a\+match&when=tomorrow&cat=sports/);
     await page.goBack();
     await expect(titles).toHaveText(['Board Games & Chai','Riverfront Run']);
     await search.fill('Board Games');
     await search.press('Enter');
     await expect(page).toHaveURL(/\/events\/\?q=Board\+Games/);
     await page.goBack();
     await expect(titles).toHaveText(['Board Games & Chai','Riverfront Run']);
     const rail=deck.getByRole('region',{name:'Upcoming events'});
     await expect(rail).toHaveAttribute('data-ready','',{timeout:20000});
     const active=deck.locator('.landing-carousel-dots [aria-current=true]');
     await deck.getByRole('button',{name:'Next plan'}).click();
     await expect(active).toHaveAttribute('aria-label',/Riverfront Run/);
     await deck.getByRole('button',{name:'Previous plan'}).click();
     await expect(active).toHaveAttribute('aria-label',/Board Games & Chai/);
     await expect(deck.getByRole('link',{name:'Request a free seat'})).toHaveAttribute('href',/event\/\?id=ui-audit-demo-985/);
     const changeCity=async slug=>{
       await page.locator('header .city-btn').click();
       await page.locator('.mg-city-card[data-city="'+slug+'"]').click();
     };
     await changeCity('jaipur');
     await expect(titles).toHaveText(['Jaipur Games']);
     if(width<768) await expect(request).toBeVisible(); else await expect(request).toHaveCount(0);
     await expect(deck.getByRole('button',{name:'Next plan'})).toBeDisabled();
     await expect(deck.getByRole('button',{name:'Previous plan'})).toBeDisabled();
     await changeCity('delhi');
     await expect(deck).toContainText('No events in the next 7 days.');
     await expect(deck.locator('.landing-carousel')).toHaveCount(0);
     await expect(request).toBeVisible();
     await changeCity('bhilwara');
     await expect(titles).toHaveText(['Bhilwara Games']);
     await expect(request).toBeVisible();
     await changeCity('ahmedabad');
     await expect(titles).toHaveText(['Board Games & Chai','Riverfront Run']);
     await expect(request).toBeVisible();
     await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
     assert.deepEqual(errors,[]);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR){
       await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
       await page.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/after-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
     }
   }finally{await ctx.close()}
 });
 await check('Landing weekly schedule stays limited to this week with no scroll popup',async()=>{
   const ctx=await context(390,true,true,1,true);
   try{
     const page=await open(ctx,'');
     const schedule=page.locator('#weekly-schedule');
     await expect(schedule.locator('.week-event-title')).toHaveText(['Board Games & Chai','Riverfront Run']);
     await expect(schedule).not.toContainText(/Later Dinner|QA TEST ONLY|Finished Meetup/);
     await page.evaluate(()=>window.scrollTo({top:1100,behavior:'instant'}));
     // Approved simple customer UI no longer mounts the surprise scroll card.
     // Observe the former activation window and preserve exact weekly event assertions.
     await expect.poll(()=>page.evaluate(()=>window.scrollY>=window.innerHeight*.55)).toBe(true);
     await page.waitForTimeout(5500);
     await expect(page.getByRole('button',{name:'Dismiss plan suggestions',includeHidden:true})).toHaveCount(0);
     await expect(page.locator('dialog[open]')).toHaveCount(0);
     await expect(schedule.locator('.week-event-title')).toHaveText(['Board Games & Chai','Riverfront Run']);
   }finally{await ctx.close()}
 });
 await check('Phone catalogue failure retains request and Explore CTA',async()=>{
   const ctx=await context(390,true,true,1,'error');
   try{
     const page=await open(ctx,'');
     await expect(page.locator('#main #deck').getByRole('alert')).toContainText('Events couldn’t load',{timeout:20000});
     await expect(page.locator('#request-plan')).toBeVisible();
     await expect(page.locator('#around-city').getByRole('link',{name:'Explore all events'})).toBeVisible();
     await expect(page.locator('#main #deck .landing-carousel')).toHaveCount(0);
     await expect(page.locator('#weekly-schedule .week-event-link')).toHaveCount(0);
   }finally{await ctx.close()}
 });
 // The same discovery, URL filters and event actions work at every viewport.
 for(const [width,touch] of [[320,true],[390,true],[430,true],[768,true],[1024,true],[1024,false],[1366,false],[1797,false]]) await check('Simple Explore discovery at '+width+'px'+(touch&&width>=768?' (touch)':''),async()=>{
   const ctx=await context(width,true,touch,1,'explore');
   try{
     const p=await ctx.newPage();
     await p.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
     const errors=[]; p.on('pageerror',e=>errors.push(e.message));
     await p.goto(new URL('events/',base).href,{waitUntil:'domcontentloaded'});
     const root=p.locator('.explore');
     const cards=root.locator('.x-grid .card');
     await expect(cards.first()).toBeVisible({timeout:20000});
     const quick=p.getByRole('group',{name:'Quick category filters'});
     await expect(root).toHaveAttribute('data-simple-explore','');
     await expect(root.locator('.x-hero p')).toBeHidden();
     await expect(root.getByRole('heading',{name:'Explore meetups',exact:true})).toBeVisible();
     await expect(root.locator('[data-explore-day] h2').first()).toHaveCSS('background-color','rgb(234, 242, 252)');
     await expect(quick.getByRole('button',{name:'All',exact:true})).toHaveAttribute('aria-pressed','true');
     await expect(quick.getByRole('button',{name:'Come Alone Club'})).toHaveCount(0);
     await expect(quick.getByRole('button',{name:'My tribe'})).toHaveCount(0);
     await expect(quick.getByRole('button',{name:'Free booking'})).toHaveCount(0);
     const groups=root.locator('[data-explore-day]');
     await expect(groups).toHaveCount(7);
     await expect(groups.first().locator('h2')).toHaveText('Today Wed 30 Dec');
     await expect(groups.nth(1).locator('h2')).toHaveText('Tomorrow Thu 31 Dec');
     await expect(groups.nth(2).locator('h2')).toHaveText('Friday 1 Jan');
     await expect(cards.first()).toContainText('Next: Fri 8 Jan');
     await expect(cards.first().locator('[data-ticket-date]')).toBeHidden();
     await expect(cards.first().locator('.save-btn')).toHaveCount(0);
     assert.ok(await cards.first().locator('.card-link').evaluate(link=>{const r=link.getBoundingClientRect();return r.width>=44&&r.height>=44;}),'Event detail target too small');
     await expect(cards.first().locator('.card-link')).toHaveAttribute('href',/event\/\?id=ui-audit-demo-985$/);
     const textRows=await cards.first().evaluate(card=>{
       const selectors='.event-card-heading h3,.event-card-heading .when,.card-place,.card-body > small,.card-event-status,.solo-event-label,.event-audience,.cf-price,.card-stats';
       return Array.from(card.querySelectorAll(selectors)).filter(e=>e.getBoundingClientRect().height>0).map(e=>{
         const s=getComputedStyle(e),r=e.getBoundingClientRect();
         const pad=parseFloat(s.paddingTop)+parseFloat(s.paddingBottom)+parseFloat(s.borderTopWidth)+parseFloat(s.borderBottomWidth);
         const maxFont=Math.max(...[e,...e.querySelectorAll('*')].map(n=>parseFloat(getComputedStyle(n).fontSize)||0));
         const line=Math.max(parseFloat(s.lineHeight)||0,maxFont*1.4);
         return {text:e.textContent,whiteSpace:s.whiteSpace,flexWrap:s.flexWrap,height:r.height,limit:line+pad+3, fits:e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1&&s.textOverflow!=='ellipsis',
           single:(s.whiteSpace==='nowrap'||s.display==='flex'&&s.flexWrap==='nowrap')&&r.height<=line+pad+3};
       });
     });
     if(width<768) assert.ok(textRows.every(row=>row.fits),'Phone Explore text is clipped: '+JSON.stringify(textRows.filter(row=>!row.fits)));
     else assert.ok(textRows.every(row=>row.single),'Wide Explore ticket has a wrapped text row: '+JSON.stringify(textRows.filter(row=>!row.single)));
     if(width>=768){
       const layout=await cards.first().evaluate(card=>{
         const b=card.querySelector('.card-body').getBoundingClientRect(),f=card.querySelector('.card-foot').getBoundingClientRect(),c=card.getBoundingClientRect(),a=card.querySelector('.card-link').getBoundingClientRect();
         return {width:c.width,center:c.left+c.width/2,viewport:document.documentElement.clientWidth,clear:(b.right<=f.left+1||b.bottom<=f.top+1)&&a.width>=44&&a.height>=44};
       });
       assert.ok(layout.width<=960&&Math.abs(layout.center-layout.viewport/2)<=2&&layout.clear,'Wide Explore row is not centered or columns overlap: '+JSON.stringify(layout));
     }
     if(process.env.UI_AUDIT_SCREENSHOT_DIR){
       await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/simple-explore-'+(safari?'webkit':'chromium')+'-'+width+(touch&&width>=768?'-touch':'')+'.png'});
     }
     await p.getByRole('button',{name:'Show more plans'}).click();
     await expect(groups).toHaveCount(9);
     await expect(cards.last()).toContainText('City plan 8');
     await expect(root).not.toContainText(/Jaipur meetup|Already ended/);
     await cards.first().locator('.card-link').click();
     const save=p.getByRole('navigation',{name:'Breadcrumb'}).locator('..').getByRole('button',{name:/^(Save|Remove from saved)$/});
     await expect(save).toBeVisible(); await save.click();
     await expect(save).toHaveAttribute('aria-pressed','true');
     // Reload tests persisted local save, without any real account or server writes.
     await p.reload();
     await expect(save).toHaveAttribute('aria-pressed','true');
     await p.goBack();
     await quick.getByRole('button',{name:'Food & cafés'}).click();
     await expect(p).toHaveURL(/cat=food/);
     await expect(cards).toHaveCount(1);
     await expect(cards.first()).toContainText('Tomorrow dinner');
     await cards.first().locator('.card-link').click();
     await expect(p.locator('#main')).toContainText('₹499');
     await expect(p.locator('#main')).toContainText('Women only');
     await p.goBack();
     await quick.getByRole('button',{name:'All',exact:true}).click();
     await expect(p).not.toHaveURL(/cat=/);
     const search=p.getByRole('searchbox',{name:'Search plans'});
     await search.fill('Tomorrow dinner');
     await expect(cards).toHaveCount(1);
     await search.fill('not a real plan');
     await expect(p.getByRole('heading',{name:'No meetups match these filters.'})).toBeVisible();
     await p.getByRole('button',{name:'Clear search',exact:true}).first().click();
     await expect(cards.first()).toBeVisible();
     const quickDates=p.getByRole('group',{name:'Quick date filters'});
     await quickDates.getByRole('button',{name:'Today',exact:true}).click();
     await expect(cards).toHaveCount(1);
     await expect(cards.first()).toContainText('Board Games & Chai');
     await quickDates.getByRole('button',{name:'Tomorrow',exact:true}).click();
     await expect(cards).toHaveCount(1);
     await expect(cards.first()).toContainText('Tomorrow dinner');
     await quickDates.getByRole('button',{name:'This weekend',exact:true}).click();
     await expect(cards).toHaveCount(2);
     await quickDates.getByRole('button',{name:'All dates',exact:true}).click();
     await expect(groups).toHaveCount(7);
     const calendar=p.getByRole('button',{name:'Choose a date',exact:true});
     await calendar.click();
     const panel=p.getByRole('dialog',{name:'Filters'});
     await expect(panel).toBeVisible();
     await expect(panel.getByRole('button',{name:'Close filters'})).toBeFocused();
     await p.keyboard.press('Escape');
     await expect(calendar).toBeFocused();
     await calendar.click();
     const select=panel.getByRole('combobox',{name:'Choose a specific date'});
     await expect(select.locator('option')).toHaveCount(29);
     await select.selectOption({index:2});
     await expect(p).toHaveURL(/date=/);
     await panel.getByRole('button',{name:/Show 1 date/}).click();
     await expect(cards).toHaveCount(1);
     await expect(cards.first()).toContainText('Tomorrow dinner');
     await p.locator('.x-active').getByRole('button',{name:'Clear all',exact:true}).click();
     const filter=p.locator('.x-filter-btn');
     await filter.click();
     await panel.getByRole('button',{name:'Free booking',exact:true}).click();
     await expect(p).toHaveURL(/price=free/);
     await panel.getByRole('button',{name:'Come Alone Club',exact:true}).click();
     await expect(p).toHaveURL(/solo=1/);
     await panel.getByRole('button',{name:'My tribe',exact:true}).click();
     await expect(p).toHaveURL(/tribe=1/);
     await expect(panel.getByRole('button',{name:'My tribe',exact:true})).toHaveAttribute('aria-pressed','true');
     await panel.getByRole('button',{name:'My tribe',exact:true}).click();
     await expect(p).not.toHaveURL(/tribe=/);
     await panel.getByRole('button',{name:/Show \d+ dates?/}).click();
     await expect(cards).toHaveCount(1);
     await expect(cards.first()).toContainText('Board Games & Chai');
     await p.locator('.x-active').getByRole('button',{name:'Clear all',exact:true}).click();
     await p.getByRole('tab',{name:'Map view'}).click();
     await expect(p).toHaveURL(/view=map/);
     await expect(cards).toHaveCount(0);
     await p.getByRole('tab',{name:'List view'}).click();
     await expect(cards.first()).toBeVisible();
     await expect.poll(()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
     assert.ok(await cards.evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)),'Explore card overflow');
     assert.deepEqual(errors.filter(e=>!e.includes('ResizeObserver loop completed')),[],'Browser page errors');
     // Event detail destination remains the existing route; do not request a seat.
     await cards.first().locator('.card-link').click();
     await expect(p).toHaveURL(/event\/\?id=ui-audit-demo-985/);
   }finally{await ctx.close()}
 });
 // Your Plans: synthetic authenticated member on the exact export. No real
 // accounts, seat requests, notifications, transfers or external navigation.
 async function plansContext(width,touch,variant='member',device){
   const ctx=await context(width,true,touch,1,'plans',device);
   const uid='10000000-0000-4000-8000-000000000041';
   const user={id:uid,email:'plans-fixture@example.invalid',aud:'authenticated',role:'authenticated',created_at:'2024-01-01T00:00:00Z',app_metadata:{provider:'email'},user_metadata:{full_name:'Plans Fixture'}};
   const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url'), exp=Math.floor(Date.now()/1000)+3600;
   const session={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:uid,role:'authenticated',aud:'authenticated',exp,aal:'aal2',session_id:uid})+'.fixture',refresh_token:'mock-plans',expires_in:3600,expires_at:exp,token_type:'bearer',user};
   const me={id:uid,display_name:'Plans Fixture',city_slug:'ahmedabad',avatar_url:null,profile_score:72,role:'member',is_host:false,profile_complete:true,phone_verified:variant!=='unverified',email_verified:true};
   const req=(id,status,extra={})=>({id,plan_ref:'ui-audit-demo-'+id,status,party_size:1,created_at:'2026-12-20T05:30:00Z',decided_at:'2026-12-21T05:30:00Z',...extra});
   const rows=[req(985,'approved'),req(986,'approved',{party_size:2}),req(987,'pending'),req(988,'waitlisted'),req(989,'attended',{checked_in_at:'2026-12-28T13:00:00Z'}),req(990,'cancelled'),req(991,'declined'),req(993,'approved',{is_complimentary:true}),req(994,'cancelled',{paid_at:'2026-12-24T05:30:00Z',paid_amount:29900,refund_status:'refunded'})];
   let bookingError=variant==='error';
   await ctx.addInitScript(({session,uid,variant})=>{
     if(variant!=='guest'){
       for(const project of ['localfixture','fixtureqa','xzpujadspyhrtassekkd']) localStorage.setItem('sb-'+project+'-auth-token',JSON.stringify(session));
       localStorage.setItem('mt-setup-skip-'+uid,String(Date.now()+3600000));
       localStorage.setItem('minglos-notify-dismissed:'+uid,'1');
     }
     if(!localStorage.getItem('mt-plans-fixture-seeded')){localStorage.setItem('mt-saved',JSON.stringify(['ui-audit-demo-992']));localStorage.setItem('mt-plans-fixture-seeded','1');}
   },{session,uid,variant});
   if(variant!=='guest')await ctx.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());
     if(!url.hostname.endsWith('.supabase.co'))return r.fallback();
     const headers={'Access-Control-Allow-Origin':u.origin,'Access-Control-Allow-Headers':req.headers()['access-control-request-headers']||'*','Access-Control-Allow-Methods':'GET,POST,HEAD,OPTIONS'};
     if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
     const endpoint=url.pathname.split('/').pop();
     if(endpoint==='plan_requests'){
       if(req.method()!=='GET')return r.fulfill({status:403,headers,json:{message:'Read-only fixture'}});
       if(bookingError)return r.fulfill({status:500,headers,json:{message:'Fixture booking service unavailable'}});
       return r.fulfill({status:200,headers,json:rows});
     }
     const fixture={me,user,users:{...me,bio:'Fixture bio for account UI.',occupation:'Fixture occupation'},user_private:{full_name:'Plans Fixture',phone:'+919876543210',email:user.email,accepted_rules_at:'2026-12-20T05:30:00Z'},my_host:null,my_team_access:null,
       my_event_photo_albums:[{plan_ref:'ui-audit-demo-989',title:'Past attended meetup'}],
       event_photos:[{url:new URL('images/brand/compact.webp',base).href}],
       community_rooms:[{plan_ref:'ui-audit-demo-985',title:'Confirmed boards and chai',can_send:true,unread:2}],
       manual_seat_payment:{state:'instructions_shared',paise:99800,available:true,prepared:true,sent_at:'2026-12-29T05:30:00Z'},
       my_waitlist_offer:null,my_door_token:'synthetic-plans-fixture-not-a-real-qr'};
     if(Object.hasOwn(fixture,endpoint))return r.fulfill({status:200,headers,json:fixture[endpoint]});
     return r.fallback();
   });
   return {ctx,recover:()=>{bookingError=false}};
 }
 for(const [width,touch] of [[390,true],[1366,false]]) await check('Signed-in community chat uses shared navigation '+width+'px',async()=>{
   const {ctx}=await plansContext(width,touch);
   try{
     const p=await open(ctx,'chat/');
     await expect(p.getByRole('heading',{name:'Community chats',exact:true})).toBeVisible({timeout:20000});
     await expect(p.getByRole('link',{name:/Confirmed boards and chai/})).toBeVisible();
     const header=p.locator('header.site-header');
     await expect(header).toHaveClass(/mg-compact-header/);
     if(width>=821) {
       await expect(header).toHaveClass(/mg-desktop-glass/);
       await expect(header.getByRole('link',{name:'My plans',exact:true})).toHaveAttribute('aria-current','page');
     } else await expect(p.locator('nav.mg-compact-tabs')).toBeVisible();
     await isolation.assertCustomerTheme(p,width);
     await isolation.assertViewportIsolation(p,width);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/community-chat-polish-'+width+'.png',animations:'disabled'});
     await p.locator('#main').getByRole('link',{name:/Your plans/}).click();
     await expect(p).toHaveURL(/\/saved\//);
   }finally{await ctx.close()}
 });
 for(const [width,touch] of [[320,true],[390,true],[430,true],[768,true],[1024,true],[1366,false],[1797,false]]) await check('Simple Your Plans at '+width+'px'+(touch&&width>=768?' (touch)':''),async()=>{
   const {ctx}=await plansContext(width,touch);
   try{
     const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
     await p.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
     await p.goto(new URL('saved/',base).href,{waitUntil:'domcontentloaded'});
     const root=p.locator('[data-simple-plans]'),nav=root.getByRole('navigation',{name:'Your plans sections'});
     await expect(root.getByRole('heading',{name:'Your plans & passes'})).toBeVisible();
     const pending=root.getByRole('region',{name:'Pending plans'}),upcoming=root.getByRole('region',{name:'Upcoming plans'}),history=root.getByRole('region',{name:'Past and cancelled bookings'}),saved=root.getByRole('region',{name:'Saved events'});
     const choose=async(name)=>{await nav.getByRole('button',{name,exact:true}).click();await expect(nav.getByRole('button',{name,exact:true})).toHaveAttribute('aria-pressed','true');};
     await expect(nav.getByRole('button',{name:'Pending 3',exact:true})).toHaveAttribute('aria-pressed','true',{timeout:20000});
     await expect(nav.locator('.yp-primary-tabs button')).toHaveCount(3);
     await expect(nav.locator('.yp-saved-shortcut')).toHaveText('Saved 1');
     const tabGeometry=await nav.locator('button').evaluateAll(buttons=>buttons.map(b=>{
       const r=b.getBoundingClientRect();return {y:r.top,width:r.width,height:r.height};
     }));
     assert.ok(tabGeometry.length===4&&tabGeometry.every(b=>Math.abs(b.y-tabGeometry[0].y)<=1&&Math.abs(b.width-tabGeometry[0].width)<=1&&b.height>=44),'Four equal plans tabs must share one row: '+JSON.stringify(tabGeometry));
     await expect(pending.getByRole('heading',{name:'Action needed'})).toBeVisible();
     const payment=pending.locator('.plan-row').filter({hasText:'Paid pottery workshop'});
     await expect(payment.getByRole('region',{name:'Payment and confirmation'})).toBeVisible();
     await expect(payment).toContainText('₹499');
     await expect(payment).toContainText('2 guests on this request');
     await expect(pending.locator('.plan-row').filter({hasText:'Awaiting coffee meetup'})).toContainText('Awaiting approval');
     await expect(pending.locator('.plan-row').filter({hasText:'Waitlisted art night'})).toContainText('waitlist');
     await expect(pending.locator('a[href*="/ticket/"]')).toHaveCount(0);
     await expect(pending.getByRole('button',{name:'Cancel my spot',exact:true})).toHaveCount(2);
     await expect(pending.getByRole('button',{name:"I can't make it",exact:true})).toHaveCount(1);
     await expect(upcoming).toBeHidden();
     const snap=async(prefix)=>{if(process.env.UI_AUDIT_SCREENSHOT_DIR){await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/'+prefix+'-'+(safari?'webkit':'chromium')+'-'+width+(touch&&width>=768?'-touch':'')+'.png',animations:'disabled'});}};
     const geometry=async()=>{await expect.poll(()=>root.evaluate(el=>{
       const rect=el.getBoundingClientRect(),nav=el.querySelector('.yp-tabs'),buttons=[...nav.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
       const visible=[...el.querySelectorAll('.plan-row')].filter(x=>x.getBoundingClientRect().width>0);
       return rect.width<=1000.5&&document.documentElement.scrollWidth<=innerWidth+1&&buttons.every(b=>b.height>=44&&b.left>=rect.left-1&&b.right<=rect.right+1)&&[...nav.querySelectorAll('button')].every(b=>b.scrollWidth<=b.clientWidth+1)&&visible.every(x=>x.scrollWidth<=x.clientWidth+1);
     }),{message:'Your Plans geometry must fit and remain touchable'}).toBe(true)};
     await geometry();await snap('simple-plans-pending');
     await choose('Upcoming 2');
     await expect(upcoming.locator('.plan-row')).toHaveCount(2);
     await expect(upcoming.getByRole('link',{name:'View pass →'})).toHaveCount(2);
     const free=upcoming.locator('.plan-row').filter({hasText:'Confirmed boards and chai'});
     await expect(free.getByRole('link',{name:'View pass →'})).toHaveAttribute('href',/ticket\/\?id=ui-audit-demo-985/);
     await expect(upcoming.locator('.plan-row').filter({hasText:'Complimentary creator meetup'})).toContainText('Complimentary creator pass');
     await expect(free.getByRole('button',{name:/Add to calendar/})).toBeVisible();
     await expect(free.getByText('Booking progress',{exact:true})).toBeVisible();
     await free.getByText('Booking progress',{exact:true}).click();
     await expect(free.getByRole('region',{name:'Booking journey'})).toBeVisible();
     await free.getByText('Booking progress',{exact:true}).click();
     await free.getByText('Booking details',{exact:true}).click();
     await expect(free.locator('.drop')).toBeVisible();
     await free.getByText('Booking details',{exact:true}).click();
     await expect(root.getByRole('link',{name:'All chats',exact:true})).toBeVisible();
     await geometry();await snap('simple-plans-upcoming');
     await choose('History 4');
     await expect(history).toContainText('Past attended meetup');
     await expect(history).toContainText('Cancelled dinner');
     await expect(history).toContainText('Declined picnic');
     await expect(history).toContainText('Refunded');
     await expect(history.getByRole('region',{name:'Your private event photos'})).toBeVisible();
     await expect(history.getByRole('link',{name:/Past attended meetup.*View photos/})).toBeVisible();
     await expect(history.locator('a[href*="/ticket/"]')).toHaveCount(0);
     await geometry();await snap('simple-plans-history');
     await choose('Saved 1');
     await expect(saved.locator('.plan-row')).toHaveCount(1);
     await expect(saved).toContainText('Saved creative workshop');
     await expect(saved.getByRole('link',{name:'View event →'})).toHaveAttribute('href',/event\/\?id=ui-audit-demo-992/);
     await expect(saved.getByRole('button',{name:'Remove Saved creative workshop from saved'})).toBeVisible();
     await expect(saved.getByRole('button',{name:/Alert me when a seat opens/})).toHaveCount(0);
     await geometry();await snap('simple-plans-saved');
     await p.reload();await expect(nav.getByRole('button',{name:'Saved 1',exact:true})).toBeVisible();
     assert.deepEqual(errors.filter(e=>!e.includes('ResizeObserver loop completed')),[],'Your Plans page errors');
   }finally{await ctx.close()}
 });
 for(const variant of ['guest','error']) await check('Simple Your Plans '+variant+' state',async()=>{
   const {ctx,recover}=await plansContext(390,true,variant);
   try{
     const p=await ctx.newPage();await p.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
     await p.goto(new URL('saved/',base).href,{waitUntil:'domcontentloaded'});
     const root=p.locator('[data-simple-plans]'),nav=root.getByRole('navigation',{name:'Your plans sections'});
     if(variant==='guest'){
       await expect(root.getByRole('region',{name:'Upcoming plans'}).getByRole('button',{name:'Log in',exact:true})).toBeVisible();
       await nav.getByRole('button',{name:'Pending',exact:true}).click();
       await expect(root.getByRole('region',{name:'Pending plans'}).getByRole('button',{name:'Log in',exact:true})).toBeVisible();
       await nav.getByRole('button',{name:'Saved 1',exact:true}).click();
       await expect(root.getByRole('region',{name:'Saved events'})).toContainText('Saved creative workshop');
     }else{
       const error=root.getByRole('alert').filter({hasText:'Couldn’t load your bookings'});
       await expect(error).toBeVisible({timeout:20000});recover();await error.getByRole('button',{name:'Retry',exact:true}).click();
       await expect(nav.getByRole('button',{name:'Pending 3',exact:true})).toBeVisible();
       await expect(error).toHaveCount(0);
     }
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 // Standard details: one real booking form, accessible accordions, real data and
 // the same controls on touch tablets and laptops. All services are mocked.
 for(const [width,touch] of [[320,true],[390,true],[430,true],[768,true],[1024,true],[1366,false],[1797,false]]) await check('Simple event detail at '+width+'px'+(touch&&width>=768?' (touch)':''),async()=>{
   const ctx=await context(width,true,touch,1,'event-detail');
   try{
     const p=await ctx.newPage();
     const errors=[];p.on('pageerror',e=>errors.push(e.message));
     await p.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
     await p.goto(new URL('event/?id=ui-audit-demo-985',base).href,{waitUntil:'domcontentloaded'});
     const root=p.locator('[data-simple-event-detail]');
     await expect(root).toBeVisible({timeout:20000});
     const book=root.locator('#book'), form=book.locator('#booking-form');
     await expect(root.getByRole('heading',{name:'Board Games & Chai',exact:true})).toBeVisible();
     await expect(root.locator('.mg-event-facts')).toContainText('Riverfront');
     await expect(root.locator('.mg-event-facts')).toContainText('5:30 PM');
     await expect(root.locator('.ev-hero img')).toBeVisible();
     await expect(book).toHaveCount(1);
     await expect(form).toHaveCount(1);
     await isolation.assertPolishViewport(p,form,width);
     await expect(book).toContainText('Free booking');
     await expect(book).toContainText('7 of 10 seats left');
     await expect(book.getByRole('button',{name:'Log in to request a free seat'})).toBeVisible();
     await p.evaluate(()=>document.fonts.ready);
     await expect.poll(()=>root.locator('.ev-hero').evaluate(el=>{const t=getComputedStyle(el).transform;return t==='none'||new DOMMatrixReadOnly(t).isIdentity;}),{message:'Cover animation has settled'}).toBe(true);
     const geometry=await root.evaluate(el=>{
       const h=el.querySelector('.ev-head').getBoundingClientRect(),image=el.querySelector('.ev-hero').getBoundingClientRect(),book=el.querySelector('#book').getBoundingClientRect(),container=el.getBoundingClientRect();
       return {width:container.width,headingBottom:h.bottom,imageTop:image.top,imageBottom:image.bottom,imageRight:image.right,bookTop:book.top,bookLeft:book.left,overflow:document.documentElement.scrollWidth>innerWidth+1};
     });
     assert.equal(geometry.overflow,false,'Event detail horizontal overflow');
     assert.ok(geometry.width<=1120.5,'Page reading width');
     if(width>=768)assert.ok(geometry.headingBottom<=geometry.imageTop+1,'Wide heading order');
     else assert.ok(geometry.imageBottom<=geometry.headingBottom,'Phone gallery precedes summary');
     if(width>=900){assert.ok(geometry.imageRight<=geometry.bookLeft+1&&Math.abs(geometry.imageTop-geometry.bookTop)<=2,'Wide event columns overlap or are misaligned: '+JSON.stringify(geometry));}
     else assert.ok(geometry.imageBottom<=geometry.bookTop+1,'Phone/tablet cover and booking overlap');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/simple-event-'+(safari?'webkit':'chromium')+'-'+width+(touch&&width>=768?'-touch':'')+'.png'});
     const save=root.locator('button[aria-label="Save"]').first();
     await save.click();
     await expect(root.locator('button[aria-label="Remove from saved"]').first()).toHaveAttribute('aria-pressed','true');
     await p.reload();
     await expect(root.locator('button[aria-label="Remove from saved"]').first()).toHaveAttribute('aria-pressed','true');
     await root.getByRole('button',{name:'Share',exact:true}).click();
     const sharing=p.getByRole('dialog',{name:'Share event'});
     await expect(sharing).toBeVisible();
     await expect(sharing.getByRole('textbox',{name:'Share message'})).toHaveValue(/Board Games & Chai/);
     await sharing.getByRole('button',{name:'Close share dialog'}).click();
     await expect(sharing).toBeHidden();
     await expect(root.getByRole('heading',{name:width<768?'What you’ll do':'About the meetup'})).toBeVisible();
     await root.getByRole('button',{name:'Read more',exact:true}).click();
     await expect(root.locator('#event-intro')).toContainText('Final details are shared after confirmation.');
     const agenda=root.locator(width<768?'#phone-agenda':'#unfolds');
     if(width>=768){await expect(agenda).not.toHaveAttribute('open','');await agenda.locator('summary').click();await expect(agenda).toHaveAttribute('open','');}
     await expect(agenda).toContainText('Wrap up together');
     if(width<768){
       await root.getByRole('button',{name:'The plan',exact:true}).click();
       await expect(root.locator('#event-details-panel')).toBeHidden();
       await expect(root.locator('#event-plan-panel')).toBeVisible();
       await expect(book).toBeVisible();
     }
     await expect(root.locator('#host')).toContainText('Fixture Host');
     await expect(root.locator('#going')).toHaveAttribute('open','');
     await expect(root.locator('#going')).toContainText('Only profile photos are shown');
     const where=root.locator('#where');
     await expect(where).toContainText('Venue and arrival details will be shared once the meeting arrangements are confirmed.');
     await expect(where.getByRole('link',{name:/View the public location in Google Maps/})).toHaveAttribute('href',/google.com\/maps/);
     await expect(where.getByText('Area map',{exact:true})).toBeVisible();
     if(width<768)await root.getByRole('button',{name:'FAQs',exact:true}).click();
     const instructions=root.locator('#before');
     await expect(instructions).toContainText('Arrive 10 minutes early');
     const confirmation=instructions.locator('details').filter({hasText:'How does my seat get confirmed?'});
     await confirmation.locator('summary').click();
     await expect(confirmation).toContainText('There is no booking fee.');
     await instructions.locator('details').filter({hasText:'Where’s my QR pass?'}).locator('summary').click();
     await expect(instructions).toContainText('show the QR at check-in');
     const related=root.locator('details').filter({has:p.locator('summary').filter({hasText:'More plans to try'})}).last();
     await expect(related.locator('summary').filter({hasText:'More plans to try'})).toBeVisible();
     if(!await related.evaluate(el=>el.open))await related.locator('summary').filter({hasText:'More plans to try'}).click();
     await expect(related.getByRole('link',{name:'Explore all →'})).toBeVisible();
     if(width<768){
       const grid=related.locator('.grid'),cards=grid.locator(':scope > .card');
       await expect(cards.first()).toBeVisible();
       await cards.first().scrollIntoViewIfNeeded();
       await expect.poll(()=>cards.evaluateAll(rows=>rows.every(card=>{
         const parent=card.parentElement.getBoundingClientRect(),r=card.getBoundingClientRect();
         const poster=card.querySelector('.poster').getBoundingClientRect();
         const body=card.querySelector('.card-body').getBoundingClientRect();
         const title=card.querySelector('h3'),copy=title.getBoundingClientRect();
         const range=document.createRange();range.selectNodeContents(title);
         const titleFits=[...range.getClientRects()].every(line=>line.left>=copy.left-1&&line.right<=copy.right+1&&line.bottom<=copy.bottom+1);
         const save=card.querySelector('.save-btn')?.getBoundingClientRect();
         const date=card.querySelector('.dbadge')?.getBoundingClientRect();
         const safeSave=!save||(save.width>=44&&save.height>=44&&save.left>=poster.left-1&&save.right<=poster.right+1&&save.bottom<=poster.bottom+1&&(!date||save.top>=date.bottom-1));
         return r.width>=parent.width-2&&poster.width>=88-1&&poster.right<=body.left+1&&body.right<=r.right+1&&body.width>poster.width&&card.scrollWidth<=card.clientWidth+1&&titleFits&&safeSave;
       })),{message:'More Plans phone tickets must use the full row with cover and readable details side by side'}).toBe(true);
       const long=cards.filter({hasText:'Long Evening Creative Workshop and Social Meetup'});
       await expect(long).toContainText('₹499');
       await expect(long.locator('.cf-price')).toBeVisible();
       await expect(long.locator('.card-stats')).toBeVisible();
       await expect(long.locator('.card-link')).toHaveAttribute('href',/event\/\?id=ui-audit-demo-986/);
       await expect(long.getByRole('button',{name:'Save'})).toBeVisible();
       if(process.env.UI_AUDIT_SCREENSHOT_DIR){
         await p.evaluate(()=>document.fonts.ready);
         await related.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/more-plans-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled'});
       }
     }

     const dates=root.locator('[aria-labelledby="more-dates-heading"]');
     await expect(dates.getByRole('link').first()).toHaveAttribute('href',/event\/\?id=ui-audit-demo-1005/);
     // While the card and footer are out of view, the floating booking link is
     // available. It returns to the single form and then hides; no seat request.
     await p.evaluate(()=>{const b=document.querySelector('#book');window.scrollTo({top:b.getBoundingClientRect().bottom+scrollY+24,behavior:'instant'});});
     if(width<768)await root.getByRole('button',{name:'Details',exact:true}).click();
     const bar=root.locator('.mobile-book');
     await expect(bar).toHaveAttribute('aria-hidden','false');
     await expect.poll(()=>bar.evaluate(el=>{const b=el.getBoundingClientRect(),a=el.querySelector('a').getBoundingClientRect(),p=el.firstElementChild.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+1&&b.bottom<=innerHeight&&p.right<=a.left+1&&a.height>=44&&el.scrollWidth<=el.clientWidth+1;}),{message:'Floating booking shortcut overlaps or overflows'}).toBe(true);
     await bar.locator('a[href="#book"]').click();
     await expect(p).toHaveURL(/#book$/);
     await expect(bar).toHaveAttribute('aria-hidden','true');
     await p.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
     await expect(bar).toHaveAttribute('aria-hidden','true');
     await expect(root.locator('#book')).toHaveCount(1);
     assert.deepEqual(errors.filter(e=>!e.includes('ResizeObserver loop completed')),[],'Event detail page errors');
   }finally{await ctx.close()}
 });
 await check('Reference requested event status and private access at 390px',async()=>{
   const ctx=await context(390,true,true,1,'event-detail');
   const uid='10000000-0000-4000-8000-000000000001';
   const user={id:uid,email:'reference-fixture@example.invalid',aud:'authenticated',role:'authenticated',created_at:'2024-01-01T00:00:00Z',app_metadata:{provider:'email'},user_metadata:{full_name:'Reference Member'}};
   const exp=Math.floor(Date.now()/1000)+3600,b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
   const session={access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:uid,role:'authenticated',aud:'authenticated',exp,aal:'aal2',session_id:uid})+'.fixture',refresh_token:'mock-reference',expires_in:3600,expires_at:exp,token_type:'bearer',user};
   await ctx.addInitScript(({session,uid})=>{
     for(const project of ['localfixture','fixtureqa','xzpujadspyhrtassekkd'])localStorage.setItem('sb-'+project+'-auth-token',JSON.stringify(session));
     localStorage.setItem('mt-setup-skip-'+uid,String(Date.now()+3600000));localStorage.setItem('minglos-notify-dismissed:'+uid,'1');
   },{session,uid});
   await ctx.route('**/*',async r=>{
     const req=r.request(),url=new URL(req.url());if(!url.hostname.endsWith('.supabase.co'))return r.fallback();
     const headers={'Access-Control-Allow-Origin':u.origin,'Access-Control-Allow-Headers':req.headers()['access-control-request-headers']||'*','Access-Control-Allow-Methods':'GET,POST,HEAD,OPTIONS'};
     if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
     const me={id:uid,display_name:'Reference Member',city_slug:'ahmedabad',avatar_url:null,profile_score:72,role:'member',is_host:false,profile_complete:true,phone_verified:true,email_verified:true};
     const fixture={me,my_team_access:null,my_host:null,user,user_private:{full_name:'Reference Member',phone:'+919876543210'},plan_requests:[{id:12345,plan_ref:'ui-audit-demo-985',status:'pending',party_size:1,paid_at:null,paid_amount:null,refund_status:null,auto_closed_at:null,is_complimentary:false,created_at:'2026-12-30T05:00:00Z'}]};
     const endpoint=url.pathname.split('/').pop();if(Object.hasOwn(fixture,endpoint))return r.fulfill({status:200,headers,json:fixture[endpoint]});return r.fallback();
   });
   try{
     const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
     await p.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
     await p.goto(new URL('event/?id=ui-audit-demo-985',base).href,{waitUntil:'domcontentloaded'});
     const root=p.locator('[data-simple-event-detail]'),book=root.locator('#book'),tabs=root.getByRole('navigation',{name:'Event information'});
     await expect(book.getByText('Request received',{exact:true})).toBeVisible({timeout:20000});
     await expect(book.locator('a[href*="/ticket/"]')).toHaveCount(0);
     await expect.poll(()=>root.evaluate(el=>el.querySelector('#book').getBoundingClientRect().bottom<=el.querySelector('nav[aria-label="Event information"]').getBoundingClientRect().top+1),{message:'Existing request status must precede the information tabs'}).toBe(true);
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await book.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/reference-requested-'+(safari?'webkit':'chromium')+'.png'});
     await tabs.getByRole('button',{name:'The plan',exact:true}).click();
     await expect(root.locator('#where')).toBeVisible();
     await expect(root.locator('#where')).toContainText('Venue and arrival details will be shared once the meeting arrangements are confirmed.');
     assert.deepEqual(errors,[]);
   }finally{await ctx.close()}
 });
 for(const width of [390,1366]) await check('Simple event full and closed booking states at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'event-detail');
   try{
     const p=await ctx.newPage();await p.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
     await p.goto(new URL('event/?id=ui-audit-demo-986',base).href,{waitUntil:'domcontentloaded'});
     const root=p.locator('[data-simple-event-detail]'),book=root.locator('#book');
     await expect(book).toContainText('₹499',{timeout:20000});
     await expect(book).toContainText('Women only');
     await expect(book).toContainText('Waitlist open');
     await expect(book).toContainText('₹0 due now');
     await expect(book.getByRole('button',{name:'Log in to join the waiting list'})).toBeVisible();
     await expect(book.getByRole('link',{name:'Refund rules'})).toBeVisible();
     assert.ok(await book.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Paid booking card overflows');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/simple-event-full-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
     await p.goto(new URL('event/?id=ui-audit-demo-987',base).href,{waitUntil:'domcontentloaded'});
     await expect(book).toContainText('Registration closed',{timeout:20000});
     await expect(book.locator('#booking-form')).toHaveCount(0);
     await expect(book.getByRole('link',{name:/See what's on/})).toBeVisible();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 for(const width of [390,1366]) await check('Protected BollyTech event layout at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'event-special');
   try{
     const p=await ctx.newPage();await p.clock.setFixedTime(new Date('2026-12-30T05:30:00Z'));
     const ref=process.env.UI_AUDIT_SPECIAL_REF||(local?'x1139-bhilwara-20261226':'x1221-bhilwara-20261226');
     await p.goto(new URL('event/?id='+ref,base).href,{waitUntil:'domcontentloaded'});
     const book=p.locator('#book');
     await expect(book.getByText('Choose your pass',{exact:true})).toBeVisible({timeout:20000});
     await expect(p.locator('[data-simple-event-detail]')).toHaveCount(0);
     await expect(book.getByRole('radio')).toHaveCount(3);
     await expect(p.locator('.ev-hero img')).toBeVisible();
     if(width<700){
       await expect(p.locator('[data-special-event-detail]')).toHaveCSS('background-color','rgb(255, 255, 255)');
       await book.scrollIntoViewIfNeeded();
       await expect(p.locator('.mobile-book')).toHaveAttribute('aria-hidden','true');
     }
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/protected-bollytech-'+(safari?'webkit':'chromium')+'-'+width+'.png'});
   }finally{await ctx.close()}
 });
 // Login runs in the normal staging browser gate. All external requests in these
 // fixture contexts are intercepted; no real account, email or WhatsApp is used.
 for (const [width,touch] of [[320,true],[390,true],[430,true],[768,true],[1024,true],[1366,false],[1797,false]]) await check('Simple login layout and validation at '+width+'px',async()=>{
   const ctx=await context(width,true,touch);
   try {
     const p=await ctx.newPage(),errors=[];
     p.on('pageerror',error=>errors.push(error.message));
     const response=await p.goto(new URL('login/',base).href,{waitUntil:'domcontentloaded',timeout:30000});
     assert.ok(response?.ok());
     const card=p.locator('.login-layout .auth-card');
     await p.waitForLoadState('networkidle');
     const emailToggle=card.getByRole('button',{name:'Log in with email instead',exact:true});
     const wa=card.getByRole('button',{name:'Log in with WhatsApp',exact:true});
     const google=card.getByRole('button',{name:'Continue with Google',exact:true});
     const logo=card.locator('.login-brand-mark [data-minglos-wordmark]');
     await expect(logo).toBeVisible();
     await expect(logo).toHaveCSS('color','rgb(45, 101, 173)');
     await expect(logo.locator('path[fill="#FFD23B"]')).toBeVisible();
     if(process.env.UI_AUDIT_EXPECT_WHATSAPP==='1') await expect(wa).toBeVisible();
     if(process.env.UI_AUDIT_EXPECT_GOOGLE==='1'||local) await expect(google).toBeVisible();
     if(await emailToggle.isVisible()){
       await expect(card.getByRole('heading',{name:'Log in or sign up',exact:true})).toBeVisible();
       await expect(card.getByLabel('Email',{exact:true})).toHaveCount(0);
       await expect(card.getByLabel('WhatsApp number')).toHaveCount(0);
       const choices=[];
       for(const control of [wa,google,emailToggle]){
         if(await control.isVisible()){
           if(control===google){
             const available=await google.getAttribute('data-google-available');
             assert.ok(available==='true'||available==='false','Google provider must declare its availability');
             if(available==='false'){
               await expect(google).toBeDisabled();
               await expect(google).toHaveAttribute('aria-describedby','google-unavailable-note');
               await expect(card.locator('#google-unavailable-note')).toBeVisible();
             }else await expect(google).toBeEnabled();
           }else await expect(control).toBeEnabled();
           const rect=await control.boundingBox();assert.ok(rect.height>=44);choices.push(rect.y);
         }
       }
       assert.deepEqual(choices,[...choices].sort((a,b)=>a-b),'Provider order must be WhatsApp, Google, email');
       if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/provider-picker-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled',fullPage:true});
       await emailToggle.click();
       await expect(card.getByLabel('Email',{exact:true})).toBeFocused();
     }
     await expect(card.locator('.login-intro')).toHaveCount(1);
     if(width < 768){
       const mark=p.locator('header.site-header [data-minglos-wordmark]');
       await p.emulateMedia({reducedMotion:'no-preference'});
       await expect(mark.locator('[data-wordmark-slot]')).not.toHaveCSS('animation-name','none');
       const bounds=await mark.evaluate(el=>{
         for(const a of el.getAnimations({subtree:true})){a.pause();a.currentTime=1300;}
         const [left,right]=Array.from(el.querySelectorAll('svg'),svg=>svg.getBoundingClientRect());
         const city=el.closest('header').querySelector('.city-btn').getBoundingClientRect();
         return {x:left.left,end:right.right,city:city.left,gap:right.left-left.right};
       });
       assert.ok(bounds.gap>12 && bounds.x>=0 && bounds.end+2<=bounds.city,
         'Open logo must fit between viewport and city button '+JSON.stringify(bounds));
       await p.emulateMedia({reducedMotion:'reduce'});
     }
     await expect(p.locator('.login-desktop-note')).toHaveCount(0);
     await expect(card).toHaveCSS('opacity','1');
     await expect(card).toHaveCSS('background-color','rgb(255, 255, 255)');
     await expect(card).toHaveCSS('background-image','none');
     await expect(card.getByRole('tab',{name:'Log in',exact:true})).toHaveCSS('background-color','rgb(35, 74, 133)');
     await expect(card.getByRole('link',{name:'terms',exact:true})).toHaveAttribute('href',u.pathname+'about/#terms');
     await expect(card.getByRole('link',{name:'house rules',exact:true})).toHaveAttribute('href',u.pathname+'safety/');
     const email=card.getByLabel('Email',{exact:true});
     const password=card.getByLabel('Password',{exact:true});
     const login=card.getByRole('button',{name:'Log in →',exact:true});
     for(const control of [email,password,login,card.getByRole('tab',{name:'Log in',exact:true}),card.getByRole('tab',{name:'Sign up',exact:true}),card.getByRole('button',{name:'Show password'}),card.getByRole('button',{name:'Forgot password?'})]){
       await expect(control).toBeVisible();
       const target=await control.evaluate(el=>({label:el.getAttribute('aria-label')||el.getAttribute('type')||el.textContent?.trim(),height:el.getBoundingClientRect().height}));
       assert.ok(target.height>=44,'Login tap target too short: '+JSON.stringify(target));
     }
     const layout=await card.evaluate(e=>({width:e.getBoundingClientRect().width,center:e.getBoundingClientRect().left+e.getBoundingClientRect().width/2,viewport:document.documentElement.clientWidth,overflow:e.scrollWidth>e.clientWidth+1}));
     assert.ok(layout.width<=480.5 && Math.abs(layout.center-layout.viewport/2)<=3,'Login card not centered or too wide');
     assert.equal(layout.overflow,false);
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Login page overflows');
     const snap=async name=>{
       if(process.env.UI_AUDIT_SCREENSHOT_DIR){
         await p.evaluate(()=>document.fonts.ready);
         await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/'+name+'-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled',fullPage:true});
       }
     };
     await snap('simple-login');
     await login.click();
     await expect(card.getByRole('status').filter({hasText:'Enter a valid email address.'})).toBeVisible();
     await email.fill('fixture@example.invalid');
     await password.fill('short');
     await login.click();
     await expect(card.getByRole('status').filter({hasText:'Password must be at least 8 characters.'})).toBeVisible();
     await card.getByRole('button',{name:'Show password'}).click();
     await expect(password).toHaveAttribute('type','text');
     await card.getByRole('button',{name:'Hide password'}).click();
     await expect(password).toHaveAttribute('type','password');
     await card.getByRole('tab',{name:'Sign up'}).click();
     await expect(card.getByRole('tab',{name:'Sign up'})).toHaveAttribute('aria-selected','true');
     await expect(card.getByRole('tab',{name:'Sign up'})).toHaveCSS('background-color','rgb(35, 74, 133)');
     await expect(password).toHaveAttribute('autocomplete','new-password');
     await password.fill('fixture-password');
     await card.getByRole('button',{name:/Create account/}).click();
     await expect(card.getByRole('status').filter({hasText:"Please confirm you're 18 or older"})).toBeVisible();
     await snap('simple-login-signup');
     await card.getByRole('tab',{name:'Log in',exact:true}).click();
     await card.getByRole('button',{name:'Forgot password?'}).click();
     await expect(password).toHaveCount(0);
     await expect(card.getByRole('button',{name:/Send reset link/})).toBeVisible();
     await snap('simple-login-forgot');
     await card.getByRole('button',{name:/Back to log in/}).click();
     await expect(login).toBeVisible();
     const back=card.getByRole('button',{name:/Other login methods/});
     if(await back.isVisible()){await back.click();await expect(emailToggle).toBeFocused();await expect(card.getByLabel('Email',{exact:true})).toHaveCount(0);}
     assert.deepEqual(errors,[],'Unexpected login page errors');
   }finally{await ctx.close()}
 });
 await check('Google login option uses staging configuration, no real OAuth',async()=>{
   const ctx=await context(390,true,true);
   const destinations=[];
   try {
     await ctx.route(/\/auth\/v1\/authorize(?:\?|$)/,async r=>{
       destinations.push(new URL(r.request().url()));
       return r.fulfill({status:200,contentType:'text/html',body:'Synthetic OAuth destination'});
     });
     const p=await open(ctx,'login/');const card=p.locator('.login-layout .auth-card');
     await p.waitForLoadState('networkidle');
     await expect(card).toBeVisible({timeout:15000});
     const google=card.getByRole('button',{name:'Continue with Google',exact:true});
     if(process.env.UI_AUDIT_EXPECT_GOOGLE==='1') await expect(google).toBeVisible({timeout:15000});
     else if(!await google.isVisible()) return;
     const available=await google.getAttribute('data-google-available');
     if(available==='true' && !local){
       await google.click();await expect.poll(()=>destinations.length).toBe(1);
       assert.equal(destinations[0].searchParams.get('provider'),'google');
       assert.ok(destinations[0].searchParams.get('redirect_to')?.includes('/meetra-staging/login/'));
     }else if(available==='false'){
       await expect(google).toBeDisabled();await expect(card.locator('#google-unavailable-note')).toContainText('Google sign-in is currently unavailable on staging');await expect(google).toHaveAttribute('aria-describedby','google-unavailable-note');
       assert.equal(destinations.length,0);
     }
   }finally{await ctx.close();}
 });
 await check('Simple login mocked incorrect credentials, signup and reset feedback',async()=>{
   const ctx=await context(390,true,true);
   const calls=[];
   try{
     await ctx.route(/\/auth\/v1\/(token|signup|recover)(?:\?|$)/,async r=>{
       const headers={'Access-Control-Allow-Origin':u.origin,'Access-Control-Allow-Headers':r.request().headers()['access-control-request-headers']||'authorization,apikey,content-type,x-client-info,x-supabase-api-version','Access-Control-Allow-Methods':'POST,OPTIONS'};
       if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
       assert.equal(r.request().method(),'POST');
       const endpoint=new URL(r.request().url()).pathname.split('/').pop();
       calls.push(endpoint);
       if(endpoint==='recover') return r.fulfill({status:200,headers,json:{}});
       return r.fulfill({status:400,headers,json:{code:400,message:endpoint==='token'?'Invalid login credentials':'User already registered'}});
     });
     const p=await open(ctx,'login/');
     const card=p.locator('.login-layout .auth-card');
     await p.waitForLoadState('networkidle');
     const emailToggle=card.getByRole('button',{name:'Log in with email instead',exact:true});
     if(await emailToggle.isVisible()) await emailToggle.click();
     await card.getByLabel('Email',{exact:true}).fill('fixture@example.invalid');
     await card.getByLabel('Password',{exact:true}).fill('fixture-password');
     await card.getByRole('button',{name:'Log in →',exact:true}).click();
     await expect(card.getByRole('status').filter({hasText:'Wrong email or password.'})).toBeVisible();
     await card.getByRole('tab',{name:'Sign up'}).click();
     await card.getByRole('checkbox').check();
     await card.getByRole('button',{name:/Create account/}).click();
     await expect(card.getByRole('status').filter({hasText:'This email already has an account.'})).toBeVisible();
     await card.getByRole('tab',{name:'Log in',exact:true}).click();
     await card.getByRole('button',{name:'Forgot password?'}).click();
     await card.getByRole('button',{name:/Send reset link/}).click();
     await expect(card.getByRole('status').filter({hasText:'If that email has an account, a reset link is on its way.'})).toBeVisible();
     assert.deepEqual(calls,['token','signup','recover']);
   }finally{await ctx.close()}
 });
 for(const width of [320,390,1366]) await check('Renflair WhatsApp OTP login at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768);
   const calls=[], errors=[]; let phase="open login",p;
   try{
     await ctx.route(/\/auth\/v1\/(otp|verify)(?:\?|$)/,async r=>{
       const headers={'Access-Control-Allow-Origin':u.origin,'Access-Control-Allow-Headers':r.request().headers()['access-control-request-headers']||'authorization,apikey,content-type,x-client-info,x-supabase-api-version','Access-Control-Allow-Methods':'POST,OPTIONS'};
       if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
       assert.equal(r.request().method(),'POST');
       const body=r.request().postDataJSON(),endpoint=new URL(r.request().url()).pathname.split('/').pop();
       calls.push({endpoint,body});
       if(endpoint==='otp')return r.fulfill({status:200,headers,json:{}});
       return r.fulfill({status:403,headers,json:{code:'otp_expired',message:'Token has expired or is invalid'}});
     });
     p=await ctx.newPage(); p.on('pageerror',e=>errors.push(e.message)); await p.clock.setFixedTime(new Date());
     await p.goto(new URL('login/#whatsapp-test',base).href,{waitUntil:'domcontentloaded'});
     const card=p.locator('.login-layout .auth-card');
     await p.waitForLoadState('networkidle');
     const wa=card.getByRole('button',{name:'Log in with WhatsApp',exact:true});
     if(!await wa.isVisible()){
       assert.notEqual(process.env.UI_AUDIT_EXPECT_WHATSAPP,'1','Expected staging WhatsApp feature flag enabled');
       assert.equal(calls.length,0); return;
     }
     phase='open WhatsApp form';
     await wa.click();
     const send=card.getByRole('button',{name:/^(Get my code on WhatsApp|Send WhatsApp code)$/});
     await send.click(); await expect(card.getByRole('status').filter({hasText:'Enter a valid 10-digit'})).toBeVisible();
     await card.getByLabel('WhatsApp number').fill('9876543210');
     await expect(card.getByRole('status').filter({hasText:'Enter a valid 10-digit'})).toHaveCount(0);
     await expect(card.getByText('New to Minglos?',{exact:false})).toBeVisible();
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/renflair-phone-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled'});
     phase='send code'; await send.click();
     await expect(card.getByLabel('Verification code')).toBeVisible();
     assert.equal(calls[0].body.phone,'+919876543210'); assert.equal(calls[0].body.create_user,true,'WhatsApp OTP must allow both first-time signup and existing-account login'); assert.equal(calls[0].body.channel,'sms');
     await expect(card.getByRole('button',{name:/Resend in/})).toBeDisabled();
     await card.getByLabel('Verification code').fill('12345'); await card.getByRole('button',{name:'Verify and continue'}).click();
     await expect(card.getByRole('status').filter({hasText:'Enter the 6-digit code'})).toBeVisible();
     phase='reject invalid code'; await card.getByLabel('Verification code').fill('012345'); await card.getByRole('button',{name:'Verify and continue'}).click();
     await expect(card.getByRole('status').filter({hasText:'incorrect or expired'})).toBeVisible();
     assert.equal(calls[1].body.token,'012345'); assert.equal(calls[1].body.type,'sms');
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'OTP view overflows');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/renflair-code-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled'});
     phase='resend at 89 seconds'; const sentAt=await p.evaluate(()=>Date.now());
     await p.clock.setFixedTime(new Date(sentAt+89000));
     await expect(card.getByRole('button',{name:'Resend in 1s'})).toBeDisabled();
     assert.equal(calls.filter(c=>c.endpoint==='otp').length,1,'OTP sent before 90-second cooldown');
     phase='resend at 90 seconds'; await p.clock.setFixedTime(new Date(sentAt+90000));
     await expect(card.getByRole('button',{name:'Resend code'})).toBeEnabled();
     await card.getByRole('button',{name:'Resend code'}).click();
     await expect.poll(()=>calls.filter(c=>c.endpoint==='otp').length).toBe(2);
     phase='change number'; await card.getByRole('button',{name:'Change number'}).click(); await expect(card.getByLabel('WhatsApp number')).toBeVisible();
     phase='back to login';
     await card.getByRole('button',{name:/Other login methods/}).click();
     await expect(wa).toBeFocused();
     await wa.click();
     await card.getByLabel('WhatsApp number').fill('9876543210');
     await expect(card.getByRole('button',{name:/Try again in/})).toBeDisabled();
     await p.reload();
     await expect(wa).toBeVisible();await wa.click();
     await card.getByLabel('WhatsApp number').fill('9876543210');
     await expect(card.getByRole('button',{name:/Try again in/})).toBeDisabled();
     assert.equal(calls.filter(c=>c.endpoint==='otp').length,2,'Reload or back bypassed browser cooldown');
     assert.deepEqual(errors,[],'Unexpected OTP page errors');
   }catch(e){
     if(p&&process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/renflair-failure-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled'}).catch(()=>{});
     throw Error(phase+' | '+e.message);
   }finally{await ctx.close()}
 });
 for (const existing of [false,true]) await check('Renflair '+(existing?'existing member keeps session and destination':'new WhatsApp member must verify email before continuing'),async()=>{
   const ctx=await context(390,true,true);
   const id=existing?'10000000-0000-4000-8000-000000000071':'10000000-0000-4000-8000-000000000072';
   const memberId=existing?'20000000-0000-4000-8000-000000000071':'20000000-0000-4000-8000-000000000072';
   const phone=existing?'919876543210':'919876543211';
   const user={id,phone,aud:'authenticated',role:'authenticated',created_at:existing?'2024-01-01T00:00:00Z':new Date().toISOString(),phone_confirmed_at:new Date().toISOString(),app_metadata:{provider:existing?'email':'phone',providers:existing?['email','phone']:['phone']},user_metadata:{},...(existing?{email:'existing-fixture@example.invalid',email_confirmed_at:'2024-01-01T00:00:00Z'}:{})};
   const avatar=existing?new URL('images/brand/compact.webp',base).href:null, me={id:memberId,display_name:existing?'Existing Fixture':'New member',city_slug:existing?'ahmedabad':null,avatar_url:avatar,profile_score:existing?70:10,role:'member',is_host:false,profile_complete:existing,phone_verified:true,email_verified:existing};
   const priv={full_name:existing?'Existing Fixture':null,phone:'+'+phone,email:user.email??null,instagram_url:null};
   const calls=[],errors=[];
   try {
     await ctx.route('**/*',async r=>{
       const req=r.request(),url=new URL(req.url());
       if(!url.hostname.endsWith('.supabase.co'))return r.fallback();
       const headers={'Access-Control-Allow-Origin':u.origin,'Access-Control-Allow-Headers':req.headers()['access-control-request-headers']||'*','Access-Control-Allow-Methods':'GET,POST,HEAD,OPTIONS'};
       if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
       const endpoint=url.pathname.split('/').pop();
       if(url.pathname.includes('/auth/v1/')){
         if(endpoint==='otp'){calls.push(['otp',req.postDataJSON()]);return r.fulfill({status:200,headers,json:{}})}
         if(endpoint==='verify'){
           calls.push(['verify',req.postDataJSON()]);
           const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;
           return r.fulfill({status:200,headers,json:{access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:id,role:'authenticated',aud:'authenticated',exp,aal:'aal1',session_id:id})+'.fixture',refresh_token:'synthetic-whatsapp',expires_in:3600,expires_at:exp,token_type:'bearer',user}});
         }
         if(endpoint==='user'&&req.method()==='GET')return r.fulfill({status:200,headers,json:user});
       }
       const fixture={me,user_private:priv,users:{...me,avatar_url:avatar},my_team_access:null,my_host:null,plan_requests:[]};
       if(Object.hasOwn(fixture,endpoint))return r.fulfill({status:200,headers,json:fixture[endpoint]});
       return r.fallback();
     });
     const p=await open(ctx,'login/#whatsapp-test');p.on('pageerror',e=>errors.push(e.message));
     const card=p.locator('.login-layout .auth-card'),wa=card.getByRole('button',{name:'Log in with WhatsApp'});
     await p.waitForLoadState('networkidle');
     if(!await wa.isVisible()){assert.notEqual(process.env.UI_AUDIT_EXPECT_WHATSAPP,'1');return}
     await wa.click();
     await card.getByLabel('WhatsApp number').fill(phone.slice(2));
     await card.getByRole('button',{name:/^(Get my code on WhatsApp|Send WhatsApp code)$/}).click();
     await expect(card.getByLabel('Verification code')).toBeVisible();
     assert.equal(calls[0][1].create_user,true,'Native phone OTP must support safe first-time signup');
     assert.equal(calls[0][1].phone,'+'+phone);
     await card.getByLabel('Verification code').fill('012345');await card.getByRole('button',{name:'Verify and continue'}).click();
     if(existing) await expect(p).toHaveURL(/\/events\//,{timeout:20000});
     else {
       await expect(p).toHaveURL(/\/profile\/\?contact=1/,{timeout:20000});
       await expect(p.getByRole('heading',{name:'Contact details'})).toBeVisible();
       await expect(p.getByLabel('WhatsApp number')).toHaveAttribute('readonly','');
       await expect(p.getByRole('button',{name:'Send email verification'})).toBeVisible();
       await p.getByRole('button',{name:'Save and continue'}).click();
       await expect(p.locator('.welcome-card').getByRole('alert')).toContainText('Verify your email');
       await expect(p).toHaveURL(/\/profile\/\?contact=1/);
     }
     const stored=await p.evaluate(()=>Object.keys(localStorage).filter(k=>/^sb-.*-auth-token$/.test(k)).map(k=>JSON.parse(localStorage.getItem(k)).user?.id));
     assert.ok(stored.length&&stored.every(v=>v===id),'OTP session must remain the verified identity');
     assert.deepEqual(calls.map(c=>c[0]),['otp','verify']); assert.deepEqual(errors,[]);
   }finally{await ctx.close()}
 });
 await check('Renflair profile rejects mismatched OTP session',async()=>{
   const {ctx}=await plansContext(390,true,'unverified');
   const uid='10000000-0000-4000-8000-000000000041',other='10000000-0000-4000-8000-000000000042';
   const errors=[],calls=[];
   try{
     await ctx.route(/\/auth\/v1\/(user|verify)(?:\?|$)/,async r=>{
       const req=r.request(),endpoint=new URL(req.url()).pathname.split('/').pop();
       const headers={'Access-Control-Allow-Origin':u.origin,'Access-Control-Allow-Headers':req.headers()['access-control-request-headers']||'*','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS'};
       if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
       if(req.method()==='GET') return r.fallback();
       calls.push([endpoint,req.postDataJSON()]);
       const user={id:endpoint==='verify'?other:uid,email:'fixture@example.invalid',phone:'919876543210',aud:'authenticated',role:'authenticated',created_at:'2024-01-01T00:00:00Z',app_metadata:{provider:'email'},user_metadata:{}};
       if(endpoint==='user')return r.fulfill({status:200,headers,json:user});
       const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;
       return r.fulfill({status:200,headers,json:{access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:other,role:'authenticated',aud:'authenticated',exp,aal:'aal1',session_id:other})+'.fixture',refresh_token:'fixture-other',expires_in:3600,token_type:'bearer',user}});
     });
     const p=await open(ctx,'profile/');p.on('pageerror',e=>errors.push(e.message)); await p.clock.setFixedTime(new Date());
     const root=p.locator('[data-ui-polish="profile"]');await expect(root).toBeVisible({timeout:20000});
     const send=root.getByRole('button',{name:'Send WhatsApp OTP'});
     if(!await send.isVisible()){assert.notEqual(process.env.UI_AUDIT_EXPECT_WHATSAPP,'1','Expected profile verification enabled');return;}
     await send.click();await expect(root.getByLabel('Verification code')).toBeVisible();
     const sentAt=await p.evaluate(()=>Date.now()); await expect(root.getByRole('button',{name:'Resend in 90s'})).toBeDisabled();
     assert.equal(calls[0][0],'user');assert.equal(calls[0][1].phone,'+919876543210');
     await root.getByLabel('Verification code').fill('012345');await root.getByRole('button',{name:'Verify code'}).click();
     await expect(root.getByRole('status').filter({hasText:'incorrect or expired'})).toBeVisible();
     assert.equal(calls[1][0],'verify');assert.equal(calls[1][1].type,'phone_change');
     const stored=await p.evaluate(()=>Object.keys(localStorage).filter(k=>/^sb-.*-auth-token$/.test(k)).map(k=>JSON.parse(localStorage.getItem(k)).user?.id));
     assert.ok(stored.length>0&&stored.every(id=>id===uid),'Shared auth session replaced with mismatched UID');
     await expect(root.locator('#phone')).toHaveAttribute('readonly','');
     await p.clock.setFixedTime(new Date(sentAt+89000));
     await expect(root.getByRole('button',{name:'Resend in 1s'})).toBeDisabled();
     assert.equal(calls.filter(c=>c[0]==='user').length,1,'Profile OTP sent before 90-second cooldown');
     await p.clock.setFixedTime(new Date(sentAt+90000));
     await expect(root.getByRole('button',{name:'Resend code'})).toBeEnabled();
     await root.getByRole('button',{name:'Resend code'}).click();
     await expect.poll(()=>calls.filter(c=>c[0]==='user').length).toBe(2);
     await root.getByRole('button',{name:'Cancel',exact:true}).click();await expect(root.locator('#phone')).not.toHaveAttribute('readonly','');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/renflair-profile-'+(safari?'webkit':'chromium')+'.png',animations:'disabled'});
     assert.deepEqual(errors,[]);
   }finally{await ctx.close()}
 });
 // Follow the actual desktop menu across client navigation and direct loads.
 await check('Landing navbar persists across laptop routes',async()=>{
   const ctx=await context(1366,true,false,1,'schedule');
   try {
     const p=await open(ctx,'');
     const header=p.locator('header.site-header');
     const bar=header.getByRole('navigation',{name:'Main',exact:true});
     const labels=['Plans','Discover','Things to do','Games','Guides','Partner','Host','About'];
     const navWidth=await header.locator('.nav.wrap').evaluate(el=>el.offsetWidth);
     async function verify(label){
       await expect(header.locator('[data-minglos-wordmark]')).toHaveCSS('color','rgb(255, 255, 255)');
       await expect.poll(()=>header.locator('.nav.wrap').evaluate(el=>el.offsetWidth)).toBe(navWidth);
       await expect(bar.locator('a')).toHaveText(labels);
       await expect(bar).toHaveCSS('backdrop-filter',/blur/);
       await expect(bar.getByRole('link',{name:label,exact:true})).toHaveAttribute('aria-current',/page|location/);
       await expect(header.locator('.home-plans')).toBeVisible();
       await expect(bar.locator('.home-nav-glass')).toBeVisible();
       assert.ok(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Laptop menu clipped');
     }
     await verify('Plans');
     for(const [label,route] of [['Games','games/'],['Discover','swipe/'],['Guides','guides/'],['Partner','partners/'],['About','about/']]){
       await bar.getByRole('link',{name:label,exact:true}).click();
       await expect(p).toHaveURL(new URL(route,base).href);
       await verify(label);
     }
     await p.reload({waitUntil:'domcontentloaded'});await verify('About');
     await p.goBack();await verify('Partner');
     await bar.getByRole('link',{name:'Things to do',exact:true}).click();
     await expect(p).toHaveURL(new URL('#around-city',base).href);
     await verify('Things to do');
     await header.locator('.home-plans').click();
     await expect(p).toHaveURL(new URL('saved/',base).href);
     await expect(header.locator('.home-plans')).toHaveAttribute('aria-current','page');
     await expect(bar.locator('a')).toHaveText(labels);
     await bar.getByRole('link',{name:'Plans',exact:true}).click();
     await expect(p).toHaveURL(new URL('#deck',base).href);
     await verify('Plans');
   } finally {await ctx.close()}
 });
 await check('Member ID, Journey and quest palette source guards',async()=>{
   const [card,cardCss,art,journey,ux,publicCss]=await Promise.all([
     'src/components/profile/ProfileMemberCard.tsx','src/components/profile/ProfileMemberCard.module.css',
     'src/components/profile/memberCardArt.ts','src/components/profile/minglos-journey.css',
     'src/components/approved-ux.css','public/styles.css'
   ].map(path=>readFile(path,'utf8')));
   assert.doesNotMatch(card+cardCss+art,/#(?:304404(?:27)?|405714|fff9e9|f3ff25|e5eacb|f3f9cd|b9bc90)\b/i);
   assert.match(card,/cardColor="#ffffff" strapColor="#2d65ad"/);
   assert.match(art,/const INK = "#234a85";/);
   assert.match(art,/const YELLOW = "#ffd23b";/);
   assert.doesNotMatch(journey,/#(?:e5eacb|9ca879|425232|283c29|eaf0d9|d0dac2|f7f4df|efe7c6|f6f4e6)\b/i);
   const xp=ux.split('\n').filter(line=>line.startsWith('.xp-journey-stats')).join('\n');
   const prompts=publicCss.split('\n').filter(line=>line.startsWith('.q-prompts')).join('\n');
   assert.match(xp,/background:#edf5ff;border:1px solid #dce4ef/);
   assert.match(prompts,/button\.on\{border-color:var\(--ink\);background:#edf5ff/);
   assert.doesNotMatch(xp+prompts,/#(?:f2f5e8|e2e7d0|304404|546448|e2e6da|b9bfb1|fff8e1|cfc9db)\b/i);
 });
 // Test real exported WOFF2 fonts, not just configured family names.
 for(const width of [320,360,390,430,768,1024,1366]) await check('Typography font loading and layout at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'polish');
   try{
     for(const [route,slug] of [['','home'],['events/','explore'],['login/','login'],['host/','host'],['about/','about']]){
       const errors=[];const p=await open(ctx,route,errors);
       await p.locator('#main').waitFor({state:'visible'});
       await p.evaluate(()=>document.fonts.ready);
       const data=await p.evaluate(()=>{
         const body=getComputedStyle(document.body);
         return {family:body.fontFamily,loaded:[...document.fonts].some(f=>/Geist/i.test(f.family)&&!f.family.includes('Fallback')&&f.status==='loaded'),
           overflow:document.documentElement.scrollWidth>innerWidth+1,
           fonts:[...document.fonts].map(f=>({family:f.family,status:f.status}))};
       });
       assert.match(data.family,/Geist/i,slug+' UI family');
       assert.ok(data.loaded,slug+' Geist font not actually loaded');
       assert.ok(!data.overflow,slug+' typography horizontal overflow at '+width);
       if(slug==='host'&&await p.locator('.creator-review-grid blockquote').count()){
         await expect(p.locator('.creator-review-grid blockquote').first()).toHaveCSS('font-family',/Lora/i);
       }
       // Wait for both accent faces to be fetched using their official loaded families.
       if(slug==='home'&&width===390){
         const faces=await p.evaluate(async()=>{
           const root=getComputedStyle(document.documentElement);
           // A next/font family variable includes a local metric-adjusted fallback.
           // Only request the actual primary web face; CI may not have Arial or Times New Roman.
           const primary=name=>root.getPropertyValue(name).trim().split(',')[0].trim();
           const specs=[['Geist','700 20px '+primary('--font-geist')]];
           return Promise.all(specs.map(async ([name,spec])=>{
             try{
               const loaded=await document.fonts.load(spec,'Minglos');
               return {name,loaded:loaded.map(f=>({family:f.family,status:f.status})),error:null};
             }catch(e){return {name,loaded:[],error:e.name+': '+e.message};}
           }));
         });
         for(const face of faces) assert.ok(!face.error&&face.loaded.some(f=>f.status==='loaded'&&f.family.includes(face.name)&&!f.family.includes('Fallback')),'Primary accent WOFF2 failed: '+JSON.stringify(face));
       }
       assert.deepEqual(errors,[],slug+' page errors');
       if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/typography-'+slug+'-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled',scale:'css'});
       await p.close();
     }
   }finally{await ctx.close()}
 });
 // Remaining customer visual consistency on native phone profiles and wider screens.
 // Read-only synthetic catalogue/auth fixtures. No provider, seat or data writes.
 const customerProfiles = [
   ...(safari ? ['iPhone SE','iPhone 13','iPhone 14 Pro Max'] : ['Galaxy S9+','Pixel 7','Galaxy S8']).map(name=>{
     assert.ok(devices[name], 'Missing official device descriptor: '+name);
     return {name,device:devices[name],width:devices[name].viewport.width};
   }),
   {name:'tablet',width:768},{name:'laptop',width:1366}
 ];
 for(const {name,device,width} of customerProfiles) await check('Remaining customer native theme '+name+' '+width+'px',async()=>{
   const ctx=await context(width,true,!!device,1,'polish',device);
   const errors=[];
   try{
     const routes=[
       ['games/','[data-ui-polish="games"]'],['past/','[data-ui-polish="past"]'],
       ['login/','[data-ui-polish="login"]'],['meetups/','[data-ui-polish="city-directory"]'],
       ['hosts/','input[type="search"]'],['guides/','[data-ui-polish="guide-index"]'],
       ['play/','[data-ui-polish="room-guest"]'],['santa/','[data-ui-polish="santa-lobby"]'],
       ['about/','[data-ui-polish="about"]'],['partners/','[data-ui-polish="partners"]'],
       ['privacy/','[data-ui-polish="legal"]'],['event-photos/?id=ui-audit-demo-989','[data-ui-polish="album"]']
     ];
     for(const [route,selector] of routes){
       const p=await ctx.newPage();p.on('pageerror',e=>errors.push(route+': '+e.message));
       await p.goto(new URL(route,base).href,{waitUntil:'domcontentloaded'});
       const root=p.locator(selector).first();
       await expect(root).toBeVisible({timeout:20000});
       await p.evaluate(()=>document.fonts.ready);
       const state=await p.locator('#main').evaluate(el=>({
         ink:getComputedStyle(el).getPropertyValue('--ink').trim(),
         body:getComputedStyle(el).fontFamily,
         overflow:document.documentElement.scrollWidth>innerWidth+1,
         width:innerWidth,touch:navigator.maxTouchPoints,
         coarse:matchMedia('(pointer:coarse)').matches,
         hover:matchMedia('(hover:hover)').matches,dpr:devicePixelRatio,ua:navigator.userAgent
       }));
       assert.equal(state.ink,'#153457',route+' legacy ink still visible');
       assert.match(state.body,/Geist/i,route+' expected Geist body font');
       assert.equal(state.overflow,false,route+' document overflow');
       if(device){
         assert.equal(state.width,device.viewport.width);
         // Desktop WebKit's official iPhone profiles may report maxTouchPoints=0
         // even when native tap dispatches touch events. Verify coarse/no-hover,
         // UA, viewport and DPR on every route, and real touch events below.
         assert.ok(state.coarse&&!state.hover, name+' native coarse/no-hover: '+JSON.stringify(state));
         if(!safari) assert.ok(state.touch>0,name+' Android native maxTouchPoints: '+state.touch);
         if(route==='games/'){
           console.log('CUSTOMER PHONE PROFILE | '+name+' | '+JSON.stringify(state));
           await p.evaluate(()=>{window.__customerThemeTap=[];for(const type of ['touchstart','touchend']) document.addEventListener(type,e=>window.__customerThemeTap.push({type:e.type,trusted:e.isTrusted}),{capture:true,passive:true});});
         }
         assert.equal(state.dpr,device.deviceScaleFactor);
         assert.equal(state.ua,device.userAgent);
       }
       const header=p.locator('header.site-header');
       await expect(header).toHaveAttribute('data-customer-theme',route.split('/')[0]);
       await expect(header).toHaveCSS('background-image',/linear-gradient/);
       await expect(p.locator('footer.site-footer .foot-heading').first()).toHaveCSS('color','rgb(35, 74, 133)');
       if(route==='games/'){
         await expect(root.locator('.games-hero h1')).toHaveCSS('color','rgb(21, 52, 87)');
         await expect(root.getByRole('link',{name:/Create or join an online room/})).toHaveCSS('background-color','rgb(35, 74, 133)');
         await expect(root.locator('.game-filter-tabs .pill.on')).toHaveCSS('color','rgb(255, 255, 255)');
         const city=header.locator('.city-btn');
         if(device){
           await city.tap();
           const taps=await p.evaluate(()=>window.__customerThemeTap);
           console.log('CUSTOMER NATIVE TAP | '+name+' | '+JSON.stringify(taps));
           assert.ok(taps.some(e=>e.type==='touchstart'&&e.trusted)&&taps.some(e=>e.type==='touchend'&&e.trusted),name+' trusted native touch events required');
         }else await city.click();
         const dialog=p.getByRole('dialog',{name:'Choose your city'});
         await expect(dialog).toBeVisible();
         await expect(dialog.locator('.mg-city-done')).toHaveCSS('background-color','rgb(35, 74, 133)');
         await expect(dialog.getByRole('searchbox',{name:'Search city'})).toBeVisible();
         if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/remaining-city-'+(safari?'webkit':'chromium')+'-'+name.replace(/ /g,'-')+'.png',animations:'disabled'});
         await dialog.getByRole('button',{name:'Close city selector'}).click();
         await expect(dialog).toHaveCount(0);
       }
       if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/remaining-'+route.replace(/[^a-z0-9]/gi,'-')+(safari?'webkit':'chromium')+'-'+name.replace(/ /g,'-')+'.png',animations:'disabled'});
       await p.close();
     }
     assert.deepEqual(errors,[]);
   }finally{await ctx.close()}
   const {ctx:member}=await plansContext(width,!!device,'member',device);
   try{
     const p=await open(member,'profile/');
     const profile=p.locator('[data-ui-polish="profile"]');
     await expect(profile).toBeVisible({timeout:20000});
     await expect(profile.locator('.pf-top')).toHaveCSS('background-color','rgb(255, 255, 255)');
     await expect(profile.locator('.pf-who h2')).toHaveCSS('color','rgb(21, 52, 87)');
     await expect(profile.getByRole('heading',{name:'Account settings'})).toBeVisible();
     if(width<768){
       await expect(profile.locator('#bio')).toBeHidden();
       await profile.locator('#profile-public-optional > summary').click();
     }
     await expect(profile.locator('#bio')).toBeVisible();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Profile overflows');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/remaining-profile-'+(safari?'webkit':'chromium')+'-'+name.replace(/ /g,'-')+'.png',animations:'disabled'});
     if(width<768) { await expect(profile.locator('.pf-optional-showcase')).not.toHaveAttribute('open',''); await profile.locator('.pf-optional-showcase > summary').click(); }
     const memberCard=profile.getByRole('region',{name:'Your Minglos ID'});
     const card=memberCard.locator('[data-back]');
     await expect(memberCard).toBeVisible();
     await expect(card).toHaveCSS('color','rgb(35, 74, 133)');
     await expect(card.locator('[class*="_portrait"]')).toHaveCSS('background-color','rgb(220, 238, 255)');
     await expect(memberCard).toHaveCSS('background-image',/rgb\(237, 245, 255\)/);
     const journey=profile.locator('.mj-panel');
     await expect(journey.locator('.mj-stamp')).toHaveCSS('background-color','rgb(220, 236, 255)');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR){
       const suffix=(safari?'webkit':'chromium')+'-'+name.replace(/ /g,'-')+'.png';
       await memberCard.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/member-card-blue-front-'+suffix,animations:'disabled'});
       await journey.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/member-journey-blue-'+suffix,animations:'disabled'});
     }
     await memberCard.getByRole('button',{name:'Show back'}).click();
     await expect(card).toHaveAttribute('data-back','true');
     await expect(card).toHaveCSS('background-color','rgb(35, 74, 133)');
     await expect(card).toHaveCSS('color','rgb(255, 255, 255)');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR)await memberCard.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/member-card-blue-back-'+(safari?'webkit':'chromium')+'-'+name.replace(/ /g,'-')+'.png',animations:'disabled'});
     await memberCard.getByRole('button',{name:'Show front'}).click();
   }finally{await member.close()}
 });
 for(const width of [320,390,768,1366]) await check('Application-first host wizard at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'polish');
   try{
     const p=await open(ctx,'host/');
     const errors=[],writes=[];
     p.on('pageerror',e=>errors.push(e.message));
     p.on('request',r=>{if(r.method()==='POST' && new URL(r.url()).pathname.endsWith('/host_applications'))writes.push(r.url())});
     await p.waitForLoadState('networkidle');
     const root=p.locator('.creator-page'),hero=root.locator('.creator-hero'),form=root.locator('#host-application'),how=root.locator('#creator-how');
     await expect(hero).toBeVisible({timeout:15000});
     await expect(form).toBeVisible();
     if(width<768) {
       await expect(p.locator('header.site-header')).toHaveClass(/mg-compact-header/);
       const nav=p.getByRole('navigation',{name:'Main (mobile)'});
       await expect(nav).toHaveClass(/mg-compact-tabs/);
       await expect(nav.getByRole('link',{name:'Your plans',exact:true})).toBeVisible();
       await expect(nav.getByRole('button',{name:'Menu',exact:true})).toBeVisible();
       await expect(nav.getByRole('link')).toHaveCount(1);
     }
     await expect(how).toBeVisible();
     await expect(root.locator('.creator-hero + #host-application + #creator-how')).toHaveCount(1);
     await expect(root.locator('#host-application')).toHaveCount(1);
     await expect(hero.getByRole('link',{name:'See how it works'})).toHaveAttribute('href','#creator-how');
     const layout=await form.evaluate(el=>{const r=el.getBoundingClientRect(),h=el.previousElementSibling.getBoundingClientRect();return {gap:r.top-h.bottom,within:r.left>=-1&&r.right<=innerWidth+1,fits:el.scrollWidth<=el.clientWidth+1}});
     assert.ok(layout.gap>=-1&&layout.gap<=52,'Application should directly follow hero with a compact gap: '+JSON.stringify(layout));
     assert.ok(layout.within&&layout.fits,'Host form exceeds its container: '+JSON.stringify(layout));
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Host page overflows');
     if(width<=820)await expect(hero.locator('.creator-hero-visual')).toBeHidden();
     const snap=async name=>{if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/host-'+name+'-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled',scale:'css'})};
     await snap('application-first');
     await hero.getByRole('link',{name:/Start host application/}).click();
     const name=form.getByLabel(/Full name/),next=form.getByRole('button',{name:/Continue/}),back=form.getByRole('button',{name:/Back/});
     await expect(name).toBeInViewport({timeout:15000});
     await expect(form.getByRole('progressbar',{name:'Application form progress'})).toHaveAttribute('value','0');
     assert.ok((await name.boundingBox()).height>=44 && (await next.boundingBox()).height>=44,'Host input/action is too short');
     await snap('application-question');
     await next.click();
     await expect(form.getByRole('alert')).toHaveText('Enter your full name.');
     await name.fill('QA Host Applicant');
     await expect(form.getByRole('alert')).toHaveCount(0);
     await next.scrollIntoViewIfNeeded();
     const beforeContinue=await p.evaluate(()=>scrollY);
     await next.click();
     const city=form.getByLabel(/City/);
     if(width<768) {
       await expect(city).toBeVisible();
       assert.ok(Math.abs(await p.evaluate(()=>scrollY)-beforeContinue)<100,'Host Continue must retain the phone scroll position');
     }
     await expect(city).toBeVisible();
     await city.selectOption('ahmedabad');
     await expect(form.getByRole('progressbar')).toHaveAttribute('value','1');
     await back.click();
     await expect(name).toHaveValue('QA Host Applicant');
     await next.click();
     await expect(city).toHaveValue('ahmedabad');
     await next.click();
     const phone=form.getByLabel(/Mobile number/);
     await expect(phone).toBeVisible();
     await phone.fill('123');
     await next.click();
     await expect(form.getByRole('alert')).toContainText('Enter a valid 10-digit mobile number');
     await phone.fill('9999999999');
     await expect(form.getByRole('alert')).toHaveCount(0);
     await next.click();
     await expect(form.getByLabel(/Email/)).toBeVisible();
     await form.getByRole('button',{name:'Skip for now'}).click();
     await expect(form.getByLabel(/Instagram username/)).toBeVisible();
     await form.getByRole('button',{name:'Skip for now'}).click();
     await expect(form.getByLabel(/Your reason/)).toBeVisible();
     await expect(form.getByRole('progressbar')).toHaveAttribute('value','5');
     await expect(form.getByRole('button',{name:/Submit application/})).toBeEnabled();
     if(await form.getByText("You'll log in first to complete your application.",{exact:true}).isVisible()){
       await form.getByRole('button',{name:/Submit application/}).click();
       await expect(p).toHaveURL(/\/login\//,{timeout:15000});
       const draft=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('mt-host-draft')||'null'));
       assert.ok(draft&&draft.name==='QA Host Applicant'&&draft.city==='ahmedabad'&&draft.step===5,'Guest application draft did not survive login redirect');
     }
     assert.deepEqual(writes,[],'Guest UI test must not create a host application');
     assert.deepEqual(errors,[],'Host application page runtime errors');
   }finally{await ctx.close()}
 });
 for(const width of [390,1366]) await check('Host and Chat use Minglos blue at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'polish');
   try{
     const p=await open(ctx,'host/');
     for(const route of ['host','chat']){
       if(route==='chat') await p.goto(new URL('chat/',base).href);
       await expect(p.locator('header.site-header')).toHaveAttribute('data-customer-theme',route);
       await expect(p.locator('footer.site-footer')).toHaveCSS('background-color','rgb(242, 245, 250)');
       await expect(p.locator('footer.site-footer .foot-wave')).toBeHidden();
       if(route==='host') {
         const hero=p.locator('.creator-hero'), how=p.locator('.creator-how');
         await expect(hero).toBeVisible();
         await expect(hero).toHaveCSS('background-image','linear-gradient(130deg, rgb(237, 245, 255) 0%, rgb(255, 255, 255) 57%, rgb(220, 238, 255) 100%)');
         await expect(how).toHaveCSS('background-color','rgb(237, 245, 255)');
         const banner=p.locator('div[role="status"]').filter({hasText:/^STAGING · Test environment/});
         if(await banner.count()) await expect(banner).toHaveCSS('background-color','rgb(35, 74, 133)');
         const profileCss=await readFile('src/app/route-styles/host-profile.css','utf8');
         const navigationCss=await readFile('src/components/host/host-navigation.css','utf8');
         assert.doesNotMatch(profileCss,/#(?:596345|56663e|eef1e8|d3d9c9|c9d0be)\b/i,'Host cover and profile legacy olive colors');
         assert.doesNotMatch(navigationCss,/#(?:385628|343c27|69735c|fbfaf2|fff8dc)\b/i,'Host navigation legacy olive colors');
         if(width<768) await expect(p.locator('nav.mg-compact-tabs')).toHaveCSS('background-color','rgb(248, 251, 255)');
       }
       assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Role route overflows');
       if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/'+route+'-blue-'+width+'.png',animations:'disabled',scale:'css'});
     }
   }finally{await ctx.close()}
 });
 for(const width of [320,390,768,1366]) await check('Unified customer UI at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'schedule');
   try{
     for(const [route,name,heading] of [
       ['', 'landing','Next 7 days'],
       ['events/','explore','Explore meetups'],
       ['saved/','plans','Your plans & passes'],
       ['swipe/','discover','Discover meetups']
     ]){
       const p=await ctx.newPage(),errors=[];
       p.on('pageerror',e=>errors.push(e.message));
       await p.goto(new URL(route,base).href,{waitUntil:'domcontentloaded'});
       const root=p.locator('[data-customer-ui="'+name+'"]');
       await expect(root).toBeVisible({timeout:20000});
       await expect(root.getByRole('heading',{name:heading,exact:true})).toBeVisible();
       await p.evaluate(()=>document.fonts.ready);
       await expect(root.getByRole('heading',{name:heading,exact:true})).toHaveCSS('color','rgb(21, 52, 87)');
       assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Customer page horizontal overflow: '+name);
       if(name==='landing')await expect(root.locator('.people-strip,.feed-row,.feed-end')).toHaveCount(0);
       if(name==='plans')await expect(root.locator('.yp-tabs button')).toHaveCount(4);
       if(name==='discover'){
         await expect(root.getByRole('tab',{name:'Swipe',exact:true})).toBeVisible();
         await expect(root.getByRole('tab',{name:'Add Idea',exact:true})).toBeVisible();
       }
       if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/unified-'+name+'-'+(safari?'webkit':'chromium')+'-'+width+'.png',animations:'disabled'});
       assert.deepEqual(errors,[],'Customer page runtime errors: '+name);
       await p.close();
     }
   }finally{await ctx.close()}
 });
 if(!landingOnly) {
 for (const width of [320,390,768,1366]) await check('Homepage plan controls at '+width+'px',async()=>{
   const touch=width<1024;
   const ctx=await context(width,true,touch,width>=1100?1.25:1,true);
   try {
     const p=await open(ctx,'');
     const deck=p.locator('#main #deck');
     const active=deck.locator('.landing-carousel-dots [aria-current=true]');
     await expect(active).toHaveAttribute('aria-label',/^Plan 1:/);
     const header=p.locator('header.site-header');
     await expect(p.locator('body')).toHaveCSS('background-image',/linear-gradient/);
     await expect(p.locator('body')).toHaveCSS('background-color','rgb(255, 255, 255)');
     await expect(p.locator('.plan-sheet')).toHaveCSS('background-color','rgb(255, 255, 255)');
     await expect(p.locator('#main .feed-search')).toHaveCSS('position','sticky');
     await expect(p.locator('.story-rail,.people-strip,.feed-row,.feed-end')).toHaveCount(0);
     // Verify approved scoped palette, phone section order and original split wordmark.
     const wordmark=header.locator('[data-minglos-wordmark]');
     await expect(wordmark).toHaveAttribute('aria-label','Minglos');
     await expect(wordmark.locator(':scope > svg')).toHaveCount(2);
     await expect(wordmark.locator('svg path[fill="#FFD23B"]')).toHaveCount(1);
     await expect(wordmark.locator('[data-wordmark-icon]')).toHaveCount(4);
     await expect(header.getByRole('link',{name:/minglos home/i})).toHaveAttribute('href',/\/$/);
     await expect(p.locator('#main .feed-search')).toBeVisible();
     await expect.poll(()=>p.evaluate(()=>{
       const search=document.querySelector('.feed-search');
       const deck=document.querySelector('#deck');
       const schedule=document.querySelector('#around-city #weekly-schedule');
       const request=document.querySelector('#request-plan');
       return search && deck && schedule && request &&
         Boolean(search.compareDocumentPosition(deck)&Node.DOCUMENT_POSITION_FOLLOWING) &&
         Boolean(deck.compareDocumentPosition(schedule)&Node.DOCUMENT_POSITION_FOLLOWING) &&
         Boolean(schedule.compareDocumentPosition(request)&Node.DOCUMENT_POSITION_FOLLOWING);
     })).toBe(true);
     await expect(p.locator('.mood-picture:visible')).toHaveCount(width<640?8:0);
     if(width<640){
       await p.locator('#request-plan').scrollIntoViewIfNeeded();
       await expect.poll(()=>p.locator('.mood-picture').evaluateAll(images=>images.every(img=>img.complete&&img.naturalWidth>0))).toBe(true);
       await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
     }
     await expect(p.locator('body')).toHaveCSS('background-image',/rgb\(35, 74, 133\)/);
     // The actual self-hosted faces must load, including the primary Geist face.
     await p.evaluate(()=>document.fonts.ready);
     await expect(p.locator('#main #deck .feed-heading h2')).toHaveCSS('font-family',/Geist/i);
     await expect(p.locator('[data-week-mobile-meta]').first()).toHaveCSS('font-family',/Geist/i);
     await expect(p.locator('.week-schedule-title')).toHaveCSS('font-family',/Geist/i);
     assert.ok(await p.evaluate(()=>{
       return ['#deck .feed-heading h2','[data-week-mobile-meta]','.week-schedule-title'].every(selector=>{
         const style=getComputedStyle(document.querySelector(selector));
         return [...document.fonts].some(face=>face.status==='loaded' &&
           style.fontFamily.includes(face.family.replace(/"/g,'')) && face.style===style.fontStyle);
       });
     }),'A requested homepage font is not loaded');
     const glassNav=header.getByRole('navigation',{name:'Main'});
     const plans=glassNav.getByRole('link',{name:'Plans',exact:true});
     const things=glassNav.getByRole('link',{name:'Things to do',exact:true});
     if(width>=768){
     await expect(plans).toHaveAttribute('aria-current','page');
     await expect(plans).toHaveAttribute('data-glass-active','');
     await expect(glassNav.locator('.home-nav-glass')).toHaveCount(1);
     await expect(glassNav).toHaveCSS('backdrop-filter',/blur/);
     if(!touch){
       await things.hover();
       await expect(things).toHaveAttribute('data-glass-active','');
       await expect(plans).toHaveAttribute('aria-current','page');
       await p.mouse.move(width/2,250);
       await expect(plans).toHaveAttribute('data-glass-active','');
     }
     // Actual anchor navigation selects the proper section, not just a hovered link.
     await things.click();
     await expect(things).toHaveAttribute('aria-current','location');
     await expect(things).toHaveAttribute('data-glass-active','');
     await plans.click();
     await expect(plans).toHaveAttribute('aria-current','page');
     await expect(plans).toHaveAttribute('data-glass-active','');
     await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
     } else {
       await expect(glassNav).toBeHidden();
       await p.getByRole('button',{name:'Menu',exact:true}).click();
       const menu=p.getByRole('dialog',{name:'More',exact:true});
       await expect(menu.getByRole('link',{name:'Home',exact:true})).toHaveAttribute('href',/\/$/);
       await expect(menu.getByRole('link')).toHaveCount(8);
       await menu.getByRole('button',{name:'Close menu'}).click();
       await expect(menu).toHaveCount(0);
     }
     const slot=wordmark.locator('[data-wordmark-slot]');
     await p.emulateMedia({reducedMotion:'reduce'});
     await expect(slot).toHaveCSS('animation-name','none');
     await expect(slot).toHaveCSS('width','0px');
     await expect(wordmark.locator('[data-wordmark-icon]').first()).toHaveCSS('display','none');
     if(!touch){
       // Keyboard focus previews the glass highlight without changing the selected anchor.
       await p.keyboard.press('Tab');
       await things.focus();
       await expect(things).toHaveAttribute('data-glass-active','');
       await expect(plans).toHaveAttribute('aria-current','page');
       await p.locator('#main .feed-search input').focus();
       await expect(plans).toHaveAttribute('data-glass-active','');
       await p.emulateMedia({reducedMotion:'no-preference'});
       await expect(slot).not.toHaveCSS('animation-name','none');
       const spriteDecoded=await wordmark.evaluate(async el=>{
         const css=getComputedStyle(el.querySelector('[data-wordmark-icon]')).backgroundImage;
         const image=new Image(); image.src=css.slice(5,-2); await image.decode(); return image.naturalWidth===288 && image.naturalHeight===288;
       });
       assert.ok(spriteDecoded,'Approved 3D icon sprite must decode');
       const before=await wordmark.boundingBox();
       for(const [index,time] of [1300,2350,3400,4450].entries()){
         const state=await wordmark.evaluate((el,t)=>{
           for(const animation of el.getAnimations({subtree:true})){animation.pause();animation.currentTime=t;}
           return [...el.querySelectorAll('[data-wordmark-icon]')].map(icon=>Number(getComputedStyle(icon).opacity));
         },time);
         assert.ok(state[index]>.9,'Expected activity pop-in '+(index+1));
       }
       const closed=await wordmark.evaluate(el=>{
         for(const a of el.getAnimations({subtree:true}))a.currentTime=9400;
         return parseFloat(getComputedStyle(el.querySelector('[data-wordmark-slot]')).width);
       });
       assert.equal(closed,0,'Wordmark must close');
       const after=await wordmark.boundingBox();
       assert.ok(before&&after&&Math.abs(before.width-after.width)<1,'Wordmark must not shift navigation');
       await p.emulateMedia({reducedMotion:'reduce'});
     }

     await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
     await expect(p.locator('#weekly-schedule')).toContainText('Board Games & Chai');
     await expect(p.locator('#request-plan .moods-grid button')).toHaveCount(8);
     await expect(p.locator('.feed-row,.people-strip,.side-stories,.feed-end')).toHaveCount(0);
     await expect(deck.locator('.feed-tabs')).toHaveCount(0);
     await expect(deck.getByRole('heading',{name:'Next 7 days'})).toBeVisible();
     const city=header.locator('.city-btn');
     const logo=header.locator('.logo');
     const account=header.locator('.login-btn');
     await expect(account).toBeVisible();
     const [left,center,right]=await Promise.all([city,logo,account].map(el=>el.boundingBox()));
     assert.ok(left.x+left.width<=center.x && center.x+center.width<=right.x,'Header controls overlap');
     assert.ok(Math.abs(center.x+center.width/2-width/2)<2,'Homepage logo is off centre');
     await city.click();
     await expect(p.getByRole('dialog',{name:'Choose your city'})).toBeVisible();
     await p.keyboard.press('Escape');
     await expect(city).toBeFocused();
     if(width>820) await expect(header.getByRole('link',{name:'My plans'})).toBeVisible();
     const next=deck.getByRole('button',{name:'Next plan',exact:true});
     await next.click();
     await expect(active).toHaveAttribute('aria-label',/^Plan 2:/);
     await deck.getByRole('button',{name:'Previous plan',exact:true}).click();
     await expect(active).toHaveAttribute('aria-label',/^Plan 1:/);
     // Real touch dispatch is available through CDP only in Chromium.
     // WebKit still verifies the touch-sized layout and actual next/previous controls above.
     if(touch && !safari){
       const rail=deck.getByRole('region',{name:'Upcoming events'});
       await rail.scrollIntoViewIfNeeded();
       const box=await rail.boundingBox();
       const session=await ctx.newCDPSession(p);
       for(let i=0;i<=8;i++) await session.send('Input.dispatchTouchEvent',{
         type:i?'touchMove':'touchStart',touchPoints:[{x:width*.65-i*16,y:box.y+box.height/2}]
       });
       await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
       await expect(active).toHaveAttribute('aria-label',/^Plan 2:/);
     }
     // Check the gradient, rounded edge and pinned search.
     for (const y of [200,260,320,540,950,260]) {
       await p.evaluate(y=>window.scrollTo({top:y,behavior:'instant'}),y);
       await expect.poll(()=>p.evaluate(()=>{
         const header=document.querySelector('.home-header');
         const bottom=header.getBoundingClientRect().bottom;
         const search=document.querySelector('.feed-search');
         const bar=search.getBoundingClientRect();
         const bodyBg=getComputedStyle(document.body).backgroundImage;
         const panel=document.querySelector('.plan-sheet');
         const sheet=panel.getBoundingClientRect();
         const center=getComputedStyle(header,'::before');
         if(innerWidth<768) return header.classList.contains('mg-compact-header') &&
           getComputedStyle(header).backgroundImage.includes('linear-gradient') &&
           getComputedStyle(header,'::before').content==='none' &&
           getComputedStyle(header,'::after').content!=='none' &&
           getComputedStyle(header,'::after').maskImage.includes('radial-gradient') &&
           getComputedStyle(header,'::after').pointerEvents==='none' &&
           (!search.hasAttribute('data-pinned') || Math.abs(bar.top-bottom-12)<2);
         const intersects=sheet.top<=bottom+6&&sheet.bottom>bottom+6;
         if(!intersects) return !header.hasAttribute('data-feed-edge') &&
           !search.hasAttribute('data-pinned') && bodyBg.includes('rgb(35, 74, 133)');
         return header.hasAttribute('data-feed-edge') &&
           bodyBg.includes('rgb(35, 74, 133)') &&
           getComputedStyle(header).backgroundImage==='none' &&
           getComputedStyle(header).backgroundColor==='rgba(0, 0, 0, 0)' &&
           center.backgroundImage===bodyBg && Math.abs(parseFloat(center.width)-sheet.width-4)<1 &&
           getComputedStyle(panel).boxShadow==='none' &&
           Math.abs(parseFloat(getComputedStyle(header,'::after').width)-sheet.width-4)<1 &&
           !document.querySelector('.story-rail') &&
           getComputedStyle(header,'::after').maskImage.includes('radial-gradient') &&
           (!search.hasAttribute('data-pinned') || Math.abs(bar.top-bottom-12)<2);
       })).toBe(true);
     }
     if(width>=1100){
       // Verify rendered pixels, not just CSS: a shadow or an uncovered subpixel
       // of the panel must not appear as a vertical stripe on the green backdrop.
       const edge=await p.evaluate(()=>{
         const panel=document.querySelector('.plan-sheet').getBoundingClientRect();
         const h=document.querySelector('.home-header').getBoundingClientRect();
         return {left:panel.left,right:panel.right,bottom:h.bottom,scale:devicePixelRatio};
       });
       const {data,info}=await sharp(await p.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true});
       const rgb=(x,y)=>{
         const offset=(Math.floor(y*edge.scale)*info.width+Math.floor(x*edge.scale))*info.channels;
         return Array.from(data.subarray(offset,offset+3));
       };
       for(const x of [edge.left,edge.right]){
         const rows=[-28,-22,-16,-10].map(offset=>edge.bottom+offset);
         const maxJump=rows.map(y=>Math.max(...rgb(x-3,y).map((v,i)=>Math.abs(v-rgb(x+3,y)[i]))));
         assert.ok(maxJump.reduce((a,b)=>a+b,0)/rows.length<=3,'Visible gradient seam at the sticky header edge');
         const inside=x===edge.left?1:-1;
         for(let dy=-2;dy<=20;dy+=1/edge.scale){
           const y=edge.bottom+dy;
           assert.ok(rgb(x+inside,y)[0]-rgb(x-5*inside,y)[0]<15,'White panel fringe or horizontal mask seam');
         }
       }
     }
     await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
     await expect.poll(()=>p.locator('#main .feed-search').evaluate(el=>!el.hasAttribute('data-pinned')||
       Math.abs(el.getBoundingClientRect().top-document.querySelector('.home-header').getBoundingClientRect().bottom-12)<2)).toBe(true);
     await expect(p.locator('.feed-tabs')).toHaveCount(0);
     await expect(p.locator('.people-strip,.feed-row,.side-stories,.feed-end')).toHaveCount(0);
     if (width===390 || width===1366) {
       await p.evaluate(()=>window.scrollTo({top:1100,behavior:'instant'}));
       const dismiss=p.getByRole('button',{name:'Dismiss plan suggestions',includeHidden:true});
       await expect(dismiss).toHaveCount(0);
       await expect(p.getByRole('button',{name:'Unwrap the surprise gift'})).toHaveCount(0);
       await expect(p.locator('body')).not.toHaveCSS('overflow','hidden');
     }
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 }
 if(!landingOnly && !process.argv.includes('--homepage-only')) {

 // 09–23: verify that targeted phone CSS is active and that each existing
 // public surface remains operable without touching any real account or data.
 for(const width of [320,390,430,767,768,1366]) await check('UI 09–23 scoped public surfaces at '+width+'px',async()=>{
   const ctx=await context(width,true,width<768,1,'polish');
   try{
     const routes=[['login/','login'],['swipe/','discover'],['meetups/','city-directory'],
       ['past/','past'],['games/','games'],['play/','room-guest'],['santa/','santa-lobby'],
       ['guides/','guide-index'],['guides/first-solo-meetup/','guide-article'],['about/','about'],
       ['partners/','partners'],...['terms','privacy','refunds','delivery','contact','safety'].map(r=>[r+'/','legal']),
       ['event-photos/?id=ui-audit-demo-989','album']];
     // Non-root staging exports deliberately omit SEO city pages. A fixture
     // or root export can still exercise the actual generated city routes.
     const cityRoutes=(await readdir('out',{recursive:true})).map(f=>String(f).replaceAll(sep,'/')).filter(f=>/^meetups\/[^_/][^/]*\/(?:[^_/][^/]*\/)?index\.html$/.test(f)).map(f=>f.slice(0,-'index.html'.length));
     if(cityRoutes.length) for(const route of cityRoutes) routes.push([route,'city-listing']);
     else console.log('NOT EXPORTED | SEO city detail/filter pages are intentionally absent from non-root staging exports');
     for(const [path,marker] of routes){
       const p=await open(ctx,path), root=p.locator('[data-ui-polish="'+marker+'"]');
       const errors=[];p.on('pageerror',e=>errors.push(e.message));
       if(marker==='city-listing'){
         const switcher=p.getByRole('button',{name:/Switch to /});
         await expect(root.or(switcher).first()).toBeVisible({timeout:20000});
         if(await switcher.isVisible()) await switcher.click();
       }
       await expect(root, path+' targeted surface').toBeVisible({timeout:20000});
       await isolation.assertPolishViewport(p,root,width);
       if(marker==='login'){
         await p.waitForLoadState('networkidle');
         await expect(root.locator('.login-intro')).toBeVisible();
         const emailToggle=root.getByRole('button',{name:'Log in with email instead',exact:true});
         if(await emailToggle.isVisible()) await emailToggle.click();
         await root.getByRole('tab',{name:'Sign up'}).click();
         await expect(root.getByRole('button',{name:/Create account/})).toBeVisible();
         await root.getByRole('button',{name:'Show password'}).click();
         await expect(root.locator('#pw')).toHaveAttribute('type','text');
       }
       if(marker==='discover'){
         await expect(root).not.toHaveAttribute('data-page-pending','true',{timeout:20000});
         const tab=p.getByRole('tab',{name:'Add Idea'});
         await tab.click();
         await expect(tab).toHaveAttribute('aria-selected','true');
         await p.locator('#idea-title').fill('Fixture idea only');
         const timing=p.locator('#panel-idea fieldset button').first();
         await timing.click(); await expect(timing).toHaveAttribute('aria-pressed','true');
         await expect(p.getByRole('button',{name:'Send my idea'})).toBeVisible();
       }
       if(marker==='games'){
         await p.waitForLoadState('networkidle');
         const search=root.getByRole('searchbox');
         await search.pressSequentially('zzzznoresult',{delay:35});
         await expect(search).toHaveValue('zzzznoresult');
         await expect(root.getByRole('heading',{name:'No games match'})).toBeVisible({timeout:10000});
         await root.getByRole('button',{name:'Show all games'}).click();
         await expect(root.locator('.deck-tile').first()).toBeVisible();
       }
       if(marker==='album') await expect(root.getByRole('button',{name:'Log in',exact:true})).toBeVisible();
       if(process.env.UI_AUDIT_SCREENSHOT_DIR && [390,768,1366].includes(width))
         await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/polish-'+path.replace(/[^a-z0-9]/gi,'-')+'-'+width+'-'+(safari?'webkit':'chromium')+'.png',animations:'disabled'});
       assert.deepEqual(errors,[],path+' has runtime errors');
       await p.close();
     }
     const p=await open(ctx,'events/');
     await p.locator('header .city-btn').click();
     const dialog=p.getByRole('dialog',{name:'Choose your city'});
     await expect(dialog).toBeVisible();
     await isolation.assertPolishViewport(p,dialog,width);
     await dialog.getByRole('searchbox',{name:'Search city'}).fill('zzzznoresult');
     await expect(dialog.getByText('No cities match your search.')).toBeVisible();
     await dialog.getByRole('button',{name:'Close city selector'}).click();
     await expect(dialog).toHaveCount(0);
   }finally{await ctx.close()}
 });
 await check('UI 09–23 populated archive and diary at 390px',async()=>{
   const ctx=await context(390,true,true,1,'polish');
   try{
     const p=await open(ctx,'past/');
     const card=p.locator('[data-ui-polish="past"] .diary-card').filter({hasText:'Finished Meetup'});
     await expect(card).toBeVisible({timeout:20000});
     await expect(card.locator('img')).toBeVisible();
     const listings=p.getByRole('region',{name:'Past meetup listings'});
     await expect(listings).toHaveCount(0);
     await expect(p.locator('#main')).not.toContainText(/Previous Chai Meetup|Previous Jaipur Meetup/);
     const positions=await card.evaluate(el=>{const image=el.querySelector('img').getBoundingClientRect(), copy=el.querySelector('div').getBoundingClientRect();return {sideBySide:copy.left>=image.right-1, fits:copy.right<=el.getBoundingClientRect().right+1}});
     assert.ok(positions.sideBySide&&positions.fits,'Archive card image and text do not fit side by side');
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/polish-filled-past-'+(safari?'webkit':'chromium')+'.png',animations:'disabled'});
     await card.click();
     const diary=p.locator('[data-ui-polish="memory"]');
     await expect(diary).toBeVisible({timeout:20000});
     await isolation.assertPolishViewport(p,diary,390);
     await expect(diary.getByRole('heading',{name:'Finished Meetup',exact:true})).toBeVisible();
     await expect(diary.locator('.diary-facts')).toBeVisible();
     if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/polish-filled-diary-'+(safari?'webkit':'chromium')+'.png',animations:'disabled'});
   }finally{await ctx.close()}
 });
 for(const width of [320,390,430,768,1366]) await check('UI 09–23 signed-in profile and room lobby at '+width+'px',async()=>{
   const {ctx}=await plansContext(width,width<768);
   try {
     for(const [path,marker] of [['profile/','profile'],['profile/?welcome=1','welcome'],['play/','room-lobby']]){
       const p=await open(ctx,path), root=p.locator('[data-ui-polish="'+marker+'"]');
       await expect(root, path+' targeted surface').toBeVisible({timeout:20000});
       await isolation.assertPolishViewport(p,root,width);
       if(marker==='profile'){
         await expect(root.getByRole('heading',{name:'Account settings'})).toBeVisible();
         if(width<768){
           await expect(root.locator('#bio')).toBeHidden();
           await root.locator('#profile-public-optional > summary').click();
         }
         await expect(root.locator('#bio')).toBeVisible();
         await expect(root.locator('#phone')).toBeVisible();
       }else if(marker==='welcome'){
         await expect(root.getByRole('heading',{name:'Complete your profile'})).toBeVisible();
         await expect(root.locator('.welcome-brand [data-minglos-wordmark]')).toBeVisible();
         await expect(root.locator('img[src*="primary.webp"]')).toHaveCount(0);
       }else{
         await expect(root.getByRole('heading',{name:'Join friends'})).toBeVisible();
         await expect(root.getByRole('button',{name:'Join room'})).toBeVisible();
         await root.getByRole('textbox',{name:'Room code'}).fill('AB1234');
         await expect(root.getByRole('textbox',{name:'Room code'})).toHaveValue('AB1234');
       }
       if(process.env.UI_AUDIT_SCREENSHOT_DIR&&width===390)
         await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/polish-'+marker+'-'+(safari?'webkit':'chromium')+'.png',animations:'disabled'});
       await p.close();
     }
   }finally{await ctx.close()}
 });
 await check('Mobile modernization customer page route coverage',async()=>{
   const ctx=await context(390,true,true,1,'schedule');
   try{
     const paths=(await readdir('out',{recursive:true})).map(f=>String(f).replaceAll(sep,'/')).filter(f=>f.endsWith('index.html')&&!/(^|\/)(?:_empty|_not-found|404|admin|host|host-profile|chat|playlab|design|design-1)(?:\/|$)/.test(f));
     const routes=paths.map(f=>f.slice(0,-'index.html'.length)).filter(r=>!r.startsWith('_next/'));
     for(const route of ['events/','event/','games/','games/trivia/','play/','guides/','guides/first-solo-meetup/','ticket/','saved/','profile/','swipe/','meetups/','hosts/'])assert.ok(routes.includes(route),'Missing exported customer page '+route);
     assert.ok(routes.length>=30,'Expected the exported customer catalogue, not a handful of shells');
     console.log('Auditing '+routes.length+' distinct exported customer routes');
     for (const route of routes){
       const p=await open(ctx,route==='event/'?'event/?id=ui-audit-demo-1000':route);
       await p.waitForLoadState('networkidle',{timeout:15000});
       await p.evaluate(()=>document.fonts.ready);
       await isolation.assertViewportIsolation(p,390);
       await expect(p.locator('#main')).toBeVisible();
       await isolation.assertCustomerTheme(p,390);
       if(process.env.UI_AUDIT_SCREENSHOT_DIR) await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/mobile-modern-'+route.replace(/\//g,'')+'-'+(safari?'webkit':'chromium')+'.png',animations:'disabled'});
       await p.close();
     }
   }finally{await ctx.close()}
 });
 for (const width of [320,360,390,430,600,601,768,820,1024,1366,1920]) await check('footer text and shared nav fit at '+width+'px',async()=>{
   const ctx=await context(width);
   try {
    const p=await open(ctx,'saved/');
    const footer=p.locator('footer.site-footer'); await expect(footer).toBeVisible();
    await p.evaluate(()=>document.fonts.ready);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),'Page overflows horizontally');
    {
      const grid=footer.locator('.foot-grid'); await expect(grid).toBeVisible();
      await expect(grid.locator('.foot-heading:visible')).toHaveCount(3);
      for(const name of ['Explore plans','Past experiences','Games','City guides','About us','Become an IRL host','Partner with us','Contact & business details','Email us','Safety','Instagram']) {
        await expect(grid.getByRole('link',{name,exact:true})).toBeVisible();
      }
      await expect(footer.getByRole('link',{name:'Contact & business details',exact:true})).toBeVisible();
      await expect(footer.getByRole('link',{name:'Privacy',exact:true})).toBeVisible();
      await expect(footer.getByRole('link',{name:'Terms',exact:true})).toBeVisible();
      await grid.scrollIntoViewIfNeeded();
      const bad=await grid.locator(':scope > div').evaluateAll(cols=>cols.flatMap(col=>{
        const box=col.getBoundingClientRect();
        return [...col.querySelectorAll('a:not(.logo),p')].flatMap(el=>{
          if(!el.getBoundingClientRect().width)return [];
          const r=document.createRange();r.selectNodeContents(el);
          return [...r.getClientRects()].some(t=>t.right>box.right+2||t.left<box.left-2)?[el.textContent?.trim()]:[];
        });
      }));
      assert.deepEqual(bad,[],'Footer text exceeds column width');
      if (width <= 820) {
        const nav=p.getByRole('navigation',{name:'Main (mobile)'});
        await expect(nav).toBeVisible();
        await expect(footer.getByRole('button',{name:'Swing the lemon and chili charm'})).toHaveCount(0);
        await expect(footer.locator('img[src*="nimbu-mirchi"]')).toHaveCount(0);
        // Scroll to the legal row and explicitly re-show the floating navigation.
        await p.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
        await nav.getByRole('link').first().focus();
        await p.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
        await expect.poll(async()=>p.evaluate(()=>{
          const legal=document.querySelector('.foot-bottom').getBoundingClientRect();
          const bar=document.querySelector('.tabbar').getBoundingClientRect();
          const big=document.querySelector('.tabbar .tab-big span')?.getBoundingClientRect();
          return { safe: bar.top<innerHeight && legal.top>=0 && legal.bottom<=innerHeight && legal.bottom<=Math.min(bar.top,big?.top??bar.top)+1, legalTop:legal.top, legalBottom:legal.bottom, barTop:bar.top, raisedTabTop:big?.top, viewport:innerHeight };
        })).toMatchObject({safe:true});
      }
    }
    await expect(p.getByText('Log in to view your bookings and passes',{exact:true})).toBeVisible({timeout:20000});
    await p.getByRole('button',{name:/History/}).click();
    await expect(p.getByText('Log in to view your booking history',{exact:true})).toBeVisible();
   } finally {await ctx.close()}
 });
 await check('login methods and email signup are immediately available at mobile and desktop widths',async()=>{
   for(const width of [390,1366]){
    const ctx=await context(width);
    try{
     const p=await open(ctx,'login/');
     await expect(p.locator('.auth-card')).toHaveCSS('opacity','1');
     await expect(p.locator('.login-intro:visible')).toHaveCount(1);
     const toggle=p.getByRole('button',{name:'Log in with email instead',exact:true});
     if(await toggle.isVisible()) await toggle.click();
     await expect(p.getByRole('button',{name:'Log in →',exact:true})).toBeVisible({timeout:15000});
     await p.getByRole('tab',{name:'Sign up'}).click();
     await expect(p.getByRole('button',{name:/Create account/})).toBeVisible();
    }finally{await ctx.close()}
   }
 });
 await check('retired merchandise routes and links are absent',async()=>{
   const ctx=await context(1366);
   try{
    const p=await open(ctx,'');
    await expect(p.locator('a[href*="/merch/"]')).toHaveCount(0);
    for(const route of ['merch/','merch/come-alone-baby-tee/','images/merch/come-alone-baby-tee-cover.webp']) {
      const response=await ctx.request.get(new URL(route,u).href);
      assert.equal(response.status(),404,route);
    }
   } finally {await ctx.close()}
 });
 // The static inputs must not appear interactive until React can handle
 // real keyboard events. Delay all hydration scripts, verify locked controls,
 // then release and exercise the same searches (no real data or account writes).
 for(const [path,searchName,selectName,query] of [
   ['games/','Search games','Play mode','housie'],
   ['hosts/','Find a host','City','ui-audit-no-such-host-9812'],
 ]) await check('Search hydration readiness and keyboard input '+path+' at 390px',async()=>{
   const ctx=await context(390,true,true,1,'polish');
   let release, delayed=0;
   const gate=new Promise(resolve=>{release=resolve});
   try{
     const p=await ctx.newPage();
     await p.route('**/_next/static/**/*.js',async route=>{
       delayed++;await gate;await route.continue();
     });
     const response=await p.goto(new URL(path,base).href,{waitUntil:'commit',timeout:30000});
     assert.ok(response?.ok());
     const search=p.getByRole('searchbox',{name:searchName});
     const selector=p.getByRole('combobox',{name:selectName,exact:true});
     await expect(search).toBeVisible({timeout:20000});
     await expect.poll(()=>delayed).toBeGreaterThan(0);
     await expect(search).toBeDisabled();
     await expect(selector).toBeDisabled();
     if(path==='games/')await expect(p.getByRole('button',{name:'Solo',exact:true})).toBeDisabled();
     release();
     await expect(search).toBeEnabled({timeout:25000});
     await expect(selector).toBeEnabled({timeout:25000});
     await search.pressSequentially(query);
     await expect(search).toHaveValue(query);
     if(path==='games/'){
       await expect(p.locator('.deck-tile')).toHaveCount(1);
       await expect(p.locator('.deck-tile')).toContainText('Housie');
     }else await expect(p.getByText(/No hosts match this search/)).toBeVisible({timeout:20000});
   }finally{release();await ctx.close()}
 });
 await check('host directory search and city filter visible', async()=>{
   const ctx=await context(390);
   try{
    const p=await open(ctx,'hosts/');
    await expect(p.getByRole('heading',{name:'Meet your Minglos hosts'})).toBeVisible();
    await expect(p.getByRole('searchbox',{name:'Find a host'})).toBeVisible();
    await expect(p.getByRole('combobox',{name:'City',exact:true})).toBeVisible();
    const search=p.getByRole('searchbox',{name:'Find a host'});
    await expect(search).toBeEnabled({timeout:25000});
    await search.pressSequentially('ui-audit-no-such-host-9812');
    await expect(search).toHaveValue('ui-audit-no-such-host-9812');
    await expect(p.getByText(/No hosts match this search/)).toBeVisible({timeout:20000});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 await check('free event cards use clear label without zero rupees',async()=>{
   const ctx=await context(1366);
   try{
    const p=await open(ctx,'events/?price=free');
    await expect(p.getByRole('heading',{name:/Explore meetups/})).toBeVisible();
    const cards=p.locator('.card-free-booking');
    // Some staging cities may have no free dates: in this case unit coverage is authoritative.
    await expect(p.locator('[role=status]').filter({hasText:/event dates?|available dates/}).first()).toBeVisible({timeout:30000});
    if (local) await expect(cards.first()).toBeVisible();
    if (!(await cards.count())) console.log('No free dates in the staging city; price formatting covered by unit tests.');
    for (const card of await cards.all()) {
      await expect(card).toContainText('Free booking');
      await expect(card).not.toContainText('₹0');
    }
   }finally{await ctx.close()}
 });
 for (const width of [390,1366]) await check('low priority navigation, footer and modal keyboard at '+width+'px',async()=>{
   const ctx=await context(width);
   try {
     const p=await open(ctx,'saved/');
     await expect(p.getByRole('link',{name:'Log in or sign up'})).toBeVisible();
     const footer=p.locator('footer.site-footer');
     await expect(footer.locator('.foot-grid .foot-heading')).toHaveCount(3);
     await expect(footer).toContainText('© '+new Date().getFullYear());
     await expect(footer.locator('a.foot-soon')).toHaveCount(0);
     if(width>=600) {
       const more=p.getByRole('button',{name:'More',exact:false}).first();
       await more.focus(); await more.press('ArrowDown');
       const menu=p.getByRole('menu',{name:'More navigation'});
       await expect(menu).toBeVisible();
       const items=menu.getByRole('menuitem');
       await expect(items.first()).toBeFocused();
       await p.keyboard.press('End'); await expect(items.last()).toBeFocused();
       await p.keyboard.press('Escape'); await expect(more).toBeFocused();
       await expect(more).toHaveAttribute('aria-expanded','false');
     } else {
       const toggle=p.getByRole('button',{name:'Menu',exact:true});
       await toggle.click();
       const menu=p.getByRole('dialog',{name:'More',exact:true});
       await expect(menu).toBeVisible();
       await expect(menu.getByRole('button',{name:'Close menu'})).toBeFocused();
       await p.keyboard.press('Shift+Tab');
       const focusWithin=await menu.evaluate(el=>el.contains(document.activeElement));
       assert.ok(focusWithin,'Focus escaped mobile dialog');
       await p.keyboard.press('Escape'); await expect(toggle).toBeFocused();
       await expect(toggle).toHaveAttribute('aria-expanded','false');
     }
     const city=p.locator('.city-btn'); await city.click();
     const dialog=p.getByRole('dialog',{name:'Choose your city'});
     await expect(dialog).toBeVisible(); await p.keyboard.press('Shift+Tab');
     assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)));
     await p.keyboard.press('Escape'); await expect(city).toBeFocused();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 for (const width of [390,1366]) await check('Explore date, filter chips, map/list and reset at '+width+'px',async()=>{
   const ctx=await context(width);
   try {
     const p=await open(ctx,'events/');
     await expect(p.locator('.x-results [role=status]')).toContainText(/date/, {timeout:30000});
     const filters=p.locator('.x-filter-btn'); await filters.click();
     const panel=p.getByRole('dialog',{name:'Filters'});
     await expect(panel).toBeVisible();
     const date=panel.getByRole('combobox',{name:'Choose a specific date'});
     await expect(date.locator('option')).toHaveCount(29);
     await date.selectOption({index:28}); await expect(p).toHaveURL(/date=/);
     await expect(panel.getByRole('button',{name:/Show \d+ dates?/})).toBeVisible();
     await expect.poll(()=>panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
     const overflow=await panel.evaluate(el=>{ const box=el.getBoundingClientRect(); return [...el.querySelectorAll('fieldset,select,.xf-opts,.x-panel-foot')].filter(x=>{const r=x.getBoundingClientRect();return r.width && (r.right>box.right+1||r.left<box.left-1)}).map(x=>x.tagName+' '+x.className); });
     assert.deepEqual(overflow,[],'Filter controls exceed dialog width');
     await panel.getByRole('button',{name:/Show \d+ dates?/}).click();
     await expect(filters).toHaveAttribute('aria-expanded','false');
     await expect(p.locator('.x-active')).toContainText('Active filters:');
     await p.locator('.x-active').getByRole('button',{name:'Clear all',exact:true}).click();
     await expect(p).not.toHaveURL(/date=/);
     await p.getByRole('group',{name:'Quick date filters'}).getByRole('button',{name:'This weekend'}).click();
     await expect(p).toHaveURL(/when=weekend/);
     await p.getByRole('button',{name:'Remove This weekend'}).click();
     await expect(p).not.toHaveURL(/when=/);
     await p.getByRole('tab',{name:'Map view'}).click();
     await expect(p.getByRole('tab',{name:'Map view'})).toHaveAttribute('aria-selected','true');
     await p.getByRole('tab',{name:'List view'}).click();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 for(const width of [390,1366]) await check('Game search, mode, player filters and no-result recovery at '+width+'px',async()=>{
   const ctx=await context(width);
   try {
     const p=await open(ctx,'games/');
     const tiles=p.locator('.deck-tile'); await expect(tiles.first()).toBeVisible();
     const initial=await tiles.count(); assert.ok(initial>=25);
     const search=p.getByRole('searchbox',{name:'Search games'});
     // Static SSR can be visible before client scripts finish loading. Wait
     // for initial load and fonts; all search/filter results remain strict.
     await p.waitForLoadState('load');
     await p.evaluate(()=>document.fonts.ready);
     await expect(search).toBeEnabled({timeout:25000});
     await search.pressSequentially('housie'); await expect(search).toHaveValue('housie');
     await expect(tiles).toHaveCount(1); await expect(tiles).toContainText('Housie');
     await p.getByRole('combobox',{name:'Play mode'}).selectOption('online'); await expect(tiles).toHaveCount(1);
     await search.fill('memory match'); await expect(p.getByRole('heading',{name:'No games match'})).toBeVisible();
     await p.getByRole('button',{name:'Show all games'}).click(); await expect(tiles).toHaveCount(initial);
     await p.getByRole('button',{name:'Solo',exact:true}).click(); await expect(tiles).toHaveCount(3);
     await p.getByRole('combobox',{name:'Play mode'}).selectOption('online'); await expect(tiles).toHaveCount(0);
     await p.getByRole('button',{name:'Clear game filters'}).click(); await expect(tiles).toHaveCount(initial);
     await search.fill('housie'); await tiles.first().click();
     await expect(p.getByRole('heading',{name:'Housie'})).toBeVisible();
     await p.getByRole('button',{name:'Open paper-ticket caller'}).click();
     await p.getByRole('button',{name:'Call next number'}).click();
     await expect(p.getByText('1 of 90 called',{exact:true})).toBeVisible();
     await p.reload(); await expect(p.getByText('1 of 90 called',{exact:true})).toBeVisible();
     await expect(p.getByRole('link',{name:'‹ All games'})).toBeVisible();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 await check('Host application, partner validation and guide links',async()=>{
   const ctx=await context(390);
   try{
     const p=await open(ctx,'host/');
     await expect(p.getByRole('link',{name:/Start host application/})).toBeVisible();
     await p.getByRole('link',{name:/Start host application/}).click();
     await expect(p.locator('#host-application')).toBeVisible();
     await p.getByRole('button',{name:/Continue/}).click();
     await expect(p.getByText('Enter your full name.',{exact:true})).toBeVisible();
     await expect(p.getByRole('link',{name:'Need help?'})).toBeVisible();
     await expect(p.getByRole('heading',{name:'Host FAQs'})).toBeVisible();
     await expect(p.locator('.creator-benefit-grid article > span')).toHaveCount(0);
     await p.goto(new URL('partners/',base).href);
     await p.getByRole('link',{name:'Send an enquiry',exact:true}).click();
     await expect(p.locator('#partner-enquiry')).toBeVisible();
     await p.getByRole('button',{name:/Send enquiry/}).click();
     await expect(p.getByRole('alert').filter({hasText:'Add your name and the venue or brand name.'})).toBeVisible();
     await p.goto(new URL('about/',base).href);
     await p.locator('summary').filter({hasText:'Report anything'}).click();
     const contact=p.locator('main').getByRole('link',{name:'Help & safety'});
     await expect(contact).toHaveAttribute('href',u.pathname+'safety/#contact');
     await p.goto(new URL('guides/',base).href);
     const guides=p.locator('main a[href*="/guides/"]').filter({hasText:/./});
     await guides.first().click();
     await expect(p.getByRole('navigation',{name:'Breadcrumb'})).toBeVisible();
     await expect(p.getByRole('heading',{name:'Related meetup guides'})).toBeVisible();
     await expect(p.getByRole('navigation',{name:'Breadcrumb'}).getByRole('link',{name:'Meetup guides'})).toBeVisible();
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 }
} finally {await browser.close();server?.close()}
if(failures.length)throw Error('UI/UX regression failures: '+failures.join('; '));
console.log('All targeted UI/UX smoke checks passed.');


