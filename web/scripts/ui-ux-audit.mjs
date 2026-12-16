// Read-only smoke test of an exact locally served staging export. Never submit a booking/account form.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
const base = process.env.UI_AUDIT_BASE || 'http://localhost:3100/meetra-staging/';
const u = new URL(base);
if (!['localhost','127.0.0.1'].includes(u.hostname)) throw Error('UI audit must run against a local export');
const browser = await chromium.launch();
const failures = [];
async function check(label, fn) {
  try { await fn(); console.log('PASS | '+label); }
  catch(e) { failures.push(label); console.log('FAIL | '+label+' | '+String(e.message).slice(0,480)); }
}
async function open(ctx, path) {
  const page = await ctx.newPage(); const target = new URL(path, base);
  assert.ok(target.href.startsWith(base));
  const response=await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:30000});
  assert.ok(response?.ok(), 'Page unavailable: '+path);
  return page;
}
async function context(width) {
  const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block',reducedMotion:'reduce'});
  await ctx.route('**/*',r=>{
    const url=new URL(r.request().url());
    return ['minglos.in','www.minglos.in'].includes(url.hostname) || (url.hostname.endsWith('.supabase.co') && url.origin!=='https://xzpujadspyhrtassekkd.supabase.co') ? r.abort() : r.continue();
  });
  return ctx;
}
try {
 for (const width of [320,390,768,1024,1366,1920]) await check('footer text and shared nav fit at '+width+'px',async()=>{
   const ctx=await context(width);
   try {
    const p=await open(ctx,'saved/');
    const footer=p.locator('footer.site-footer'); await expect(footer).toBeVisible();
    await p.evaluate(()=>document.fonts.ready);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),'Page overflows horizontally');
    if(width>=601){
      const grid=footer.locator('.foot-grid'); await expect(grid).toBeVisible();
      await grid.scrollIntoViewIfNeeded();
      const bad=await grid.locator(':scope > div').evaluateAll(cols=>cols.flatMap(col=>{
        const box=col.getBoundingClientRect();
        return [...col.querySelectorAll('a:not(.logo),p')].flatMap(el=>{
          if(!el.getBoundingClientRect().width)return [];
          const r=document.createRange();r.selectNodeContents(el);
          return [...r.getClientRects()].some(t=>t.right>box.right+2||t.left<box.left-2)?[el.textContent?.trim()]:[];
        });
      }));
      assert.deepEqual(bad,[],'Footer text exceeds column width');
    } else {
      await expect(footer.locator('.foot-mobile')).toBeVisible();
      await expect(p.getByRole('navigation',{name:'Main (mobile)'})).toBeVisible();
    }
    await expect(p.getByText('Log in to view your bookings and passes',{exact:true})).toBeVisible({timeout:20000});
    await p.getByRole('button',{name:/History/}).click();
    await expect(p.getByText('Log in to view your booking history',{exact:true})).toBeVisible();
   } finally {await ctx.close()}
 });
 await check('login form and single note are immediately available at mobile and desktop widths',async()=>{
   for(const width of [390,1366]){
    const ctx=await context(width);
    try{
     const p=await open(ctx,'login/');
     await expect(p.getByRole('button',{name:'Log in →',exact:true})).toBeVisible({timeout:15000});
     await expect(p.locator('.auth-card')).toHaveCSS('opacity','1');
     await expect(p.locator('.login-typing-note:visible')).toHaveCount(1);
     await expect(p.locator('.login-typing-note:visible')).toContainText('Log in kar lo');
     await p.getByRole('tab',{name:'Sign up'}).click();
     await expect(p.getByRole('button',{name:/Create account/})).toBeVisible();
    }finally{await ctx.close()}
   }
 });
 await check('merch catalog front, back and detail assets resolve under staging base path',async()=>{
   const ctx=await context(1366);
   try{
    const p=await open(ctx,'merch/');
    const covers=p.locator('.mx-grid img.mx-product-cover');
    await expect(covers.first()).toBeVisible();
    const count=await covers.count();assert.ok(count>=10,'Missing merch cards');
    for(let i=0;i<count;i++){
      const img=covers.nth(i);await img.scrollIntoViewIfNeeded();
      await expect.poll(()=>img.evaluate(el=>el.complete&&el.naturalWidth>0),{timeout:15000}).toBe(true);
      assert.ok((await img.getAttribute('src')).startsWith(u.pathname+'images/merch/'),'Invalid merch base path');
    }
    await p.locator('.mx-flip').first().click();
    await expect(covers.first()).toHaveAttribute('src', /-back\.webp$/);
    await expect.poll(()=>covers.first().evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
    // A standalone product page uses the same asset helper as the catalog.
    const detail=await open(ctx,'merch/come-alone-baby-tee/');
    const images=detail.locator('img.mx-product-cover,img.mx-product-detail');
    await expect(images.first()).toBeVisible();
    for(const image of await images.all()){
      await image.scrollIntoViewIfNeeded();
      await expect.poll(()=>image.evaluate(el=>el.complete&&el.naturalWidth>0),{timeout:15000}).toBe(true);
      assert.ok((await image.getAttribute('src')).startsWith(u.pathname+'images/merch/'));
    }
   } finally {await ctx.close()}
 });
 await check('host directory search and city filter visible', async()=>{
   const ctx=await context(390);
   try{
    const p=await open(ctx,'hosts/');
    await expect(p.getByRole('heading',{name:'Meet your Minglos hosts'})).toBeVisible();
    await expect(p.getByRole('searchbox',{name:'Find a host'})).toBeVisible();
    await expect(p.getByRole('combobox',{name:'City',exact:true})).toBeVisible();
    await p.getByRole('searchbox',{name:'Find a host'}).fill('ui-audit-no-such-host-9812');
    await expect(p.getByText(/No hosts match this search/)).toBeVisible({timeout:20000});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }finally{await ctx.close()}
 });
 await check('free event cards use clear label without zero rupees',async()=>{
   const ctx=await context(1366);
   try{
    const p=await open(ctx,'events/?price=free');
    await expect(p.getByRole('heading',{name:/Explore meetups/})).toBeVisible();
    const cards=p.locator('.card-free-booking');
    // Some staging cities may have no free dates: in this case unit coverage is authoritative.
    await expect(p.locator('[role=status]').filter({hasText:/event dates?|available dates/}).first()).toBeVisible({timeout:30000});
    if (!(await cards.count())) console.log('No free dates in the staging city; price formatting covered by unit tests.');
    for (const card of await cards.all()) {
      await expect(card).toContainText('Free booking');
      await expect(card).not.toContainText('₹0');
    }
   }finally{await ctx.close()}
 });
} finally {await browser.close()}
if(failures.length)throw Error('UI/UX regression failures: '+failures.join('; '));
console.log('All targeted UI/UX smoke checks passed.');
