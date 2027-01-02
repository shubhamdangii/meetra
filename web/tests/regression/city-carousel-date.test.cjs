const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const src=fs.readFileSync(path.join(root,'src/components/CityCarousel.tsx'),'utf8');
const footer=src.slice(src.indexOf('<div className="cs-footer">'),src.indexOf('<Lightbox photos={list}'));
assert.doesNotMatch(footer,/<button|Previous photo|Next photo|Pause slideshow|Play slideshow/,'no slideshow controls in photo footer');
assert.match(footer,/<time[^>]*dateTime=\{p\.day\}/,'event date is semantic and uses recorded day');
assert.match(footer,/p\.day\s*&&/,'unknown dates are not fabricated');
assert.match(src,/timeZone:"Asia\/Kolkata"/,'event date uses India time');
assert.match(src,/setInterval\([^\n]*,6500\)/,'photo rotates every 6.5 seconds to reduce competing image work');
assert.match(src,/ArrowRight/,'keyboard navigation retained');
assert.match(src,/onPointerUp/,'swipe retained');
assert.match(src,/<Lightbox photos=\{list\}/,'photo lightbox retained');
console.log('PASS landing hero city carousel date, no previous/pause/next buttons, swipe, keyboard, autoplay and lightbox preserved');
if(process.argv.includes('--browser')) (async()=>{
 const http=require('node:http'),{chromium,devices,webkit}=require('playwright'),{expect}=require('@playwright/test');
 const out=path.join(root,'out'),base=process.env.SPEED_BASE_PATH??'';
 const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain'};
 const server=http.createServer((req,res)=>{
  let p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(base&&p.startsWith(base+'/'))p=p.slice(base.length);
  const f=path.resolve(out,'.'+p+(p.endsWith('/')?'index.html':''));
  if(!f.startsWith(out+path.sep))return res.writeHead(403).end();
  fs.readFile(f,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(e?'Missing':f.endsWith('.html')?d.toString().replaceAll('; upgrade-insecure-requests',''):d)});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  const safari=process.env.CAROUSEL_BROWSER==='webkit';
  browser=safari?await webkit.launch():await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  for(const width of [320,390,1366]){
   const ctx=await browser.newContext({...(width<600?devices[safari?'iPhone 13':'Pixel 7']:{}),viewport:{width,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
   await ctx.routeWebSocket('**/*',s=>s.close());
   const archiveRows=[
    ['x1132-delhi-20261213','Jibhi & Shoja Mountain Escape','delhi',['Come Alone Club']],
    ['x-solo-jaipur','Solo meetup in Jaipur','jaipur',['Solo friendly']],
    ['x-solo-new','Future Solo meetup','mumbai',['Come Alone Club']],
    ['x-group-only','Group meetup only','bhilwara',[]],
   ].map(([plan_ref,title,city_slug,tags])=>({plan_ref,title,city_slug,tags,category:'other',status:'approved',is_active:true,
     starts_at:'2026-12-13T00:00:00Z',ends_at:plan_ref==='x-solo-new'?'2099-12-15T00:00:00Z':'2026-12-15T00:00:00Z'}));
   const soloStart = new Date(Date.now() + 3 * 864e5);
   const openSolo = {id:99901,plan_ref:'x99901-delhi-solo',city_slug:'delhi',title:'Solo Coffee Social',category:'chai',
    starts_on:soloStart.toISOString().slice(0,10),time_label:'6:00 PM',end_label:'7:00 PM',area:'Connaught Place',
    price:199,price_type:'per person',payment_mode:'whatsapp',seats:12,emoji:'☕',blurb:'Meet other solo guests.',
    steps:[],tags:['Come Alone Club'],host_name:'Host',host_id:1,status:'approved',is_active:true,verified:true,
    starts_at:soloStart.toISOString(),ends_at:new Date(soloStart.getTime()+3600000).toISOString(),booking_closes_at:new Date(soloStart.getTime()-3600000).toISOString()};
   const bhilwaraPlans=[
    {...openSolo,id:99902,plan_ref:'x99902-bhilwara-games',city_slug:'bhilwara',title:'Bhilwara Board Games',category:'games',price:0,price_type:'free',tags:[]},
    {...openSolo,id:99903,plan_ref:'x99903-bhilwara-coffee',city_slug:'bhilwara',title:'Bhilwara Coffee Social',tags:[],
      starts_on:new Date(+soloStart+864e5).toISOString().slice(0,10),starts_at:new Date(+soloStart+864e5).toISOString(),ends_at:new Date(+soloStart+900e5).toISOString(),booking_closes_at:new Date(+soloStart+828e5).toISOString()},
   ];
   let releaseCatalogue;
   const catalogueGate=new Promise(resolve=>{releaseCatalogue=resolve});
   if(width!==390)releaseCatalogue();
   await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin===origin)return r.continue();
    const op=u.pathname.split('/').pop();
    if(op==='custom_plans' && u.searchParams.has('ends_at')) return r.fulfill({json:archiveRows});
    if(op==='custom_plans' && u.searchParams.has('starts_on')) { await catalogueGate; return r.fulfill({json:[openSolo,...bhilwaraPlans]}); }
    if(op==='photo_diaries' && u.searchParams.has('order')) return r.fulfill({json:[{
      plan_ref:'x1132-delhi-20261213',title:'Jibhi & Shoja Mountain Escape',city_slug:'delhi',
      starts_at:'2026-12-13T00:00:00Z',cover:base+'/images/recaps/gouransh-live-bhilwara/4.webp',photos:2,
    }]});
    return r.fulfill({json:op==='homepage_theme'?{mode:'default',month:null,revision:999999999,photo_order:{bhilwara:['date-1','date-2']}}:op==='cities'?[{slug:'bhilwara',name:'Bhilwara',is_live:true},{slug:'delhi',name:'Delhi',is_live:true}]:op==='photo_diaries'?[{plan_ref:'delhi-photo-fixture',title:'Jibhi & Shoja Mountain Escape | 3D/2N',city_slug:'delhi',starts_at:'2026-12-20T00:00:00Z',cover:base+'/images/recaps/gouransh-live-bhilwara/3.webp'}]:op==='city_carousel_photos'?[{key:'date-1',src:base+'/images/recaps/gouransh-live-bhilwara/1.webp',caption:'Dated meetup first',day:'2026-12-06'},{key:'date-2',src:base+'/images/recaps/gouransh-live-bhilwara/2.webp',caption:'Dated meetup second',day:'2026-12-13'}]:[]});
   });
   await ctx.addInitScript(()=>localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara')));
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+base+'/',{waitUntil:'domcontentloaded'});
   // The redesigned homepage intentionally no longer mounts the legacy city-photo hero.
   // Keep the source-level date, keyboard, swipe and lightbox checks above; test the
   // active seven-day landing feed and its real event dates here.
   const deck=page.locator('#main #deck');
   await expect(deck.getByRole('heading',{name:'Next 7 days'})).toBeVisible();
   await expect(page.locator('.cityshot,.swap-hero')).toHaveCount(0);
   if(width===390){
    const loading=deck.locator(':scope > .deck-skel');
    try{
     await expect(loading).toBeVisible({timeout:20000});
     await expect(loading.locator('.deck-loading-label')).toHaveText('Loading plans…');
     await expect(deck.getByRole('region',{name:'Upcoming events'})).toHaveCount(0);
    }finally{releaseCatalogue();}
   }
   // Hydration may replace the initial CityFeed node as the stored city settles.
   // Re-query the live DOM on each poll; do not retain a detached element handle.
   await expect.poll(()=>page.evaluate(()=>{
    const deck=document.querySelector('#main #deck');
    if(!deck)return false;
    deck.scrollIntoView({block:'start'});
    const box=deck.getBoundingClientRect();
    return deck.isConnected && box.bottom>0 && box.top<innerHeight;
   }),{timeout:20000}).toBe(true);
   const rail=page.getByRole('region',{name:'Upcoming events'});
   await expect(rail).toBeVisible({timeout:20000});
   await expect(rail).toHaveAttribute('data-ready','',{timeout:10000});
   // The approved compact feed sizes its fan with clamp(194px,51vw,218px)
   // on phones and reserves 205px on desktop. Verify the rendered carousel
   // fills that space instead of enforcing the retired hero's 220px minimum.
   const minRailHeight=width<640?Math.max(194,Math.min(width*.51,218)):205;
   await expect.poll(()=>rail.evaluate((el,minHeight)=>{
    const box=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();
    return box.height>=minHeight-1 && Math.abs(box.height-parent.height)<=1 && box.width>0 && Math.abs(box.width-parent.width)<=1;
   },minRailHeight),{timeout:10000}).toBe(true);
   await expect(rail.locator('.circular-carousel__stage')).toHaveCSS('opacity','1',{timeout:10000});
   await expect(rail.locator('.circular-carousel__tile:visible').first()).toBeVisible({timeout:10000});
   const cards=rail.locator('.circular-carousel__card');
   await expect(cards).toHaveCount(2);
   await expect(page.locator('#deck .landing-plan-summaries .plan-title')).toHaveText(['Bhilwara Board Games','Bhilwara Coffee Social']);
   const carousel=page.locator('#deck .landing-carousel');
   const position=async label=>carousel.getByRole('link',{name:label}).evaluate(el=>{
    const rect=el.getBoundingClientRect(),container=el.closest('.landing-carousel').getBoundingClientRect();
    return {top:Math.round(rect.top-container.top),left:Math.round(rect.left-container.left),width:Math.round(rect.width)};
   });
   const first=await position('Request a free seat');
   await carousel.getByRole('button',{name:/^Plan 2: Bhilwara Coffee Social/}).click();
   await expect(carousel.getByRole('link',{name:'Request · ₹0 now'})).toBeVisible();
   assert.deepEqual(await position('Request · ₹0 now'),first,'changing event details keeps the action stationary');
   await carousel.getByRole('button',{name:'Next plan'}).click();
   await expect(carousel.getByRole('link',{name:'Request a free seat'})).toBeVisible();
   await expect(page.getByRole('button',{name:'Unwrap the surprise gift'})).toHaveCount(0);
   const schedule=page.locator('#weekly-schedule');
   await expect(schedule.getByRole('heading',{name:'Events by day'})).toBeVisible();
   await expect(schedule.locator('.week-event-title')).toHaveText(['Bhilwara Board Games','Bhilwara Coffee Social']);
   const dates=await schedule.locator('[data-ticket-date]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('datetime')));
   assert.deepEqual(dates,bhilwaraPlans.map(p=>p.starts_on),'semantic event dates stay in chronological order');
   await expect(schedule.getByRole('link',{name:'Explore all events'})).toHaveAttribute('href',/\/events\/$/);
   if(width<768){await expect(page.locator('#around-city + #request-plan')).toBeVisible();}
   if(width===390){
    // The removed homepage club panel is not restored. Its existing Explore route
    // must still show cross-city listings and the scoped past archive.
    await page.goto(origin+base+'/events/?solo=1&club=1');
    await expect(page.getByRole('heading',{name:'Come Alone Club All cities'})).toBeVisible();
    const crossCity=page.locator('.x-grid .card').filter({hasText:'Solo Coffee Social'});
    await expect(crossCity).toBeVisible();
    // The redesigned compact ticket shows the area, not a separate city label.
    // Verify the actual Delhi fixture remains reachable from Bhilwara's club.
    await expect(crossCity.locator('[data-plan-place]')).toHaveText('Connaught Place');
    await expect(crossCity.getByRole('link',{name:'Solo Coffee Social'})).toHaveAttribute('href',/\/event\/\?id=x99901-delhi-solo$/);
    const archive=page.getByRole('region',{name:'Past Solo Meetups'});
    await expect(archive.getByText('Jibhi & Shoja Mountain Escape')).toBeVisible();
    await expect(archive.getByText('Solo meetup in Jaipur')).toBeVisible();
    await expect(archive.getByText('Community photo', {exact:true})).toHaveCount(1);
    const communityCover=archive.getByRole('img', {name:'Photo from another Minglos meetup'});
    await expect(communityCover).toHaveCount(1);
    await communityCover.scrollIntoViewIfNeeded();
    await expect.poll(()=>communityCover.evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
    const tripCard=archive.getByRole('link').filter({hasText:'Jibhi & Shoja Mountain Escape'});
    await expect(tripCard.getByText('2 photos')).toBeVisible();
    await expect(tripCard.getByRole('img')).toHaveAttribute('src',/gouransh-live-bhilwara\/4\.webp/);
    await expect(archive.getByText('Future Solo meetup')).toHaveCount(0);
    await expect(archive.getByText('Group meetup only')).toHaveCount(0);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('mt-browsing-city'))),'bhilwara');
    await page.locator('.city-btn').click();
    await page.locator('.mg-city-card[data-city="delhi"]').click();
    await page.locator('.city-btn').click();
    await expect(page.locator('.mg-city-name')).toHaveText(['Bhilwara','Delhi']);
    await expect(page.locator('.mg-city-card[data-city="delhi"]')).toHaveAttribute('aria-current','true');
    await page.getByRole('button',{name:'Close city selector'}).click();
    await expect(page.getByRole('heading',{name:'Come Alone Club All cities'})).toBeVisible();
    await expect(archive.getByText('Solo meetup in Jaipur')).toBeVisible();
    await page.getByRole('button',{name:'Remove Come Alone Club'}).click();
    await expect(archive).toHaveCount(0);
    await page.goto(origin+base+'/events/?solo=1');
    await expect(page.getByRole('heading',{name:/Come Alone Club/})).toBeVisible();
    await expect(archive).toHaveCount(0);
    console.log('PASS Solo archive is cross-city and restricted to the homepage club entry');
   }
   assert.deepEqual(errors,[]);
   console.log('PASS '+width+'px: below-fold carousel loads after scroll');
   console.log('PASS '+width+'px: new catalogue dates, carousel controls, retired overlays and weekly schedule');
   await ctx.close();
  }
  // Slow catalogue/placeholder handling was tested on the phone feed above.
  const motion=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'no-preference',serviceWorkers:'block'});
  await motion.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.fulfill({json:[]}));
  await motion.routeWebSocket('**/*',s=>s.close());
  const seasonalPage=await motion.newPage();
  await seasonalPage.clock.setFixedTime(new Date('2026-12-20T12:00:00+05:30'));
  await seasonalPage.goto(origin+base+'/events/',{waitUntil:'domcontentloaded'});
  const sleigh=seasonalPage.locator('[data-seasonal-sleigh]');
  await expect(sleigh).toHaveCount(0);
  await seasonalPage.goto(origin+base+'/',{waitUntil:'domcontentloaded'});
  await expect(sleigh).toHaveCount(0);
  await expect(seasonalPage.locator('#deck')).toBeVisible();
  console.log('PASS nonessential flying overlay stays absent on homepage and Explore; redesigned feed remains visible');
  await motion.close();
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
