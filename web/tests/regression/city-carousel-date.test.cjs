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
assert.match(src,/setInterval\(/,'automatic rotation retained');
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
   await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin===origin)return r.continue();
    const op=u.pathname.split('/').pop();
    return r.fulfill({json:op==='homepage_theme'?{mode:'default',month:null,revision:999999999,photo_order:{bhilwara:['date-1','date-2']}}:op==='cities'?[{slug:'bhilwara',name:'Bhilwara',is_live:true},{slug:'delhi',name:'Delhi',is_live:true}]:op==='photo_diaries'?[{plan_ref:'delhi-photo-fixture',title:'Delhi meetup photo',city_slug:'delhi',starts_at:'2026-12-20T00:00:00Z',cover:base+'/images/recaps/gouransh-live-bhilwara/3.webp'}]:op==='city_carousel_photos'?[{key:'date-1',src:base+'/images/recaps/gouransh-live-bhilwara/1.webp',caption:'Dated meetup first',day:'2026-12-06'},{key:'date-2',src:base+'/images/recaps/gouransh-live-bhilwara/2.webp',caption:'Dated meetup second',day:'2026-12-13'}]:[]});
   });
   await ctx.addInitScript(()=>localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara')));
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+base+'/',{waitUntil:'domcontentloaded'});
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
   const slideCount = Number((await photo.locator('span').innerText()).split('/')[1]);
   for (let step=0; step<slideCount && !(await footer.innerText()).includes('Delhi meetup photo'); step++) await photo.press('ArrowRight');
   await expect(footer).toContainText('Delhi meetup photo');
   await expect(footer.locator('time')).toHaveText('20 Dec 2026');
   await page.locator('#deck').scrollIntoViewIfNeeded();
   const rail=page.getByRole('region',{name:'Meetups and plan ideas'});
   await expect(rail).toBeVisible({timeout:20000});
   await expect(rail).toHaveAttribute('data-ready','',{timeout:10000});
   await expect(rail.locator('.circular-carousel__stage')).toHaveCSS('opacity','1',{timeout:10000});
   await expect(rail.locator('.circular-carousel__tile:visible').first()).toBeVisible({timeout:10000});
   const cards=rail.locator('.circular-carousel__card');
   await expect(cards).not.toHaveCount(0);
   await expect(rail.locator('.circular-carousel__front-title')).toHaveCount(Math.min(3,await cards.count()));
   for(const selector of ['#how','.home-past-experiences']){
    const section=page.locator(selector);
    await section.scrollIntoViewIfNeeded();
    await expect(section.locator('h2').first()).toBeVisible();
    assert.ok(await section.evaluate(el=>el.getBoundingClientRect().height>0),'Deferred section renders when scrolled');
   }
   assert.deepEqual(errors,[]);
   console.log('PASS '+width+'px: below-fold carousel loads after scroll');
   console.log('PASS '+width+'px: carousel footer date fits and changes with keyboard navigation, no controls');
   await ctx.close();
  }
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
