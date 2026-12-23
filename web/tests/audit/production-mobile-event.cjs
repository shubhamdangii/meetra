const { chromium, webkit, devices, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const out = path.resolve('mobile-event-qa');
fs.mkdirSync(out,{recursive:true});
const url = 'https://minglos.in/e/bhilwara/bollytech-pre-new-year-party/';
const verify = expect.configure({timeout:30000});
const cases = [
  {name:'small-android-320',engine:chromium,options:{viewport:{width:320,height:740},deviceScaleFactor:2,isMobile:true,hasTouch:true}},
  {name:'iphone-390',engine:webkit,options:{...devices['iPhone 13'],defaultBrowserType:undefined}},
  {name:'large-android-430',engine:chromium,options:{viewport:{width:430,height:932},deviceScaleFactor:2,isMobile:true,hasTouch:true}},
];
async function swipe(page,client,region,deltaX,deltaY){
  await region.scrollIntoViewIfNeeded();
  const b=await region.boundingBox();
  const vp=page.viewportSize();
  const x=Math.max(25,Math.min(vp.width-25,b.x+b.width/2-deltaX/2));
  const y=Math.max(35,Math.min(vp.height-35,b.y+b.height/2-deltaY/2));
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=8;i++) {
    await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+deltaX*i/8,y:y+deltaY*i/8}]});
    await new Promise(r=>setTimeout(r,22));
  }
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}
(async()=>{
 let failures=0;
 for(const c of cases){
  const browser=await c.engine.launch({headless:true});
  const context=await browser.newContext(c.options);
  const page=await context.newPage();
  try {
   await page.addInitScript(()=>localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara')));
   await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
   await verify(page.getByRole('heading',{name:/^bollytech$/i})).toBeVisible();
   const poster=page.locator('.ev-hero').first();
   const picture=poster.locator('img').first();
   await verify(picture).toBeVisible();
   await verify.poll(()=>picture.evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
   await verify.poll(()=>poster.evaluate(el=>{const r=el.getBoundingClientRect();return Math.abs(r.width-r.height)<4})).toBe(true);
   const fit=async()=>verify.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   await fit();
   await page.screenshot({path:path.join(out,c.name+'-poster.png'),fullPage:false});
   console.log(c.name+': square poster loaded, no horizontal overflow');
   const book=page.locator('#book');
   await verify(book).toBeVisible();
   const submit=book.locator('button[type=submit]');
   await verify(submit).toBeVisible();
   const sticky=page.locator('.mobile-book a');
   // First place the booking card on-screen and confirm intentional hiding.
   await book.scrollIntoViewIfNeeded();
   await verify.poll(()=>page.locator('.mobile-book').getAttribute('aria-hidden')).toBe('true');
   // Then scroll far beyond the booking card, avoiding the observer/animation race.
   await page.locator('#host').scrollIntoViewIfNeeded();
   await verify.poll(()=>book.evaluate(el=>el.getBoundingClientRect().bottom < 0)).toBe(true);
   await verify.poll(()=>page.locator('.mobile-book').getAttribute('aria-hidden')).toBe('false');
   await verify.poll(()=>sticky.evaluate(el=>{
     const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
     return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(x,y));
   })).toBe(true);
   // An in-page anchor only; never submit the booking form.
   await verify(sticky).toHaveAttribute('href','#book');
   await sticky.tap();
   await verify.poll(()=>page.evaluate(()=>location.hash)).toBe('#book');
   await verify.poll(()=>book.evaluate(el=>{const r=el.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight})).toBe(true);
   await verify(submit).toBeVisible();
   for(const [name,price] of [['Solo pass','999'],['Table for 2','4,999'],['Table for 4','9,999']]){
     const radio=book.getByRole('radio',{name:new RegExp(name)});
     await radio.check();
     await verify(radio).toBeChecked();
     await verify(book.locator('label').filter({hasText:name})).toContainText(price);
   }
   await book.getByRole('radio',{name:/Solo pass/}).check();
   await fit();
   await page.screenshot({path:path.join(out,c.name+'-booking.png'),fullPage:false});
   console.log(c.name+': booking anchor, three pass selections, prices and visible submit button passed (no submission)');
   const gallery=page.locator('#preview-photos');
   await gallery.scrollIntoViewIfNeeded();
   await verify(gallery.getByRole('img',{name:'On the dance floor'})).toBeVisible();
   await verify(gallery.getByRole('button',{name:'Previous',exact:true})).toBeDisabled();
   await gallery.getByRole('button',{name:'Show bring your people'}).tap();
   await verify(gallery.getByRole('img',{name:'Bring your people'})).toBeVisible();
   await gallery.getByRole('button',{name:'Previous',exact:true}).tap();
   await verify(gallery.getByRole('img',{name:'On the dance floor'})).toBeVisible();
   if(c.engine===chromium){
     const client=await context.newCDPSession(page);
     const figure=gallery.locator('figure');
     await swipe(page,client,figure,-120,0);
     await verify(gallery.getByRole('img',{name:'Bring your people'})).toBeVisible();
     await swipe(page,client,figure,120,0);
     await verify(gallery.getByRole('img',{name:'On the dance floor'})).toBeVisible();
     await figure.scrollIntoViewIfNeeded();
     const start=await page.evaluate(()=>scrollY);
     await swipe(page,client,figure,0,-110);
     await verify.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(start);
     console.log(c.name+': real touch-event left/right swipe and vertical page scroll passed');
     await client.detach();
   } else {
     await gallery.getByRole('button',{name:'Next',exact:true}).tap();
     await verify(gallery.getByRole('img',{name:'Bring your people'})).toBeVisible();
     const figure=gallery.locator('figure');
     // WebKit cannot expose a native CDP touch session. Dispatch synthetic touch
     // events to test the production React touch handlers (not physical hardware).
     const syntheticSwipe=async dx=>figure.evaluate((el,dx)=>{
       const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
       const send=(type,touches,changedTouches)=>{
         const e=new Event(type,{bubbles:true,cancelable:true});
         Object.defineProperties(e,{touches:{value:touches},changedTouches:{value:changedTouches}});
         el.dispatchEvent(e);
       };
       send('touchstart',[{clientX:x,clientY:y}],[]);
       send('touchend',[],[{clientX:x+dx,clientY:y}]);
     },dx);
     await syntheticSwipe(-120);
     await verify(gallery.getByRole('img',{name:'A rooftop toast'})).toBeVisible();
     await syntheticSwipe(120);
     await verify(gallery.getByRole('img',{name:'Bring your people'})).toBeVisible();
     console.log(c.name+': WebKit gallery tap / arrows and synthetic left/right touch handlers passed (not physical iPhone)');
   }
   await verify.poll(()=>gallery.locator('figure img').evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
   await fit();
   await page.screenshot({path:path.join(out,c.name+'-gallery.png'),fullPage:false});
   const host=page.locator('#host');
   await host.scrollIntoViewIfNeeded();
   await verify(host).toContainText('Shivang');
   await verify.poll(()=>host.locator('img').first().evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
   await verify(host.getByRole('link',{name:/Open Shivang/})).toBeVisible();
   await fit();
   await page.screenshot({path:path.join(out,c.name+'-host.png'),fullPage:false});
   console.log(c.name+': host portrait and profile link passed');
   console.log('PASS '+c.name);
  } catch(e) {
   failures++;console.error('FAIL '+c.name+' '+e.stack);
   await page.screenshot({path:path.join(out,c.name+'-failure.png'),fullPage:true}).catch(()=>{});
  } finally {await context.close();await browser.close();}
 }
 process.exitCode=failures?1:0;
})();
