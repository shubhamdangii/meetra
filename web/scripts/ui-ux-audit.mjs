// Read-only smoke test of a locally served export. Never submit a booking/account form.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const base = process.env.UI_AUDIT_BASE || 'http://localhost:3100/meetra-staging/';
const u = new URL(base);
if (!['localhost','127.0.0.1'].includes(u.hostname)) throw Error('UI audit must run against a local export');
const browser = await chromium.launch(process.env.HOST_CHROMIUM_PATH ? {executablePath:process.env.HOST_CHROMIUM_PATH} : {});
const local = u.pathname === '/meetra/';
const failures = [];
async function check(label, fn) {
  try { await fn(); console.log('PASS | '+label); }
  catch(e) { failures.push(label); console.log('FAIL | '+label+' | '+String(e.message).slice(0,480)); }
}
async function open(ctx, path) {
  const page = await ctx.newPage(); const target = new URL(path, base);
  assert.ok(target.href.startsWith(base));
  const response=await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:30000});
  assert.ok(response?.ok(), 'Page unavailable: '+path);
  return page;
}
async function context(width, mock = local, hasTouch = false, deviceScaleFactor = 1) {
  const ctx=await browser.newContext({hasTouch,deviceScaleFactor,viewport:{width,height:850},serviceWorkers:'block',reducedMotion:'reduce'});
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
      return r.fulfill({json:sample[endpoint]??[]});
    }
    return ['minglos.in','www.minglos.in'].includes(url.hostname) || (url.hostname.endsWith('.supabase.co') && url.origin!=='https://xzpujadspyhrtassekkd.supabase.co') ? r.abort() : r.continue();
  });
  return ctx;
}
try {
 for (const width of [320,390,768,1366]) await check('Homepage plan controls at '+width+'px',async()=>{
   const touch=width<1024;
   const ctx=await context(width,true,touch,width>=1100?1.25:1);
   try {
     const p=await open(ctx,'');
     const deck=p.locator('#deck');
     const active=deck.locator('.landing-carousel-dots [aria-current=true]');
     await expect(active).toHaveAttribute('aria-label',/^Plan 1:/);
     const header=p.locator('header.site-header');
     await expect(p.locator('body')).toHaveCSS('background-image',/linear-gradient/);
     await expect(p.locator('body')).toHaveCSS('background-color','rgb(255, 255, 255)');
     await expect(p.locator('.plan-sheet')).toHaveCSS('background-color','rgb(255, 255, 255)');
     await expect(p.locator('.feed-search')).toHaveCSS('position','sticky');
     await expect(p.locator('.story-rail:visible')).toHaveCount(width>=1100?2:0);
     // Verify homepage-only palette, phone section order, and actual original logo.
     await expect(header.locator('.brand-animated img')).toHaveAttribute('src',/\/images\/brand\/compact\.webp$/);
     await expect(p.locator('.feed-search')).toBeVisible();
     await expect.poll(()=>p.evaluate(()=>{
       const search=document.querySelector('.feed-search');
       const people=document.querySelector('.people-strip');
       const deck=document.querySelector('#deck');
       const request=document.querySelector('#request-plan');
       const firstShelf=document.querySelector('.feed-row');
       return search && people && deck && request && firstShelf &&
         Boolean(search.compareDocumentPosition(deck)&Node.DOCUMENT_POSITION_FOLLOWING) &&
         Boolean(deck.compareDocumentPosition(request)&Node.DOCUMENT_POSITION_FOLLOWING) &&
         Boolean(request.compareDocumentPosition(firstShelf)&Node.DOCUMENT_POSITION_FOLLOWING) &&
         (innerWidth<640?Boolean(firstShelf.compareDocumentPosition(people)&Node.DOCUMENT_POSITION_FOLLOWING):Boolean(people.compareDocumentPosition(search)&Node.DOCUMENT_POSITION_FOLLOWING));
     })).toBe(true);
     await expect(p.locator('.mood-picture:visible')).toHaveCount(width<640?8:0);
     if(width<640){
       await p.locator('#request-plan').scrollIntoViewIfNeeded();
       await expect.poll(()=>p.locator('.mood-picture').evaluateAll(images=>images.every(img=>img.complete&&img.naturalWidth>0))).toBe(true);
       await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
     }
     await expect(p.locator('body')).toHaveCSS('background-image',/rgb\(216, 239, 255\)/);
     // The actual self-hosted faces must load, including the Urbanist italic.
     await p.evaluate(()=>document.fonts.ready);
     await expect(p.locator('#deck .feed-heading h2')).toHaveCSS('font-family',/Montserrat/);
     await expect(p.locator('.feed-heading p').first()).toHaveCSS('font-family',/Urbanist/);
     await expect(p.locator('.story-note > span').first()).toHaveCSS('font-family',/Urbanist/);
     await expect(p.locator('.story-note > span').first()).toHaveCSS('font-style','italic');
     assert.ok(await p.evaluate(()=>{
       return ['#deck .feed-heading h2','.feed-heading p','.story-note > span'].every(selector=>{
         const style=getComputedStyle(document.querySelector(selector));
         return [...document.fonts].some(face=>face.status==='loaded' &&
           style.fontFamily.includes(face.family.replace(/"/g,'')) && face.style===style.fontStyle);
       });
     }),'A requested homepage font is not loaded');
     const glassNav=header.getByRole('navigation',{name:'Main'});
     const plans=glassNav.getByRole('link',{name:'Plans',exact:true});
     const things=glassNav.getByRole('link',{name:'Things to do',exact:true});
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
     const logoImage=header.locator('.brand-animated img');
     await p.emulateMedia({reducedMotion:'reduce'});
     await expect(logoImage).toHaveCSS('animation-name','none');
     if(!touch){
       // Keyboard focus previews the glass highlight without changing the selected anchor.
       await p.keyboard.press('Tab');
       await things.focus();
       await expect(things).toHaveAttribute('data-glass-active','');
       await expect(plans).toHaveAttribute('aria-current','page');
       await p.locator('.feed-search input').focus();
       await expect(plans).toHaveAttribute('data-glass-active','');
       await p.emulateMedia({reducedMotion:'no-preference'});
       await expect(logoImage).toHaveCSS('animation-name',/home-logo-wiggle/);
       assert.ok(await logoImage.evaluate(img=>{
         const animation=img.getAnimations().find(a=>a.animationName==='home-logo-wiggle');
         if(!animation)return false;
         const {delay,duration}=animation.effect.getTiming();
         animation.pause();animation.currentTime=delay;
         const before=getComputedStyle(img).transform;
         animation.currentTime=delay+Number(duration)*.05;
         return getComputedStyle(img).transform!==before;
       }),'Logo animation does not move');
       await p.emulateMedia({reducedMotion:'reduce'});
     }

     await p.locator('.people-toggle button').first().click();
     await expect(p.locator('.people-strip')).toContainText('Board Games & Chai');
     await p.locator('.people-toggle button').last().click();
     await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
     await expect(p.locator('#request-plan .moods-grid button')).toHaveCount(8);
     await expect(p.locator('.feed-row')).toHaveCount(5);
     await p.getByRole('button',{name:'Plan filters',exact:true}).click();
     const filters=p.locator('.feed-dialog');
     await filters.locator('[name=when]').selectOption('today');
     await filters.locator('[value=apply]').click();
     await expect(filters).toBeHidden();
     await expect(deck).toContainText('No matching plans');
     await deck.locator('.deck-empty button').click();
     await expect(active).toHaveAttribute('aria-label',/^Plan 1:/);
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
     if(touch){
       const rail=deck.getByRole('region',{name:'Meetups and plan ideas'});
       await rail.scrollIntoViewIfNeeded();
       const box=await rail.boundingBox();
       const session=await ctx.newCDPSession(p);
       for(let i=0;i<=8;i++) await session.send('Input.dispatchTouchEvent',{
         type:i?'touchMove':'touchStart',touchPoints:[{x:width*.65-i*16,y:box.y+box.height/2}]
       });
       await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
       await expect(active).toHaveAttribute('aria-label',/^Plan 2:/);
     }
     // Check the gradient and rounded edge, and never allow category labels to cross the pinned search.
     for (const y of [200,260,320,540,950,260]) {
       await p.evaluate(y=>window.scrollTo({top:y,behavior:'instant'}),y);
       await expect.poll(()=>p.evaluate(()=>{
         const header=document.querySelector('.home-header');
         const bottom=header.getBoundingClientRect().bottom;
         const search=document.querySelector('.feed-search');
         const bar=search.getBoundingClientRect();
         const tabs=document.querySelector('.feed-tabs');
         const rect=tabs.getBoundingClientRect();
         const overlap=rect.top < bar.bottom-1 && rect.bottom>bar.top && getComputedStyle(tabs).visibility!=='hidden';
         const bodyBg=getComputedStyle(document.body).backgroundImage;
         const panel=document.querySelector('.plan-sheet');
         const sheet=panel.getBoundingClientRect();
         const center=getComputedStyle(header,'::before');
         const sidePoints=[...document.querySelectorAll('.story-rail button,.story-rail a')].flatMap(el=>{
           const r=el.getBoundingClientRect();
           const x=r.left+r.width/2,y=r.top+r.height/2;
           return r.width>0 && x>0 && x<innerWidth && (x<sheet.left || x>sheet.right) && y>0 && y<bottom ? [{x,y}] : [];
         });
         return header.hasAttribute('data-feed-edge') &&
           bodyBg.includes('rgb(216, 239, 255)') &&
           getComputedStyle(header).backgroundImage==='none' &&
           getComputedStyle(header).backgroundColor==='rgba(0, 0, 0, 0)' &&
           center.backgroundImage===bodyBg && Math.abs(parseFloat(center.width)-sheet.width-4)<1 &&
           getComputedStyle(panel).boxShadow==='none' &&
           Math.abs(parseFloat(getComputedStyle(header,'::after').width)-sheet.width-4)<1 &&
           (innerWidth<1100 || sidePoints.length>0) &&
           sidePoints.every(({x,y})=>document.elementFromPoint(x,y)?.closest('.story-rail')) &&
           getComputedStyle(header,'::after').maskImage.includes('radial-gradient') &&
           !overlap && (!search.hasAttribute('data-pinned') || Math.abs(bar.top-bottom-12)<2);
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
     if(width>=640) await expect(p.locator('.feed-search')).not.toHaveAttribute('data-pinned','');
     await expect(p.locator('.feed-tabs')).not.toHaveAttribute('data-under-search','');
     const peopleImages=await p.locator('.people-strip .story-note img').evaluateAll(images=>images.map(img=>img.getAttribute('src')));
     assert.ok(peopleImages.length>=3 && new Set(peopleImages).size===peopleImages.length,'People prompts should have distinct relevant covers');
     if (width===390 || width===1366) {
       await p.evaluate(()=>window.scrollTo({top:1100,behavior:'instant'}));
       const dismiss=p.getByRole('button',{name:'Dismiss plan suggestions'});
       await expect(dismiss).toBeVisible({timeout:7500});
       await dismiss.click();
       await expect(p.locator('body')).not.toHaveCSS('overflow','hidden');
     }
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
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
      await expect(grid.locator('.foot-heading:visible')).toHaveCount(4);
      for (const name of ['Find a meetup','This weekend','Browse all games →','Online rooms','Secret Santa','Help & safety','Common questions','Meetup guides','Contact support','For brands & venues','Instagram','support.minglos@gmail.com']) {
        await expect(grid.getByRole('link',{name,exact:true})).toBeVisible();
      }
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
        const metrics=await footer.evaluate(el=>{
          const charm=el.querySelector('[aria-label="Swing the lemon and chili charm"]')?.parentElement?.getBoundingClientRect();
          const links=[...el.querySelectorAll('.foot-grid a, .foot-grid .foot-heading')];
          return { clear: !!charm && links.every(link=>{
            const r=link.getBoundingClientRect();
            return r.width && (r.right<=charm.left+1 || r.left>=charm.right-1 || r.bottom<=charm.top+1 || r.top>=charm.bottom-1);
          }), visible: links.every(link=>link.getBoundingClientRect().width>0) };
        });
        assert.ok(metrics.visible && metrics.clear,'Footer link/heading hidden or overlapping ornament');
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
 await check('login form and single note are immediately available at mobile and desktop widths',async()=>{
   for(const width of [390,1366]){
    const ctx=await context(width);
    try{
     const p=await open(ctx,'login/');
     await expect(p.getByRole('button',{name:'Log in →',exact:true})).toBeVisible({timeout:15000});
     await expect(p.locator('.auth-card')).toHaveCSS('opacity','1');
     await expect(p.locator('.login-typing-note:visible')).toHaveCount(1);
     await expect(p.locator('.login-typing-note:visible')).toContainText('Log in to find your next meetup.');
     await p.getByRole('tab',{name:'Sign up'}).click();
     await expect(p.getByRole('button',{name:/Create account/})).toBeVisible();
    }finally{await ctx.close()}
   }
 });
 await check('merch catalog front, back and detail assets resolve under staging base path',async()=>{
   const ctx=await context(1366);
   try{
    const p=await open(ctx,'merch/');
    const covers=p.locator('.mx-grid img.mx-product-cover');
    await expect(covers.first()).toBeVisible();
    const count=await covers.count();assert.ok(count>=10,'Missing merch cards');
    for(let i=0;i<count;i++){
      const img=covers.nth(i);await img.scrollIntoViewIfNeeded();
      await expect.poll(()=>img.evaluate(el=>el.complete&&el.naturalWidth>0),{timeout:15000}).toBe(true);
      assert.ok((await img.getAttribute('src')).startsWith(u.pathname+'images/merch/'),'Invalid merch base path');
    }
    await p.locator('.mx-flip').first().click();
    await expect(covers.first()).toHaveAttribute('src', /-back\.webp$/);
    await expect.poll(()=>covers.first().evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
    // A standalone product page uses the same asset helper as the catalog.
    const detail=await open(ctx,'merch/come-alone-baby-tee/');
    const images=detail.locator('img.mx-product-cover,img.mx-product-detail');
    await expect(images.first()).toBeVisible();
    for(const image of await images.all()){
      await image.scrollIntoViewIfNeeded();
      await expect.poll(()=>image.evaluate(el=>el.complete&&el.naturalWidth>0),{timeout:15000}).toBe(true);
      assert.ok((await image.getAttribute('src')).startsWith(u.pathname+'images/merch/'));
    }
   } finally {await ctx.close()}
 });
 await check('host directory search and city filter visible', async()=>{
   const ctx=await context(390);
   try{
    const p=await open(ctx,'hosts/');
    await expect(p.getByRole('heading',{name:'Meet your Minglos hosts'})).toBeVisible();
    await expect(p.getByRole('searchbox',{name:'Find a host'})).toBeVisible();
    await expect(p.getByRole('combobox',{name:'City',exact:true})).toBeVisible();
    await p.getByRole('searchbox',{name:'Find a host'}).fill('ui-audit-no-such-host-9812');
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
     await expect(footer.locator('.foot-grid .foot-heading')).toHaveCount(4);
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
     await search.fill('housie'); await expect(tiles).toHaveCount(1); await expect(tiles).toContainText('Housie');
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
} finally {await browser.close()}
if(failures.length)throw Error('UI/UX regression failures: '+failures.join('; '));
console.log('All targeted UI/UX smoke checks passed.');

