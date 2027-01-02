const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const layout=fs.readFileSync('src/app/layout.tsx','utf8');
const chrome=fs.readFileSync('src/components/Chrome.tsx','utf8');
const home=fs.readFileSync('src/components/Home.tsx','utf8');
const ui=fs.readFileSync('src/components/ui.tsx','utf8');
const app=fs.readFileSync('src/components/AppProvider.tsx','utf8');
assert.doesNotMatch(layout, /<PagePresentation[\s>]|import\s*\{\s*PagePresentation\s*\}/, 'no app-wide blocking loading screen');
assert.match(layout, /<main id="main"/);
assert.match(chrome, /<Link prefetch=\{false\} scroll=\{false\} key=\{l.key\}/);
assert.match(ui, /<Link prefetch=\{false\} className="card-link"/);
assert.match(home, /<Link prefetch=\{false\} href=\{publicPaths\[e.id\]/);
assert.match(app, /CONFIG\.samplePlans \|\| templateManagerPage/);
console.log('Progressive shell, no speculative event-card prefetch, public sample-template request avoided: PASS');

if(process.argv.includes('--browser'))(async()=>{
 const {chromium}=require('playwright');
 const root=path.resolve('out'),base=process.env.SPEED_BASE_PATH??'/meetra';
 const server=http.createServer((req,res)=>{
   let pathname=new URL(req.url,'http://localhost').pathname;
   if(base&&pathname.startsWith(base+'/'))pathname=pathname.slice(base.length);
   if(pathname.endsWith('/'))pathname+='index.html';
   const file=path.resolve(root,'.'+decodeURIComponent(pathname));
   if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
   fs.readFile(file,(err,data)=>{res.writeHead(err?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain'})[path.extname(file)]||'application/octet-stream'});res.end(err?'Not found':data);});
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  for(const viewport of [{width:393,height:667},{width:1366,height:768}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
   let releases=[],requests=[],hold=true;
   await ctx.routeWebSocket('**/*',s=>s.close());
   await ctx.route('**/*',async route=>{
    const url=route.request().url();
    if(url.startsWith(origin))return route.continue();
    const resource=new URL(url).pathname.split('/').pop();
    requests.push(resource);
    if(hold&&['cities','custom_plans','event_catalog_verification'].includes(resource))await new Promise(resolve=>releases.push(resolve));
    try{await route.fulfill({json:resource==='cities'?[{slug:'bhilwara',name:'Bhilwara',is_live:true}]:[]});}catch{}
   });
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   for(const route of ['/events/','/swipe/','/login/','/host/','/saved/','/admin/']){
    requests=[];releases=[];hold=true;
    await page.goto(origin+base+route,{waitUntil:'domcontentloaded'});
    const deadline=Date.now()+8000;
    while(!requests.includes('cities')&&Date.now()<deadline)await new Promise(r=>setTimeout(r,50));
    assert(requests.includes('cities')&&releases.length>0,'catalogue API has started and is deliberately pending');
    await page.waitForTimeout(200);
    await page.locator('.site-header').waitFor({state:'visible',timeout:5000});
    const visible=await page.evaluate(()=>({header:getComputedStyle(document.querySelector('.site-header')).visibility,main:getComputedStyle(document.querySelector('main')).visibility,hidden:!!document.querySelector('[data-presenting=true], [aria-label="Loading Minglos"]'),inert:document.querySelector('main')?.closest('[inert]')!==null}));
    assert.deepEqual(visible,{header:'visible',main:'visible',hidden:false,inert:false},route);
    await page.screenshot({path:'/tmp/minglos-speed-'+viewport.width+'-'+route.replaceAll('/','')+'.png'});
    if(route==='/login/'){
     const card=page.locator('.login-layout .auth-card');
     await card.waitFor({state:'visible',timeout:5000});
     await card.getByRole('heading',{level:1,name:/Log in or sign up|Continue with email/i}).waitFor({state:'visible',timeout:5000});
     const layout=await page.locator('.login-layout').evaluate(root=>{
      const card=root.querySelector('.auth-card'),mark=root.querySelector('.login-brand-mark');
      const rect=card.getBoundingClientRect();
      return {fits:rect.left>=-1&&rect.right<=innerWidth+1&&card.scrollWidth<=card.clientWidth+1,brand:!!mark?.getClientRects().length};
     });
     assert.deepEqual(layout,{fits:true,brand:true},'responsive compact login layout');
     const form=card.locator('.email-box');
     const chooseEmail=card.getByRole('button',{name:'Log in with email instead'});
     if(await chooseEmail.isVisible())await chooseEmail.click();
     await form.waitFor({state:'visible',timeout:10000});
     {
      await form.getByRole('button',{name:'Show password',exact:true}).click();
      assert.equal(await form.locator('#pw').getAttribute('type'),'text');
      await form.getByRole('button',{name:'Hide password',exact:true}).click();
      assert.equal(await form.locator('#pw').getAttribute('type'),'password');
      await form.getByRole('tab',{name:'Sign up',exact:true}).click();
      assert(await form.getByRole('checkbox',{name:/18 or older/}).isVisible(),'signup age confirmation remains');
      await form.getByRole('tab',{name:'Log in',exact:true}).click();
      await form.getByRole('button',{name:'Forgot password?',exact:true}).click();
      assert.equal(await form.locator('#pw').count(),0,'recovery uses email only');
      assert(await form.getByRole('button',{name:/Send reset link/}).isVisible());
      await form.getByRole('button',{name:/Back to log in/}).click();
      assert(await form.locator('#pw').isVisible(),'password form returns');
     }
     console.log('Login responsive layout and available form controls:',viewport.width);
    }
    if(route==='/host/'||route==='/admin/')assert(requests.includes('hidden_templates'),'template manager still fetches hidden keys');
    else assert.equal(requests.includes('hidden_templates'),false,'unnecessary public template request');
    if(route==='/events/'&&viewport.width>=900){
      await page.getByRole('link',{name:'Discover',exact:true}).first().click();
      await page.waitForURL('**/swipe/');
      assert(await page.locator('.site-header').isVisible(),'client navigation stays visible while catalogue is pending');
      assert.equal(await page.locator('[data-presenting=true], [aria-label="Loading Minglos"]').count(),0);
    }
    hold=false;
    for(const release of releases.splice(0))release();
    await page.waitForTimeout(250);
    console.log('Visible without catalogue response:',viewport.width,route);
   }
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
 }finally{await browser?.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

