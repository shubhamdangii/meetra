// Read-only navigation audit; only synthetic staging accounts, no event/booking mutations.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const origin='https://xzpujadspyhrtassekkd.supabase.co';
const base=process.env.STAGING_LINK_AUDIT_LOCAL==='1' ? 'http://localhost:3100/meetra-staging/' : 'https://shubhamdangii.github.io/meetra-staging/';
const password=process.env.STAGING_QA_PASSWORD;
if(process.env.STAGING_SUPABASE_URL!==origin || !password) throw Error('Isolated staging credentials required');
const browser=await chromium.launch();
const failures=[];
const capacityOnly=process.env.STAGING_LINK_AUDIT_FOCUS==='capacity';
const contactOnly=process.env.STAGING_LINK_AUDIT_FOCUS==='contact';
let capacityEventId;
async function check(label, fn) {
  try { await fn(); console.log('PASS | '+label); }
  catch(e) { failures.push(label); console.log('FAIL | '+label+' | '+String(e.message).replaceAll(password,'[redacted]').slice(0,350)); }
}
// One route owner per context, even during profile navigation.
const profileOverrides = new WeakMap();
async function context(width=1366) {
  const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
  await ctx.route('**/*',route=>{
    const u=new URL(route.request().url());
    if ((u.hostname.endsWith('.supabase.co') && u.origin!==origin) || ['minglos.in','www.minglos.in'].includes(u.hostname)) return route.abort();
    const override = profileOverrides.get(ctx);
    if (override && override.privateProfile(u)) return override.blankPhone(route);
    return route.continue();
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
  // Enumerate the actual static export, including all current canonical event,
  // city, host, game, merch and memory URLs, rather than a stale hard-coded list.
  if(!capacityOnly && !contactOnly) {
  const publicRoutes=new Set(['','guides/','events/','swipe/','games/','game/?id=secret-santa','play/','santa/','host/','hosts/','merch/','partners/','past/','about/','safety/','login/','event/']);
  if(process.env.STAGING_LINK_AUDIT_LOCAL==='1'){
    const root=fileURLToPath(new URL('../out/',import.meta.url));
    async function publicDirectories(section) {
      const entries=await readdir(root+section,{withFileTypes:true}).catch(()=>[]);
      if(entries.some(entry=>entry.isFile()&&entry.name==='index.html')) publicRoutes.add(section+'/');
      for(const child of entries) if(child.isDirectory() && /^[a-z0-9-]+$/.test(child.name)) await publicDirectories(section+'/'+child.name);
    }
    for(const section of ['e','games','guides','hosts','meetups','merch','past']) await publicDirectories(section);
  }
  console.log('Public route count: '+publicRoutes.size);
  for(const width of [1366,390]){
    const c=await context(width), page=await c.newPage();let errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await check('Explore city switch preserves route and filters '+width,async()=>{
      errors=[];
      await go(page,'events/?when=weekend');
      const expected=new URL('events/?when=weekend',base).href;
      const picker=page.locator('header .city-btn');
      await expect(picker).not.toHaveAttribute('aria-label','Choose city',{timeout:30000});
      await picker.click();
      const dialog=page.getByRole('dialog',{name:'Choose your city'});
      const alternative=dialog.locator('button[data-city]:not([aria-current="true"])').first();
      await expect(alternative).toBeVisible({timeout:20000});
      const city=await alternative.getAttribute('data-city');
      await alternative.click();
      await expect(page).toHaveURL(expected);
      await expect(page.getByRole('heading',{name:/Explore meetups/i})).toBeVisible();
      await picker.click();
      await expect(dialog.locator('button[data-city="'+city+'"]')).toHaveAttribute('aria-current','true');
      await dialog.getByRole('button',{name:'Close city selector'}).click();
      assert.deepEqual(errors,[]);
    });
    if(width===1366) await check('Wide desktop footer preserves clear link lane',async()=>{
      await go(page,'saved/');
      for(const screen of [1366,1200]){
        await page.setViewportSize({width:screen,height:850});
        const noOverlap=await page.evaluate(()=>{
          const charm=document.querySelector('footer [aria-label="Swing the nimbu-mirchi"]');
          const decoration=charm?.parentElement?.getBoundingClientRect();
          const links=[...document.querySelectorAll('footer .foot-grid a')];
          return !!decoration && links.every(link=>{
            const r=link.getBoundingClientRect(); return !r.width || r.right<=decoration.left || r.left>=decoration.right || r.bottom<=decoration.top || r.top>=decoration.bottom;
          });
        });
        assert.ok(noOverlap,'Footer decoration overlaps links at '+screen+'px');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
      }
      await page.setViewportSize({width,height:850});
    });
    for(const target of publicRoutes) await check('Public '+width+'px /'+target,async()=>{
      errors=[];await go(page,target);
      await expect(page.getByText('STAGING · Test environment',{exact:false}).first()).toBeVisible({timeout:10000});
      await expect(page.locator('main').first()).toBeVisible({timeout:10000});
      await page.waitForTimeout(400);
      assert.ok(page.url().startsWith(base),'Navigation left staging');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
      assert.deepEqual(errors,[],'Uncaught JavaScript error');
    });
    await check('Private album guest cannot access Drive '+width,async()=>{
      errors=[];await go(page,'event-photos/?id=x999999999');
      await expect(page.getByRole('heading',{name:'Event photos',exact:true})).toBeVisible();
      await expect(page.getByText('Log in with the Minglos account that booked this event to access private photos.')).toBeVisible({timeout:20000});
      await expect(page.getByRole('button',{name:'Open Google Drive'})).not.toBeVisible();
      assert.match(await page.locator('meta[name="robots"]').getAttribute('content')||'',/noindex.*nofollow/i);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
      assert.deepEqual(errors,[]);
    });
    await c.close();
  }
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
    await check('Existing valid WhatsApp contact has no redundant reminder '+width,async()=>{
      await go(page,'profile/');
      // Booking-contact guard QA fixtures now contain valid contact details.
      // Assert that precondition, rather than wrongly requiring a missing-number CTA.
      await expect(page.locator('#phone')).toHaveValue(/^[6-9][0-9]{9}$/,{timeout:20000});
      await expect(page.getByRole('link',{name:'Add number',exact:true})).not.toBeVisible();
    });
    await check('Member menu opens plans '+width,async()=>{
      await menu(page,/Your plans/); await expect(page).toHaveURL(/\/saved\/$/);
      await expect(page.locator('main')).not.toContainText('404');
    });
    await ctx.close();
  }
  }
  for(const role of contactOnly?['qa-host']:capacityOnly?['qa-host','qa-admin1']:['qa-host','qa-host2','qa-host3','qa-admin1','qa-admin2','qa-user2','qa-user3','qa-user4']){
    const ctx=await context(),page=await ctx.newPage();
    await check(role+' login and profile link',async()=>{
      await go(page,'login/'); await login(page,role);
      await menu(page,/My (personal )?profile/);
      await expect(page.locator('#my-tribe')).toBeVisible({timeout:25000});
    });
    if(role==='qa-host' && !capacityOnly){
      await check('Actual QA host contact state matches reminder',async()=>{
        await go(page,'profile/');
        const phone=page.locator('#phone');
        await expect(phone).toBeVisible({timeout:20000});
        const valid=/^[6-9][0-9]{9}$/.test(await phone.inputValue());
        console.log('QA host has a valid saved contact: '+valid);
        const reminder=page.getByRole('link',{name:'Add number',exact:true});
        if(valid) await expect(reminder).not.toBeVisible();
        else await expect(reminder).toBeVisible({timeout:20000});
      });
      for(const width of [1366,390]){
        await check('Missing WhatsApp contact reminder stays in staging '+width,async()=>{
          await page.setViewportSize({width,height:850});
          // Use a response-scoped, read-only fixture for the missing-contact state.
          // QA host account data can change after other staging tests. Never edit user_private
          // or send a notification just to exercise this state.
          const privateProfile = url => url.origin === origin && url.pathname === '/rest/v1/user_private' &&
            (url.searchParams.get('select') || '').startsWith('full_name,date_of_birth,gender,phone,email,');
          const blankPhone = async route => {
            if (route.request().method() !== 'GET') return route.continue();
            const response = await route.fetch();
            if (!response.ok()) return route.fulfill({response});
            const profile = await response.json();
            if (!profile || Array.isArray(profile) || !Object.hasOwn(profile, 'phone')) {
              return route.fulfill({response});
            }
            return route.fulfill({response, json: {...profile, phone: null}});
          };
          profileOverrides.set(ctx, {privateProfile, blankPhone});
          try {
          await go(page,'profile/');
          const reminder=page.getByRole('link',{name:'Add number',exact:true});
          await expect(reminder).toBeVisible({timeout:20000});
          await expect(page.locator('#phone')).toHaveValue('');
          const target=new URL('profile/?contact=1&from=profile',base);
          await expect(reminder).toHaveAttribute('href',target.pathname+target.search);
          await reminder.click();
          await expect(page).toHaveURL(target.href);
          await expect(page.locator('main')).not.toContainText('404');
          } finally {
            profileOverrides.delete(ctx);
          }
        });
      }
      await page.setViewportSize({width:1366,height:850});
    }
    if(contactOnly){ await ctx.close(); continue; }
    if(role.startsWith('qa-host')){
      await check(role+' dashboard',async()=>{await menu(page,/Host Dashboard/);await expect(page.getByRole('navigation',{name:'Host workspace'})).toBeVisible({timeout:25000});});
      if(role==='qa-host'){
        await check('Host capacity form and validation (desktop/mobile)',async()=>{
          const errors=[];page.on('pageerror',e=>errors.push(e.message));
          await page.getByRole('navigation',{name:'Host workspace'}).getByRole('button',{name:'My events',exact:true}).click();
          await expect(page.getByRole('button',{name:'Manage guests',exact:true}).first()).toBeVisible({timeout:20000});
          if(!capacityOnly) {
            for(const width of [1366,390]){
              await page.setViewportSize({width,height:850});
              const share=page.getByRole('button',{name:/Share event photos/}).first();
              await expect(share).toBeVisible({timeout:20000});
              await share.click();
              const dialog=page.getByRole('dialog',{name:'Share event photos',exact:true});
              const url=dialog.getByLabel('Google Drive folder link');
              await expect(url).toBeVisible({timeout:20000});
              const publish=dialog.getByRole('button',{name:/^(Publish|Replace) and notify$/});
              await url.fill('https://drive.google.com.invalid/drive/folders/MinglosSyntheticQa123');
              await expect(publish).toBeDisabled();
              await expect(dialog.getByText('Enter a valid HTTPS Google Drive folder link.')).toBeVisible();
              await url.fill('https://drive.google.com/drive/folders/MinglosSyntheticQa123');
              await expect(publish).toBeEnabled();
              assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
              await dialog.getByRole('button',{name:'Close',exact:true}).click();
              await expect(dialog).not.toBeVisible();
            }
            await page.setViewportSize({width:1366,height:850});
            console.log('PASS | Private album host form and folder validation (desktop/mobile) with no publication');
          }
          await page.getByRole('button',{name:'Manage guests',exact:true}).first().click();
          const select=page.locator('.hs-guests').getByRole('combobox').first();
          await expect(select).toBeVisible({timeout:20000});
          const options=await select.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value));
          const request=page.getByRole('button',{name:'Request capacity increase',exact:true});
          let ref;
          for(const value of options){
            await select.selectOption(value);
            // Wait for this event's availability request to resolve before moving on.
            await expect(page.locator('.hs-guests').getByText(/seats available|Booking review is closed|Availability unavailable/).first()).toBeVisible({timeout:20000});
            if(await request.isVisible() && await request.isEnabled()){ref=value;break;}
          }
          assert.ok(ref,'No open host event with capacity below 500');
          capacityEventId=Number(ref.match(/^x(\d+)/)?.[1]);
          assert.ok(capacityEventId,'Expected a saved event id');
          for(const width of [1366,390]){
            await page.setViewportSize({width,height:850});
            await request.click();
            const extra=page.getByRole('spinbutton',{name:'Additional seats'});
            const send=page.getByRole('button',{name:'Send request',exact:true});
            await expect(extra).toBeVisible();
            await expect(send).toBeDisabled();
            await page.getByRole('textbox',{name:'Capacity reason'}).fill('Venue verified for a staging-only form check');
            await extra.fill('0'); await expect(send).toBeDisabled();
            await extra.fill('501'); await expect(send).toBeDisabled();
            await extra.fill('1'); await expect(send).toBeEnabled();
            await expect(page.getByText(/New capacity:/)).toBeVisible();
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
            await page.getByRole('button',{name:'Cancel',exact:true}).click();
            await expect(extra).not.toBeVisible();
          }
          await page.getByRole('navigation',{name:'Host workspace'}).getByRole('button',{name:'Help',exact:true}).click();
          await expect(page.getByRole('heading',{name:'My capacity requests'})).toBeVisible();
          await expect(page.getByText('Loading capacity requests…')).not.toBeVisible({timeout:20000});
          await expect(page.getByText('Could not load capacity requests. Refresh to retry.')).not.toBeVisible();
          assert.deepEqual(errors,[]);
          await page.setViewportSize({width:1366,height:850});
        });
      }
      await check(role+' public profile',async()=>{await menu(page,/My Host Profile/);await expect(page).toHaveURL(/\/host-profile\/\?id=\d+/);await expect(page.getByRole('link',{name:'Edit host profile'})).toBeVisible({timeout:20000});});
    }
    if(role.startsWith('qa-admin')){
      await check(role+' admin desk navigation',async()=>{await menu(page,/Admin desk/);await expect(page).toHaveURL(/\/admin\/$/);await expect(page.locator('main')).not.toContainText('404');});
      if(role==='qa-admin1'){
        await check('Main admin capacity access and form (MFA-aware)',async()=>{
          assert.ok(capacityEventId,'Host event not found');
          const errors=[];page.on('pageerror',e=>errors.push(e.message));
          await go(page,'admin/?tab=events&event='+capacityEventId);
          const increase=page.getByRole('button',{name:'Increase capacity',exact:true});
          // CI has password-only QA sessions, never a stored TOTP secret or security bypass.
          const unlock=page.getByRole('heading',{name:'Unlock admin access',exact:true});
          await expect(increase.or(unlock)).toBeVisible({timeout:25000});
          if(await unlock.isVisible()){
            await expect(page.getByRole('heading',{name:'Admin security',exact:true})).toBeVisible();
            await expect(increase).not.toBeVisible();
            await expect(page.getByRole('button',{name:'Confirm increase',exact:true})).not.toBeVisible();
            console.log('NOTE | MFA gate verified; administrator mutation/form checks require the separate verified browser session');
            assert.deepEqual(errors,[]);
            return;
          }
          await increase.click();
          const submit=page.getByRole('button',{name:'Confirm increase',exact:true});
          await expect(submit).toBeDisabled();
          await page.getByRole('textbox',{name:'Capacity reason'}).fill('Venue verified for a staging-only form check');
          await page.getByRole('spinbutton',{name:'Additional seats'}).fill('1');
          await expect(submit).toBeEnabled();
          await expect(page.getByText(/New capacity:/)).toBeVisible();
          await page.getByRole('button',{name:'Cancel',exact:true}).click();
          await go(page,'admin/?tab=host-support');
          await expect(page.getByRole('heading',{name:'Seat capacity requests'})).toBeVisible({timeout:25000});
          await expect(page.getByText('Loading capacity requests…')).not.toBeVisible({timeout:20000});
          await expect(page.getByText('Could not load capacity requests. Refresh to retry.')).not.toBeVisible();
          assert.deepEqual(errors,[]);
        });
      }
      console.log('NOTE | MFA-protected admin actions are not part of link navigation audit');
    }
    await ctx.close();
  }
} finally {await browser.close();}
if(failures.length) throw Error(failures.length+' navigation checks failed');
