// Read-only navigation audit; only synthetic staging accounts, no event/booking mutations.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
const origin='https://xzpujadspyhrtassekkd.supabase.co';
const base=process.env.STAGING_LINK_AUDIT_LOCAL==='1' ? 'http://localhost:3100/meetra-staging/' : 'https://shubhamdangii.github.io/meetra-staging/';
const password=process.env.STAGING_QA_PASSWORD;
if(process.env.STAGING_SUPABASE_URL!==origin || !password) throw Error('Isolated staging credentials required');
const browser=await chromium.launch();
const failures=[];
async function check(label, fn) {
  try { await fn(); console.log('PASS | '+label); }
  catch(e) { failures.push(label); console.log('FAIL | '+label+' | '+String(e.message).replaceAll(password,'[redacted]').slice(0,350)); }
}
async function context(width=1366) {
  const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
  await ctx.route('**/*',route=>{
    const u=new URL(route.request().url());
    return u.hostname.endsWith('.supabase.co') && u.origin!==origin ? route.abort() : route.continue();
  });
  return ctx;
}
async function go(page, target) {
  const url=new URL(target,base);
  assert.ok(url.href.startsWith(base),'Navigation left staging');
  const response=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:30000});
  assert.ok(response?.ok(),'HTTP '+response?.status());
}
async function login(page,role) {
  await page.locator('#em').fill(role+'@example.invalid');
  await page.locator('#pw').fill(password);
  await page.getByRole('button',{name:/^Log in/}).last().click();
  await expect(page).not.toHaveURL(/\/login\/?(?:[?#]|$)/,{timeout:30000});
  if(new URL(page.url()).searchParams.get('welcome')==='1') {
    const skip=page.getByRole('button',{name:/skip for now/i});
    await expect(skip).toBeVisible({timeout:25000});
    await skip.click();
    await expect(page).not.toHaveURL(/welcome=1/,{timeout:25000});
  }
}
async function menu(page,name) {
  await page.getByRole('button',{name:'Your account'}).first().click();
  await page.getByRole('menuitem',{name}).first().click();
}
try {
  const guest=await context(), p=await guest.newPage();
  await go(p,'past/');
  await p.locator('.diary-card').first().waitFor({timeout:30000});
  const cards=await p.locator('.diary-card').evaluateAll(xs=>xs.map(a=>({url:a.href,title:a.querySelector('b').textContent.trim()})));
  assert.ok(cards.length,'No past event fixtures');
  console.log('Archive cards: '+cards.length);
  for(const card of cards) await check('Past diary '+new URL(card.url).search,async()=>{
    await go(p,card.url);
    await expect(p.locator('main .diary h1')).toHaveText(card.title,{timeout:20000});
    await expect(p.getByRole('link',{name:/All photo diaries/})).toBeVisible();
  });
  await check('Missing diary shows a safe archive return link',async()=>{
    await go(p,'past/?diary=nonexistent-link-audit');
    await expect(p.getByRole('heading',{name:'Memory not available'})).toBeVisible({timeout:20000});
  });
  await guest.close();
  for(const width of [1366,390]){
    const ctx=await context(width),page=await ctx.newPage();
    await check('Find My Tribe guest login '+width,async()=>{
      await go(page,'profile/#my-tribe');
      await expect(page).toHaveURL(/\/login\/?$/,{timeout:20000});
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('mt-after-login')),'/profile/#my-tribe');
      await login(page,'qa-user');
      await expect(page).toHaveURL(/\/profile\/#my-tribe$/,{timeout:30000});
      await expect(page.locator('#my-tribe')).toBeInViewport({timeout:20000});
    });
    await check('Member menu opens plans '+width,async()=>{
      await menu(page,/Your plans/); await expect(page).toHaveURL(/\/saved\/$/);
      await expect(page.locator('main')).not.toContainText('404');
    });
    await ctx.close();
  }
  for(const role of ['qa-host','qa-host2','qa-host3','qa-admin1','qa-admin2','qa-user2','qa-user3','qa-user4']){
    const ctx=await context(),page=await ctx.newPage();
    await check(role+' login and profile link',async()=>{
      await go(page,'login/'); await login(page,role);
      await menu(page,/My (personal )?profile/);
      await expect(page.locator('#my-tribe')).toBeVisible({timeout:25000});
    });
    if(role.startsWith('qa-host')){
      await check(role+' dashboard',async()=>{await menu(page,/Host Dashboard/);await expect(page.getByRole('navigation',{name:'Host workspace'})).toBeVisible({timeout:25000});});
      await check(role+' public profile',async()=>{await menu(page,/My Host Profile/);await expect(page).toHaveURL(/\/host-profile\/\?id=\d+/);await expect(page.getByRole('link',{name:'Edit host profile'})).toBeVisible({timeout:20000});});
    }
    if(role.startsWith('qa-admin')){
      await check(role+' admin desk navigation',async()=>{await menu(page,/Admin desk/);await expect(page).toHaveURL(/\/admin\/$/);await expect(page.locator('main')).not.toContainText('404');});
      console.log('NOTE | MFA-protected admin actions are not part of link navigation audit');
    }
    await ctx.close();
  }
} finally {await browser.close();}
if(failures.length) throw Error(failures.length+' navigation checks failed');
