// Read-only browser check: opens the public event and selects passes without submitting anything.
// Usage: HOST_CHROMIUM_PATH=/path/to/chrome BASE_URL=https://minglos.in node tests/audit/bollytech-responsive-regression.cjs
const {chromium, webkit, devices, expect}=require('@playwright/test');
const assert=require('node:assert/strict');
const base=(process.env.BASE_URL || 'https://minglos.in').replace(/\/$/,'');
const path=process.env.EVENT_PATH||'/e/bhilwara/bollytech-pre-new-year-party/';
const invite=process.env.BOLLYTECH_INVITE_TOKEN;
const pin='25.367055,74.626289';
const sizes=[{name:'phone',width:390,height:844,touch:true},{name:'small-phone',width:320,height:740,touch:true},{name:'tablet',width:768,height:1024,touch:true},{name:'tablet-wide',width:820,height:1180,touch:true},{name:'laptop',width:1366,height:900,touch:false}];
(async()=>{
 const browser=process.env.BOLLY_WEBKIT ? await webkit.launch() : await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH||undefined,args:['--no-sandbox'],...(process.env.BOLLY_PROXY?{proxy:{server:process.env.BOLLY_PROXY,bypass:'localhost,127.0.0.1'}}:{})});
 let passed=0;
 try{
 for(const size of sizes.filter(s=>!process.env.DEVICE_FILTER||new RegExp(process.env.DEVICE_FILTER).test(s.name))) {
  const ctx=await browser.newContext({...(size.touch?devices[process.env.BOLLY_WEBKIT?'iPhone 13':'Pixel 5']:{}),viewport:{width:size.width,height:size.height},hasTouch:size.touch,isMobile:size.touch,reducedMotion:'reduce',serviceWorkers:'block',ignoreHTTPSErrors:!!process.env.BOLLY_PROXY});
  await ctx.addInitScript(()=>localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara')));
  try {
   for(const mode of ['paid',...(invite?['creator']:[])]) {
    const page=await ctx.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+path+(mode==='creator'?(path.includes('?')?'&':'?')+'invite='+encodeURIComponent(invite):''),{waitUntil:'domcontentloaded',timeout:45000});
    await expect(page.locator('#book')).toBeVisible({timeout:45000});
    if(mode==='paid'){
     const options=page.locator('input[name=bollytech-pass]');
     await expect(options).toHaveCount(3,{timeout:30000});
     for(const index of [0,1,2]) {await options.nth(index).check();await expect(options.nth(index)).toBeChecked();}
     await options.first().check();
    } else {
     await expect(page.getByRole('region',{name:'Creator invitation'})).toBeVisible({timeout:30000});
     await expect(page.getByText('Complimentary solo pass',{exact:true})).toBeVisible({timeout:30000});
     await expect(page.getByText('₹0',{exact:true}).first()).toBeVisible();
     await expect(page.locator('input[name=bollytech-pass]')).toHaveCount(0);
    }
    const poster=page.locator('.ev-hero img[src*="/bollytech-bhilwara-20261226/poster.webp"]');
    await expect(poster).toBeVisible();
    await page.waitForFunction(()=>document.fonts.status==='loaded');
    await page.waitForTimeout(600);
    const m=await page.evaluate(()=>{const box=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom,r:r.right}};const img=document.querySelector('.ev-hero img[src*="/bollytech-bhilwara-20261226/poster.webp"]');return{width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,poster:box(img),hero:box(img.closest('.ev-hero')),book:box(document.getElementById('book')),heading:box(document.querySelector('.ev-head')),natural:[img.naturalWidth,img.naturalHeight],fit:getComputedStyle(img).objectFit}});
    assert.ok(m.natural[0]>0,'poster loaded');
    assert.ok(m.scroll<=m.width+1,'no horizontal overflow');
    if(size.width<700){
     assert.ok(Math.abs(m.poster.x)<2&&Math.abs(m.poster.r-m.width)<2,'phone poster flush to viewport edges');
     assert.ok(Math.abs(m.poster.w/m.poster.h-m.natural[0]/m.natural[1])<0.015,'phone poster uncropped');
    } else {
     assert.ok(m.hero.x<m.heading.x,'poster left, booking right');
     assert.ok(Math.abs(m.hero.y-m.heading.y)<3,'poster starts at heading top');
     assert.ok(Math.abs(m.hero.b-m.book.b)<3,'poster and booking share bottom baseline');
     assert.equal(m.fit,'contain','poster artwork never cropped');
    }
    const map=page.getByRole('link',{name:'Open Spectrum Restro & Bar pin in Google Maps'});
    await expect(map).toBeVisible();
    const url=new URL(await map.getAttribute('href'));
    assert.equal(url.hostname,'www.google.com');assert.equal(url.searchParams.get('query'),pin);
    await expect(page.locator('#where .amap-pin')).toHaveCount(1,{timeout:15000});
    await page.locator('#where').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>[...document.querySelectorAll('#where .amap-tile')].some(img=>img.complete&&img.naturalWidth>0),{},{timeout:15000});
    if(process.env.SCREENSHOT_DIR){await page.screenshot({path:process.env.SCREENSHOT_DIR+'/'+size.name+'-'+mode+'.png',fullPage:true,animations:'disabled'});}
    assert.deepEqual(errors,[],'no uncaught page errors');
    console.log('PASS',size.name,mode,'poster',Math.round(m.hero.w)+'x'+Math.round(m.hero.h),'baseline',Math.round(m.hero.b-m.book.b));passed++;
    await page.close();
   }
  }finally{await ctx.close();}
 }
 }finally{await browser.close();}
 console.log(passed+' responsive checks passed; no booking or payment was submitted.');
})().catch(e=>{console.error(e.message);process.exit(1)});
