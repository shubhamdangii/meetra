import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
const url='https://shubhamdangii.github.io/meetra-staging/';
const verify=process.argv.includes('--verify');
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
try {
for(const width of [390,1366]){
 const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block',hasTouch:width===390});
 await page.addInitScript(()=>{
  localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));
  window.metrics={cls:0,lcp:0,blocking:0};
  for(const type of ['layout-shift','largest-contentful-paint','longtask'])
   new PerformanceObserver(list=>{for(const e of list.getEntries()){
     if(type==='layout-shift'&&!e.hadRecentInput)window.metrics.cls+=e.value;
     if(type==='largest-contentful-paint')window.metrics.lcp=Math.round(e.startTime);
     if(type==='longtask')window.metrics.blocking+=Math.max(0,e.duration-50);
   }}).observe({type,buffered:true});
 });
 await page.goto(url+'?carousel-test='+Date.now(),{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(6000);
 console.log('METRICS',width,JSON.stringify(await page.evaluate(()=>({...window.metrics,bytes:performance.getEntriesByType('resource').reduce((v,e)=>v+e.transferSize,0),photos:document.querySelectorAll('.cityshot img').length}))));
 if(verify){
  const hero=page.locator('.cityshot');
  await hero.waitFor({timeout:12000});
  await hero.locator('img').evaluate(img=>img.decode());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const first=await hero.locator('img').getAttribute('src');
  if(width===390){
   const rect=await hero.locator('img').boundingBox();
   await page.mouse.move(rect.x+rect.width*.75,rect.y+70);
   await page.mouse.down();await page.mouse.move(rect.x+30,rect.y+70,{steps:10});await page.mouse.up();
  }else await hero.getByLabel('Next photo').click();
  assert.notEqual(await hero.locator('img').getAttribute('src'),first);
  await hero.getByLabel('Open full photo').click();
  await page.locator('.lb-close').waitFor({timeout:5000});
  console.log('PASS carousel',width);
 }
 await page.close();
}
}finally{await browser.close()}
if(verify){
 for(const key of ["delhi/15","ahmedabad/3","gouransh-live-bhilwara/1"]){
  const res=await fetch(url+"images/recaps/"+key+".webp");
  assert.ok(res.ok && res.headers.get('content-type')?.startsWith("image/"),key);
  console.log("PASS published cover",key);
 }
}
