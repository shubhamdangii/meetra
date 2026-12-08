/* Browser regression for the homepage hero. Run after a static production build. */
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium, expect } = require('@playwright/test');

const root = path.resolve(__dirname, '../../out');
const mime = {'.html':'text/html','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};

async function main() {
  const server = http.createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try { res.writeHead(200, {'Content-Type': mime[path.extname(file)] || 'application/octet-stream'}).end(await fs.readFile(file)); }
    catch { res.destroy(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    const config = process.env.CHROMIUM_MODULE ? (await import(process.env.CHROMIUM_MODULE)).default : null;
    browser = await chromium.launch(config ? {executablePath:await config.executablePath(),args:config.args} : {});
    const start = new Date(Date.now() + 48 * 3600000);
    const events = [
      ['Board Games & Chai', 'games', 'Boards & Chai'], ['Cake Painting', 'art', 'Cake Painting'],
      ['Book Swap', 'books', 'Book Swap'], ['Pottery & Chai', 'workshops', 'Pottery & Chai'],
    ].map(([title,category,event_type], index) => ({
      title, category, event_type, id:index+1, plan_ref:'hero-fixture-'+index, city_slug:'ahmedabad', area:'Test area',
      starts_on:start.toISOString().slice(0,10), starts_at:start.toISOString(), ends_at:new Date(+start + 3600000).toISOString(),
      time_label:'5 PM', end_label:'6 PM', price:0, price_type:'free', status:'approved', is_active:true, seats:12,
    }));

    for (const width of [320,390,430,1366]) {
      const context = await browser.newContext({viewport:{width,height:900},isMobile:width<800,hasTouch:width<800,serviceWorkers:'block'});
      await context.routeWebSocket('**/*', socket => socket.close());
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === base) return route.continue();
        const operation = url.pathname.split('/').pop();
        const data = operation==='cities' ? [{slug:'ahmedabad',name:'Ahmedabad/Gandhinagar',is_live:true}] : operation==='custom_plans' ? events : [];
        return route.fulfill({json:data});
      });
      const page = await context.newPage();
      await page.goto(base+'/');
      const hero = page.locator('.swap-hero');
      const headline = hero.getByRole('heading', {level:1});
      await expect(headline).toContainText('Board Games & Chai');
      const startAt = Date.now();
      await expect(headline).toContainText('Cake Painting',{timeout:3000});
      console.log('PASS', width, 'first headline swap', Date.now()-startAt, 'ms after initial event');
      const pause = hero.getByRole('button',{name:'Pause headline animation'});
      await pause.click();
      await expect(hero.getByRole('button',{name:'Resume headline animation'})).toBeVisible();
      const carousel = hero.getByRole('region',{name:'Featured meetup photos'});
      await expect(carousel.locator('.hero-photo')).toHaveCount(4);
      for (let n=2;n<=4;n++) {
        await carousel.getByRole('button',{name:'Next photo',exact:true}).click();
        await expect(carousel.getByRole('button',{name:new RegExp('Show photo '+n+':')})).toHaveAttribute('aria-current','true');
        await expect.poll(async()=>carousel.locator('.hero-photo img').nth(n-1).evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
      }
      await expect(carousel.getByRole('button',{name:'Next photo',exact:true})).toBeDisabled();
      await carousel.getByRole('button',{name:/Show photo 1/}).click();
      await expect(carousel.getByRole('button',{name:/Show photo 1/})).toHaveAttribute('aria-current','true');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width===390) {
        const box=await carousel.locator('.hero-photo-track').boundingBox();
        const cdp=await context.newCDPSession(page);
        const y=Math.round(box.y+box.height/2), x=Math.round(box.x+box.width*.8);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
        for(let n=1;n<=8;n++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-n*24,y}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await expect(carousel.getByRole('button',{name:/Show photo 2/})).toHaveAttribute('aria-current','true');
      }
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.reload();
      await expect(headline).toContainText("Board Games & Chai");
      await expect(hero.getByRole('button',{name:/headline animation/})).toHaveCount(0);
      await context.close();
    }
    console.log('PASS carousel controls, image loading, mobile swipe, reduced motion and no horizontal page overflow');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
