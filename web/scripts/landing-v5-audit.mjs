// Read-only landing V5 layout smoke against the locally served staging export.
import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
const origin='http://localhost:3100', base=origin+'/meetra-staging/';
const browser=await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
await mkdir('test-results/landing-v5',{recursive:true});
try {
 for(const width of [320,390,768,1024,1440]){
  const context=await browser.newContext({viewport:{width,height:width<600?844:950},reducedMotion:'reduce',serviceWorkers:'block'});
  await context.route('**/*', route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='minglos.in'||url.hostname==='www.minglos.in'||(url.hostname.endsWith('.supabase.co')&&url.origin!=='https://xzpujadspyhrtassekkd.supabase.co'))return route.abort();
   return route.continue();
  });
  const page=await context.newPage();
  try {
   await page.goto(base,{waitUntil:'domcontentloaded'});
   await expect(page.locator('.swap-hero')).toBeVisible();
   await expect(page.locator('.hero-explore')).toBeVisible();
   await expect(page.locator('.hero-swipe')).toBeVisible();
   await expect(page.locator('#deck')).toBeVisible();
   await page.evaluate(()=>document.fonts.ready);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(overflow>1) throw new Error('Horizontal overflow '+overflow+'px at '+width);
   const typography=await page.locator('.swap-h1').evaluate(e=>getComputedStyle(e).fontFamily);
   if(!typography.includes('Georgia'))throw new Error('Premium stylesheet is not active');
   await page.screenshot({path:'test-results/landing-v5/'+width+'.png',animations:'disabled'});
   await page.locator('#deck').scrollIntoViewIfNeeded();
   await page.screenshot({path:'test-results/landing-v5/'+width+'-deck.png',animations:'disabled'});
   console.log('PASS landing V5 at '+width+'px');
  }finally{await context.close();}
 }
}finally{await browser.close();}
