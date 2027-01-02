import { BUSINESS } from '../src/lib/business.ts';
// Read-only UI regressions for Shubham's simpler customer interface.
export async function runSimpleCustomerChecks({check,context,open,expect,assert}) {
  const shot=async(p,name,width)=>{if(process.env.UI_AUDIT_SCREENSHOT_DIR)await p.screenshot({path:process.env.UI_AUDIT_SCREENSHOT_DIR+'/simple-customer-'+name+'-'+width+'.png',animations:'disabled',scale:'css'});};
  for(const width of [320,390]) {
    const run=async(name,fn)=>check('Simple customer '+name+' at '+width+'px',async()=>{const ctx=await context(width,true,true,1,true);try{await fn(ctx)}finally{await ctx.close()}});
    await run('plain cards',async ctx=>{
      const p=await open(ctx,'');const card=p.locator('#main [data-ticket-card="week"]').first();await expect(card).toBeVisible();await shot(p,'cards',width);
      for(const pseudo of ['::before','::after'])assert.equal(await card.evaluate((e,p)=>getComputedStyle(e,p).content,pseudo),'none','Plan cards must not have ticket cutouts');
      await expect(card.locator('[data-ticket-body]')).toHaveCount(1);assert.equal(await card.locator('[data-ticket-body]').evaluate(e=>getComputedStyle(e,'::before').content),'none');
      await p.goto(new URL('events/',p.url()).href);const rows=p.locator('#main [data-program-ticket]');await expect(rows.first()).toBeVisible();
      assert.equal(await rows.first().evaluate(e=>getComputedStyle(e,'::before').content),'none');await expect(rows.first().locator('[data-ticket-perforation]')).toBeHidden();
      assert.ok(await rows.evaluateAll(es=>es.every(e=>e.scrollWidth<=e.clientWidth+1)),'Plain card content must fit');
    });
    await run('breadcrumb alignment',async ctx=>{
      const p=await open(ctx,'event/?id=ui-audit-demo-985');const crumb=p.getByRole('navigation',{name:'Breadcrumb'});await expect(crumb).toBeVisible();await shot(p,'breadcrumb',width);
      const separator=crumb.locator('[aria-hidden="true"]');await expect(separator).toHaveText('/');
      const centers=await crumb.locator('a,span').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return r.y+r.height/2}));assert.ok(Math.max(...centers)-Math.min(...centers)<=2,'Breadcrumb separator and links must share a centerline');
    });
    await run('no hanging gift',async ctx=>{const p=await open(ctx,'');await expect(p.locator('#main #deck')).toBeVisible();await shot(p,'home',width);await expect(p.getByRole('button',{name:'Unwrap the surprise gift'})).toHaveCount(0)});
    await run('no random scroll popup',async ctx=>{const p=await open(ctx,'');await expect(p.locator('#main [data-ticket-card="week"]').first()).toBeVisible();await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await p.waitForTimeout(1200);await expect(p.getByRole('button',{name:'Dismiss plan suggestions',includeHidden:true})).toHaveCount(0);await expect(p.locator('dialog[open]')).toHaveCount(0)});
    await run('WhatsApp first with dedicated email login',async ctx=>{
      const p=await open(ctx,'login/');const card=p.locator('.login-layout .auth-card');
      const wa=card.getByRole('button',{name:'Log in with WhatsApp',exact:true}),google=card.getByRole('button',{name:'Continue with Google',exact:true});
      const toggle=card.getByRole('button',{name:'Log in with email instead',exact:true});
      await expect(wa).toBeVisible();await expect(toggle).toBeVisible();
      await expect(card.getByLabel('Email',{exact:true})).toHaveCount(0);
      await expect(card.getByLabel('WhatsApp number')).toHaveCount(0);
      const first=(await wa.boundingBox()).y,last=(await toggle.boundingBox()).y;
      assert.ok(first<last,'WhatsApp must come before email');
      if(await google.isVisible()){const middle=(await google.boundingBox()).y;assert.ok(first<middle&&middle<last,'Google must come second');}
      await shot(p,'login',width);
      await wa.tap();await expect(card.getByLabel('WhatsApp number')).toBeVisible();
      await expect(card.getByRole('button',{name:'Send WhatsApp code',exact:true})).toBeVisible();
      await card.getByRole('button',{name:/Other login methods/}).tap();
      await expect(wa).toBeFocused();
      await toggle.tap();await expect(card.getByLabel('Email',{exact:true})).toBeVisible();
      await shot(p,'login-email',width);
    });
    await run('current login menu',async ctx=>{
      const p=await open(ctx,'login/');await p.waitForLoadState('networkidle');await p.locator('header').getByRole('button',{name:'Menu',exact:true}).tap();const dialog=p.getByRole('dialog',{name:'More',exact:true});await expect(dialog).toBeVisible();await shot(p,'login-menu',width);
      await expect(dialog).toHaveClass(/mg-floating-menu-panel/);assert.ok((await dialog.boundingBox()).width<=260,'Login must use the same narrow current menu');await expect(dialog.locator('.sheet-grab')).toHaveCount(0);await p.getByRole('button',{name:'Close menu',exact:true}).tap();await expect(dialog).toHaveCount(0);
    });
    await run('joined compact footer',async ctx=>{
      const p=await open(ctx,'login/');await p.waitForLoadState('networkidle');
      await expect(p.locator('.login-layout .auth-card')).toBeVisible({timeout:15000});
      const footer=p.locator('footer.site-footer');
      await footer.scrollIntoViewIfNeeded();await shot(p,'footer',width);await expect(footer).toHaveCSS('margin-top','0px');await expect(footer).toHaveCSS('border-top-width','0px');
      const geo=await p.evaluate(()=>({card:document.querySelector('.auth-card').getBoundingClientRect().bottom,main:document.querySelector('#main').getBoundingClientRect().bottom,footer:document.querySelector('footer.site-footer').getBoundingClientRect().top}));assert.ok(Math.abs(geo.main-geo.footer)<2,'No empty blue strip between content and footer');assert.ok(geo.footer-geo.card>=0&&geo.footer-geo.card<=16,`Login content must join the footer without reserved navigation space (${geo.footer-geo.card}px)`);
      const notice=p.locator('.login-legal');
      await expect(notice.getByRole('link',{name:'house rules'})).toHaveCSS('text-decoration-line','none');
      for(const phrase of await notice.locator('.login-legal-phrase').all()){
        await expect(phrase).toHaveCSS('white-space','nowrap');
        assert.ok(await phrase.evaluate(e=>e.getBoundingClientRect().width<=e.parentElement.clientWidth),'Notice phrase must fit the login card');
      }
      for(const surface of [p.locator('#main'),footer]){
        await expect(surface).toHaveCSS('border-left-width','5px');
        await expect(surface).toHaveCSS('border-right-width','5px');
      }
      await expect(footer).toHaveCSS('border-bottom-color','rgb(45, 101, 173)');
      await expect(footer.getByRole('link',{name:'Explore plans',exact:true})).toHaveCSS('min-height','32px');
      await expect(footer.getByRole('link',{name:'Contact & business details',exact:true})).toHaveAttribute('href',/\/contact\/$/);
      await expect(footer.getByRole('link',{name:'Email us',exact:true})).toHaveAttribute('href','mailto:support.minglos@gmail.com');
      const root=new URL('../',p.url());for(const route of ['events/','about/']){await p.goto(new URL(route,root).href);await expect(p.locator('#main')).toHaveCSS('padding-bottom','0px');await expect(p.locator('footer.site-footer')).toHaveCSS('margin-top','0px');}
    });
  }
  for(const width of [390,768,1366]) await check('Merchant website disclosures at '+width+'px',async()=>{
    const ctx=await context(width,width<768,width<768);try{
      for(const route of ['contact/','terms/','about/','privacy/','delivery/','refunds/']){
        const p=await open(ctx,route);const main=p.locator('#main');
        await expect(main).toBeVisible();
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Legal page must fit viewport');
        if(['contact/','terms/','about/'].includes(route)){
          await expect(main).toContainText('Minglos and its team organise and host their own events.');
          await expect(main).toContainText('settles with that host later');
        }
        if(route==='contact/') {await expect(main).toContainText('Customer support hours: 9 AM to 9 PM IST.');await expect(main.locator('a[href^="tel:"]').first()).toBeVisible();}
        if(route==='terms/') await expect(main.getByRole('link',{name:'event listing'})).toBeVisible();
        if(route==='privacy/') await expect(main.getByRole('link',{name:'registered business details and customer support'})).toBeVisible();
        if(route==='delivery/') await expect(main).toContainText('once the booking is confirmed and any required payment is verified');
        if(route==='refunds/') await expect(main).toContainText('Past event-specific policy: BollyTech, Bhilwara (26 December 2026 only).');
        await shot(p,'merchant-'+route.replace('/',''),width);await p.close();
      }
    }finally{await ctx.close()}
  });
  await check('Simple customer public operator and certificate identity at 390px',async()=>{
    const ctx=await context(390,true,true);
    try {
      for(const path of ['about/','contact/','terms/','safety/']){
        const p=await open(ctx,path);
        await expect(p.locator('#main')).toContainText('operated by '+BUSINESS.legalName);
        const footer=p.locator('footer');
        await expect(footer.getByRole('link',{name:'Contact & business details',exact:true})).toHaveAttribute('href',/\/contact\/$/);
        await expect(footer.locator('.foot-bottom')).not.toContainText(BUSINESS.gstin);
        if(path==='contact/'||path==='terms/'){
          const identity=p.getByRole('region',{name:'Registered business details'});
          for(const value of [BUSINESS.tradeName,BUSINESS.legalName,BUSINESS.constitution,BUSINESS.gstin,BUSINESS.address]){
            await expect(identity).toContainText(value);
          }
        }
        await p.close();
      }
    } finally {await ctx.close()}
  });
}
