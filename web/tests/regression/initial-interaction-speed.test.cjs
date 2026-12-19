const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname,'../../',p),'utf8');
const chrome = read('src/components/Chrome.tsx');
const hostPage = read('src/components/pages/HostPage.tsx');
const merch = read('src/components/pages/MerchPage.tsx');
const picker = chrome.slice(chrome.indexOf('function CityPicker'),chrome.indexOf('function MemberAvatar'));
assert.doesNotMatch(picker,/Promise\.all\(work\)|new Image\(\)|if \(!customLoaded\)/,'City selection must not await catalogue or images');
assert.match(picker,/setOpen\(true\)/);
assert.match(chrome,/function Logo[\s\S]*?<Link prefetch=\{false\}/);
assert.doesNotMatch(hostPage,/import \{ HostDesk, useMyHost \}/,'Guest Host page must not import management tools eagerly');
assert.match(hostPage,/lazy\(\(\) => import\("\.\.\/host\/HostDesk"\)/);
assert.match(merch,/className="mx-card" initial=\{false\}/,'Product cards should be visible before hydration');
console.log('City selector, global logo prefetch, host bundle isolation and merch first paint: PASS');

if (process.argv.includes('--browser')) (async () => {
  const http=require('node:http'), {chromium,webkit,devices,expect}=require('@playwright/test');
  const root=path.resolve(__dirname,'../../out');
  const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
  const server=http.createServer((req,res)=>{
    const u=new URL(req.url,'http://localhost'), f=path.resolve(root,'.'+decodeURIComponent(u.pathname)+(u.pathname.endsWith('/')?'index.html':''));
    if(!f.startsWith(root+path.sep))return res.writeHead(403).end();
    fs.readFile(f,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(e?'Missing':f.endsWith('.html')?d.toString().replaceAll('; upgrade-insecure-requests',''):d)});
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=process.env.HOST_WEBKIT?await webkit.launch():await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH,args:['--no-sandbox']});
  try {
    // The public application has no private-management JS in its initial static scripts.
    const html=fs.readFileSync(path.join(root,'host/index.html'),'utf8');
    const scripts=[...html.matchAll(/<script src="([^"]+\.js)"/g)].map(x=>path.join(root,x[1]));
    assert.ok(scripts.length);
    assert.ok(!scripts.some(f=>fs.readFileSync(f,'utf8').includes('host_my_events')),'Private host desk should be fetched only for active hosts');
    for(const width of [390,1366]){
      const ctx=await browser.newContext({...(width<800?(process.env.HOST_WEBKIT?devices['iPhone 13']:devices['Pixel 7']):{}),viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
      await ctx.routeWebSocket('**/*',s=>s.close());
      let release;const pause=new Promise(r=>release=r);
      const cities=[{slug:'bhilwara',name:'Bhilwara',is_live:true},{slug:'jaipur',name:'Jaipur',is_live:true}];
      await ctx.route('**/*',async r=>{
        const u=new URL(r.request().url());
        if(u.origin===base){if(u.pathname.endsWith('-selector.webp'))await pause;return r.continue();}
        if(u.pathname.endsWith('/custom_plans')||u.pathname.endsWith('/event_catalog_verification'))await pause;
        return r.fulfill({json:u.pathname.endsWith('/cities')?cities:[]});
      });
      const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto(base+'/about/',{waitUntil:'domcontentloaded'});
      const btn=page.locator('.city-btn');await expect(btn).toHaveAccessibleName('Bhilwara',{timeout:20000});
      const start=Date.now(); await btn.click();
      const dialog=page.getByRole('dialog',{name:'Choose your city'});
      await expect(dialog).toBeVisible({timeout:1200});
      await expect(dialog.locator('.mg-city-card')).toHaveCount(2,{timeout:1200});
      await dialog.getByRole('searchbox').fill('Jai'); await expect(dialog.locator('.mg-city-card')).toHaveCount(1);
      await dialog.getByRole('searchbox').fill(''); await expect(dialog.locator('.mg-city-card')).toHaveCount(2);
      const elapsed=Date.now()-start;release();
      await expect.poll(()=>dialog.locator('img').evaluateAll(imgs=>imgs.length===2&&imgs.every(i=>i.complete&&i.naturalWidth>0)),{timeout:5000}).toBe(true);
      if(process.env.SPEED_SHOT_DIR) await page.screenshot({path:process.env.SPEED_SHOT_DIR+'/city-picker-'+width+'.png'});
      await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
      await page.goto(base+'/host/',{waitUntil:'domcontentloaded'});
      await expect(page.locator('main')).toContainText(/host/i,{timeout:5000});
      assert.deepEqual(errors,[]);
      console.log('PASS '+width+'px: city options visible in '+elapsed+'ms with catalogue and covers held; images then load, public host route opens');
      await ctx.close();
    }
    const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
    const page=await nojs.newPage();await page.goto(base+'/merch/');
    await expect(page.locator('.mx-card').first()).toBeVisible();
    assert.equal(await page.locator('.mx-card').first().evaluate(el=>getComputedStyle(el).opacity),'1','Merch cards visible with JavaScript disabled');
    await nojs.close();console.log('PASS merch first paint without hydration');
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
