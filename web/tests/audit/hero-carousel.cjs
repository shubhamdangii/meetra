/* Browser regression for the homepage hanging cards and headline timing. Run after a static production build. */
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
        if (url.origin === base) {
          if (route.request().resourceType() === 'script') await new Promise(resolve=>setTimeout(resolve,2200));
          return route.continue();
        }
        const operation = url.pathname.split('/').pop();
        if (operation==='custom_plans') await new Promise(resolve=>setTimeout(resolve,3200));
        const data = operation==='cities' ? [{slug:'ahmedabad',name:'Ahmedabad/Gandhinagar',is_live:true}] : operation==='custom_plans' ? events : operation==='event_catalog_verification' ? events.map(e=>({plan_ref:e.plan_ref,ready:true,completed:false})) : [];
        return route.fulfill({json:data});
      });
      const page = await context.newPage();
      await page.addInitScript(() => {
        const note = timestamp => {
          const links = [...document.querySelectorAll('.swap-hero h1 a')];
          const visible = link => getComputedStyle(link).visibility === 'visible';
          const fixedWords = () => [...document.querySelectorAll('.swap-hero h1 .swap-fixed')].map(word => {
            const rect = word.getBoundingClientRect();
            return [word.textContent, rect.left, rect.top, getComputedStyle(word).transform];
          });
          if (links.some(link => link.textContent.includes('a table of new friends') && visible(link))) {
            window.firstHeadlineTime ??= timestamp;
            window.fixedBefore ??= fixedWords();
          }
          const face = document.querySelector('.swap-intro-word');
          if (face && getComputedStyle(face).transform.startsWith('matrix3d')) window.sawHeadlineFlip = true;
          const target = links.find(link => link.textContent.includes('board games and chai') && visible(link));
          if (target) {
            window.firstSwapTime = timestamp;
            window.fixedAfter = fixedWords();
          } else requestAnimationFrame(note);
        };
        requestAnimationFrame(note);
      });
      await page.goto(base+'/',{waitUntil:'domcontentloaded'});
      const hero = page.locator('.swap-hero');
      const headline = hero.getByRole('heading', {level:1});
      await expect(hero.getByRole('link',{name:'board games and chai.',exact:true})).toBeVisible({timeout:2500});
      await expect.poll(()=>page.evaluate(()=>window.firstSwapTime || 0)).toBeGreaterThan(0);
      const timing = await page.evaluate(()=>({headline:window.firstHeadlineTime, swap:window.firstSwapTime, flipped:window.sawHeadlineFlip, before:window.fixedBefore, after:window.fixedAfter}));
      expect(timing.headline).toBeGreaterThan(0);
      expect(timing.flipped).toBe(true);
      expect(timing.before.map(([word])=>word)).toEqual(['swap','for']);
      expect(timing.before).toEqual(timing.after);
      expect(await headline.evaluate(el=>getComputedStyle(el).transform)).toBe('none');
      expect(timing.swap-timing.headline).toBeGreaterThanOrEqual(850);
      expect(timing.swap-timing.headline).toBeLessThan(1250);
      console.log('PASS', width, 'first headline flip', Math.round(timing.swap-timing.headline),
        'ms after the first headline,', Math.round(timing.swap), 'ms after navigation with delayed scripts and catalogue');
      const art = hero.locator('.swap-art');
      await expect(art.locator('.pol')).toHaveCount(4);
      await expect(art.locator('img')).toHaveCount(4);
      const cardWidths = await art.locator('.pol').evaluateAll(cards => cards.map(card =>
        parseFloat(getComputedStyle(card).width) / card.parentElement.clientWidth
      ));
      expect(Math.min(...cardWidths)).toBeGreaterThan(width<800 ? 0.31 : 0.38);
      for(const photo of await art.locator('img').all()) {
        await expect(photo).toBeVisible();
        expect(await photo.evaluate(img => Math.abs(img.clientWidth-img.clientHeight))).toBeLessThanOrEqual(1);
        await expect.poll(()=>photo.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
      }
      const animations=await art.locator('.pol').evaluateAll(cards=>cards.map(card=>[getComputedStyle(card).animationName,getComputedStyle(card).animationDuration]));
      expect(new Set(animations.map(([name])=>name))).toEqual(new Set(['hero-hang']));
      expect(new Set(animations.map(([,duration])=>duration)).size).toBe(4);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if(width<800) expect(await page.locator('#ps-q').evaluate(el=>el.getBoundingClientRect().top+scrollY)).toBeLessThan(835);
      await expect(headline.getByRole('link',{name:'Board Games & Chai.',exact:true})).toHaveAttribute('href', /id=hero-fixture-/, {timeout:14000});
      const pause=hero.getByRole('button',{name:'Pause headline animation'});
      await pause.click();
      await expect(hero.getByRole('button',{name:'Resume headline animation'})).toBeVisible();
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.reload({waitUntil:'domcontentloaded'});
      await expect(hero.getByRole('button',{name:/headline animation/})).toBeHidden();
      expect(await art.locator('.pol').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
      expect(await headline.locator('.swap-intro-word, .swap-word-enter').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
      await context.close();
    }
    const noScripts = await browser.newContext({
      viewport:{width:390,height:844},isMobile:true,hasTouch:true,javaScriptEnabled:false,serviceWorkers:'block',
    });
    const staticPage = await noScripts.newPage();
    await staticPage.goto(base+'/',{waitUntil:'domcontentloaded'});
    const staticHero = staticPage.locator('.swap-hero');
    await expect(staticHero.getByRole('link',{name:'a table of new friends.',exact:true})).toBeVisible();
    await expect(staticHero.getByRole('link',{name:'board games and chai.',exact:true})).toBeVisible({timeout:2000});
    await noScripts.close();
    console.log('PASS first headline swap renders before app JavaScript loads');
    console.log('PASS all four hanging cards, distinct animations, reduced motion, mobile search and no horizontal page overflow');
  } finally {
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
