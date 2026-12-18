import {chromium,expect} from '@playwright/test';
const browser=await chromium.launch(process.env.HOST_CHROMIUM_PATH ? {executablePath:process.env.HOST_CHROMIUM_PATH} : {});
try {
 const page=await browser.newPage({serviceWorkers:'block'});
 await page.route('**/*',r=>r.request().url().startsWith('http://localhost:3100/')?r.continue():r.abort());
 await page.goto('http://localhost:3100/meetra/guides/');
 const footer=page.locator('footer.site-footer');
 await expect(footer).toBeVisible();
 for(const width of [320,390,600,601,820,1199,1200,1366,1920]){
   await page.setViewportSize({width,height:850});
   await footer.scrollIntoViewIfNeeded();
   const issues=await footer.evaluate(el=>{
     const bounds=el.getBoundingClientRect(), errors=[];
     const wave=el.querySelector('.foot-wave');
     const art=el.querySelector('img[src*="nimbu-mirchi"]');
     const swing=art.parentElement;
     const anim=wave.getAnimations()[0];
     anim.pause();
     const drift=swing.getAnimations()[0];
     drift.pause();
     const tap=swing.animate([{transform:'rotate(var(--tap-angle))'},{transform:'rotate(calc(var(--tap-angle) * -0.7))'}],{duration:1000,fill:'both',composite:'add'});
     tap.pause();
     for(const t of [0,1250,2500,3750,5000]){
       anim.currentTime=drift.currentTime=t;
       for(const side of [0,1000]){
         tap.currentTime=side;
         for(const item of [wave,art]){
           const r=item.getBoundingClientRect();
           if(!r.height || r.left<bounds.left-1 || r.right>bounds.right+1 || r.top<bounds.top-1 || r.bottom>bounds.bottom+1) errors.push([item.tagName,t,side]);
         }
       }
     }
     tap.cancel();
     const word=el.querySelector('.wordmark');
     if(word.scrollWidth>word.clientWidth+1)errors.push('wordmark');
     return errors;
   });
   console.log(width,issues);
   expect(issues).toEqual([]);
 }
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect(footer.locator('.foot-wave')).toHaveCSS('animation-name','none');
}finally{await browser.close()}
