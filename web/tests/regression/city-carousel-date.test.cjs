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
assert.match(src,/setInterval\([^\n]*,2500\)/,'photo rotates every 2.5 seconds');
assert.match(src,/ArrowRight/,'keyboard navigation retained');
assert.match(src,/onPointerUp/,'swipe retained');
assert.match(src,/<Lightbox photos=\{list\}/,'photo lightbox retained');
console.log('PASS landing hero city carousel date, no previous/pause/next buttons, swipe, keyboard, autoplay and lightbox preserved');
if(process.argv.includes('--browser')) (async()=>{
 const http=require('node:http'),{chromium,devices}=require('playwright'),{expect}=require('@playwright/test');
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
  browser=await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  for(const width of [320,390,1366]){
   const ctx=await browser.newContext({...(width<600?devices['Pixel 7']:{}),viewport:{width,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
   await ctx.routeWebSocket('**/*',s=>s.close());
   const archiveRows=[
    ['x1132-delhi-20261213','Jibhi & Shoja Mountain Escape','delhi',['Come Alone Club']],
    ['x-solo-jaipur','Solo meetup in Jaipur','jaipur',['Solo friendly']],
    ['x-solo-new','Future Solo meetup','mumbai',['Come Alone Club']],
    ['x-group-only','Group meetup only','bhilwara',[]],
   ].map(([plan_ref,title,city_slug,tags])=>({plan_ref,title,city_slug,tags,category:'other',status:'approved',is_active:true,
     starts_at:'2026-12-13T00:00:00Z',ends_at:plan_ref==='x-solo-new'?'2099-12-15T00:00:00Z':'2026-12-15T00:00:00Z'}));
   await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin===origin)return r.continue();
    const op=u.pathname.split('/').pop();
    if(op==='custom_plans' && u.searchParams.has('ends_at')) return r.fulfill({json:archiveRows});
    if(op==='photo_diaries' && u.searchParams.has('order')) return r.fulfill({json:[{
      plan_ref:'x1132-delhi-20261213',title:'Jibhi & Shoja Mountain Escape',city_slug:'delhi',
      starts_at:'2026-12-13T00:00:00Z',cover:base+'/images/recaps/gouransh-live-bhilwara/4.webp',photos:2,
    }]});
    return r.fulfill({json:op==='homepage_theme'?{mode:'default',month:null,revision:999999999,photo_order:{bhilwara:['date-1','date-2']}}:op==='cities'?[{slug:'bhilwara',name:'Bhilwara',is_live:true},{slug:'delhi',name:'Delhi',is_live:true}]:op==='photo_diaries'?[{plan_ref:'delhi-photo-fixture',title:'Jibhi & Shoja Mountain Escape | 3D/2N',city_slug:'delhi',starts_at:'2026-12-20T00:00:00Z',cover:base+'/images/recaps/gouransh-live-bhilwara/3.webp'}]:op==='city_carousel_photos'?[{key:'date-1',src:base+'/images/recaps/gouransh-live-bhilwara/1.webp',caption:'Dated meetup first',day:'2026-12-06'},{key:'date-2',src:base+'/images/recaps/gouransh-live-bhilwara/2.webp',caption:'Dated meetup second',day:'2026-12-13'}]:[]});
   });
   await ctx.addInitScript(()=>localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara')));
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const splitCss=fs.existsSync(path.join(out,'site-home.css'));
   if(base==='/meetra-staging')assert.ok(splitCss,'homepage first-paint stylesheet generated');
   let unblockCss=()=>{};
   if(splitCss){
    const pending=new Promise(resolve=>{unblockCss=resolve});
    await page.route('**/site.css?*',async route=>{await pending;await route.continue()});
   }
   await page.goto(origin+base+'/',{waitUntil:'domcontentloaded'});
   if(splitCss){
     try {
       await expect(page.locator('.cityshot .cs-footer')).toContainText('Dated meetup first',{timeout:20000});
       await page.evaluate(()=>document.fonts.ready);
       const snapshot=()=>page.evaluate(()=>{
        const selectors=['.site-header','.site-header .logo','.site-header .city-btn','.swap-hero','.swap-grid','.swap-text','.swap-h1','.hero-sub','.hero-ctas','.hero-explore','.cityshot','.cs-print','.cs-pic','.cs-footer','.cs-date','.tabbar'];
        const props=['display','position','fontFamily','fontSize','fontWeight','lineHeight','color','backgroundColor','backgroundImage','borderRadius','borderTopWidth','paddingTop','paddingRight','paddingBottom','paddingLeft','marginTop','marginBottom','gap','boxShadow','textAlign','overflow','width','height'];
        return Object.fromEntries(selectors.map(sel=>{const el=document.querySelector(sel);if(!el)return [sel,null];const style=getComputedStyle(el);return [sel,Object.fromEntries(props.map(key=>[key,style[key]]))]}));
       });
       const before=await snapshot();
       unblockCss();
       await page.waitForFunction(()=>[...document.querySelectorAll('link')].some(l=>l.href.includes('/site.css?')&&l.media==='all'&&l.sheet));
       await page.evaluate(()=>document.fonts.ready);
       const after=await snapshot();
       assert.deepEqual(before,after,'first-paint critical CSS matches complete CSS at '+width+'px');
       console.log('PASS '+width+'px first-paint and full CSS computed styles match');
     }finally{unblockCss();}
   }
   const footer=page.locator('.cityshot .cs-footer'),photo=page.locator('.cityshot .cs-pic');
   await expect(footer).toContainText('Dated meetup first',{timeout:20000});
   await expect(footer.locator('time')).toHaveText('6 Dec 2026');
   await expect(footer.locator('button')).toHaveCount(0);
   const dateFits=await footer.evaluate(el=>{const r=el.getBoundingClientRect(),d=el.querySelector('time').getBoundingClientRect(),caption=el.querySelector('div').getBoundingClientRect();return d.left>=caption.right-1&&d.right<=r.right+1&&d.bottom<=r.bottom+1});
   assert.ok(dateFits,'event date fits without overlapping caption');
   await photo.focus();await photo.press('ArrowRight');
   await expect(footer.locator('small')).toHaveText('Delhi');
   await photo.press('ArrowRight');
   await expect(footer.locator('time')).toHaveText('13 Dec 2026');
   await expect(footer).toContainText('Dated meetup second');
   await expect(photo.locator('span')).toHaveCount(0);
   for (let step=0; step<40; step++) {
     if ((await footer.locator('time').allTextContents()).some(date=>date.includes('20 Dec 2026'))) break;
     await photo.press('ArrowRight');
   }
   await expect(footer.locator('b')).toHaveText('Jibhi & Shoja');
   await expect(footer.locator('b')).toHaveCSS('white-space','nowrap');
   await expect(footer.locator('time')).toHaveText('20 Dec 2026');
   await page.locator('#deck').scrollIntoViewIfNeeded();
   const rail=page.getByRole('region',{name:'Meetups and plan ideas'});
   await expect(rail).toBeVisible({timeout:20000});
   await expect(rail).toHaveAttribute('data-ready','',{timeout:10000});
   await expect(rail.locator('.circular-carousel__stage')).toHaveCSS('opacity','1',{timeout:10000});
   await expect(rail.locator('.circular-carousel__tile:visible').first()).toBeVisible({timeout:10000});
   const cards=rail.locator('.circular-carousel__card');
   await expect(cards).toHaveCount(10);
   const titledCards=cards.and(rail.locator('[data-front-title]'));
   await expect(titledCards).toHaveCount(5);
   const titleStrips=titledCards.locator('.circular-carousel__front-title');
   await expect(titleStrips.first()).toHaveCSS('background-color','rgb(243, 255, 37)');
   await expect(titleStrips.first()).toHaveCSS('color','rgb(20, 20, 20)');
   assert.ok(await rail.evaluate(el => [...el.querySelectorAll('.circular-carousel__front-title')].every(title => {
     const surface=title.parentElement, frame=surface.parentElement, photo=frame.querySelector('.circular-carousel__photo');
     return frame.classList.contains('circular-carousel__frame') && getComputedStyle(frame).overflow==='hidden'
       && surface.style.left===photo.style.left && surface.style.top===photo.style.top
       && surface.style.width===photo.style.width && surface.style.height===photo.style.height;
   })), 'neon captions share the curved photo tiles and stay clipped within each card');
   for(const selector of ['#how','.home-past-experiences']){
    const section=page.locator(selector);
    await section.scrollIntoViewIfNeeded();
    await expect(section.locator('h2').first()).toBeVisible();
    assert.ok(await section.evaluate(el=>el.getBoundingClientRect().height>0),'Deferred section renders when scrolled');
   }
   if(width===390){
    const clubLink=page.locator('.solo-club a');
    await expect(clubLink).toHaveAttribute('href',/solo=1.*club=1/);
    await clubLink.click();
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
    await page.getByRole('group',{name:'Quick category filters'}).getByRole('button',{name:'Come Alone Club'}).click();
    await expect(archive).toHaveCount(0);
    await page.goto(origin+base+'/events/?solo=1');
    await expect(page.getByRole('heading',{name:/Come Alone Club/})).toBeVisible();
    await expect(archive).toHaveCount(0);
    console.log('PASS Solo archive is cross-city and restricted to the homepage club entry');
   }
   assert.deepEqual(errors,[]);
   console.log('PASS '+width+'px: below-fold carousel loads after scroll');
   console.log('PASS '+width+'px: carousel footer date fits and changes with keyboard navigation, no controls');
   await ctx.close();
  }
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
