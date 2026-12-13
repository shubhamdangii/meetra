// Browser regression against a production build. HTTP and WebSocket backends are isolated mocks.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),ts=require('typescript');
const {chromium,webkit,expect}=require('@playwright/test');
const base='http://127.0.0.1:3132',root=path.resolve(__dirname,'../..');
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const uid=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
function session(i=0){const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:ids[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'isolated-test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:ids[i],aud:'authenticated',role:'authenticated',email:`test${i}@example.invalid`,user_metadata:{},app_metadata:{provider:'email'},created_at:new Date().toISOString()}}}
const user=i=>({id:uid[i],display_name:i?'New Account':'Asha',avatar_url:null,bio:'I like meeting new people and playing games.',city_slug:'jaipur',occupation:'Developer',three_words:[],prompt_q:null,prompt_a:null});
const pri=i=>({user_id:uid[i],full_name:i?'Other person':'Asha Test',date_of_birth:'1998-02-15',gender:'woman',phone:i?'+919123456789':'+919876543210',email:`test${i}@example.invalid`,instagram_url:null,linkedin_url:null,heard_from:null,accepted_rules_at:null});
let passed=0;async function check(name,fn){if(process.env.PROFILE_FILTER&&!new RegExp(process.env.PROFILE_FILTER).test(name))return;await fn();passed++;console.log('PASS',name)}
(async()=>{
 const server=http.createServer((req,res)=>{let name=new URL(req.url,base).pathname;if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'out','.'+decodeURIComponent(name));if(!file.startsWith(path.join(root,'out')+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Missing':d)})});await new Promise(r=>server.listen(3132,'127.0.0.1',r));
 const c=process.env.HOST_WEBKIT?null:(await import(process.env.CHROMIUM_MODULE)).default;const browser=process.env.HOST_WEBKIT?await webkit.launch():await chromium.launch({executablePath:await c.executablePath(),args:c.args});const errors=[];
 async function fixture({logged=true,verified=false,width=390,loadFail=false,meFail=false,cardMotion=false,blockWebGL=false,avatar=null,mockCities=false}={}){
  const state={users:[user(0),user(1)],private:[pri(0),pri(1)],saves:[],saveFail:false,delay:0,logoutFail:false,loadFail,meFail,photoFail:false,photoLinkedFail:false,uploads:0,removes:0,questFail:false,loginFail:false,passwordFail:false};
  state.users[0].avatar_url = avatar;
  const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:cardMotion?'no-preference':'reduce',serviceWorkers:'block'});
  if(blockWebGL)await ctx.addInitScript(()=>{const context=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type.startsWith('webgl')?null:context.call(this,type,...args);};});await ctx.routeWebSocket('**/*',s=>s.close());
  if (mockCities) await ctx.addInitScript(() => {
    localStorage.setItem('mt-city', JSON.stringify('ahmedabad'));
    window.profileGeoRequests = 0;
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition(onSuccess) {
        window.profileGeoRequests++;
        onSuccess({ coords: { latitude: 0, longitude: 0 } });
      },
    }});
  });
  if(logged)await ctx.addInitScript(s=>{if(!sessionStorage.getItem('profile-test-seeded')){localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s));sessionStorage.setItem('profile-test-seeded','1')}},session());
  await ctx.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());if(req.url().startsWith(base))return r.continue();
   let i=0;try{i=ids.indexOf(JSON.parse(Buffer.from((req.headers().authorization||'').split('.')[1],'base64url').toString()).sub);if(i<0)i=0}catch{}
   const op=url.pathname.split('/').pop();let body={};try{body=req.postDataJSON()||{}}catch{}
   let data=[],status=200;
   if(url.pathname.endsWith('/token')){if(state.loginFail){status=400;data={error_code:'invalid_credentials',message:'Invalid login credentials'}}else data={...session(),user:session().user};}
   else if(url.pathname.endsWith('/user')&&req.method()==='PUT'){status=state.passwordFail?500:200;data=state.passwordFail?{message:'Unavailable'}:{user:session().user};}
   else if(url.pathname.endsWith('/logout')){status=state.logoutFail?500:204;data={message:'Try again'};}
   else if(op==='me'){if(state.meFail){status=500;data={message:'Unavailable'}}else data={...state.users[i],profile_score:(state.users[i].avatar_url?20:0)+(Array.from((state.users[i].bio||"").trim()).length>=15?25:0)+(state.private[i].accepted_rules_at?15:0)+(verified?15:0)+(state.users[i].three_words?.length===3?10:0)+(state.users[i].prompt_a?.trim()?15:0),profile_complete:true,is_host:false,role:'member',phone_verified:verified,email_verified:verified};}
   else if(op==='cities'&&mockCities)data=[
    {slug:'ahmedabad',name:'Ahmedabad',is_live:true,latitude:23.02,longitude:72.57},
    {slug:'jaipur',name:'Jaipur',is_live:true,latitude:26.92,longitude:75.79},
   ];
   else if(op==='my_team_access')data={is_super:false,cities:[]};
   else if(op==='save_my_profile'){
    state.saves.push(body);if(state.delay)await new Promise(r=>setTimeout(r,state.delay));
    if(state.saveFail){status=400;data={message:'Save unavailable',code:'P0001'}}else{Object.assign(state.users[i],body.p_public);Object.assign(state.private[i],body.p_private);data=null}
   }
   else if(url.pathname.includes('/storage/v1/object/avatars/')){if(req.method()==='DELETE'){state.removes++;data={}}else if(req.method()==='POST'){state.uploads++;status=state.photoFail?500:200;data=state.photoFail?{message:'Upload failed'}:{Key:'test-avatar'}}else return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8ioAAAAASUVORK5CYII=','base64')});}
   else if(url.pathname.endsWith('/storage/v1/object/avatars')&&req.method()==='DELETE'){state.removes++;data=[];}
   else if(op==='users'){
    if(req.method()==='PATCH'){
     if((body.avatar_url&&state.photoLinkedFail)||(!body.avatar_url&&state.questFail)){status=400;data={message:'Update failed'}}else{Object.assign(state.users[i],body);data=[{id:uid[i]}]}
    }else if(state.loadFail&&url.searchParams.get('select')?.includes('occupation')){status=500;data={message:'Load unavailable'}}else data=[state.users[i]];
   }
   else if(op==='user_private')data=[state.private[i]];
   else if(op==='my_invites')data={code:'TEST00',joined:0,came:0};
   const accept=req.headers().accept||'';if(accept.includes('vnd.pgrst.object')&&Array.isArray(data))data=data[0]||null;
   return r.fulfill({status,contentType:'application/json',body:status===204?'':JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/profile/');if(logged&&!loadFail&&!meFail)await expect(page.locator('#displayName')).toBeVisible();
  return{ctx,page,state};
 }
 async function close(f){f.page.removeAllListeners('dialog');f.page.on('dialog',d=>d.accept());await f.ctx.close()}
 const save=p=>p.getByRole('button',{name:'Save',exact:true}).click();
 for(const width of [320,390,1366]) await check('Profile premium 15-character score and navigation at '+width,async()=>{
   const f=await fixture({width}),p=f.page,s=f.state;
   await expect(p.getByRole('heading',{name:'My profile',exact:true})).toBeVisible();
   await expect(p.locator('.ps-num b').first()).toHaveText('25');
   if(process.env.PROFILE_SHOTS) await p.screenshot({path:process.env.PROFILE_SHOTS+'/profile-'+width+'.png',fullPage:true});
   await p.getByRole('link',{name:'Edit profile'}).click();await expect(p.locator('#displayName')).toBeFocused();
   await p.locator('#bio').fill('12345678901234');await expect(p.locator('.ps-num b').first()).toHaveText('0');await expect(p.locator('#bio-help')).toContainText('1 more character');
   await p.locator('#bio').fill('123456789012345');await expect(p.locator('.ps-num b').first()).toHaveText('25');await expect(p.locator('#bio-help')).toContainText('Full points (25)');
   await expect(p.getByRole('progressbar',{name:'Priority score progress'})).toHaveAttribute('value','25');
   if ((await p.locator('.pf-score').getAttribute('open')) === null) await p.locator('.pf-score summary').click();
   await expect(p.locator('.ps-checks li')).toHaveCount(6);
   await p.getByRole('link',{name:'Complete three words'}).click();await expect(p.locator('#profile-personality')).toHaveAttribute('open','');
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await save(p);await expect(p.locator('.save-bar')).toHaveCount(0);expect(s.saves[0].p_public.bio).toBe('123456789012345');
   await p.reload();await expect(p.locator('#bio')).toHaveValue('123456789012345');await expect(p.locator('.ps-num b').first()).toHaveText('25');await close(f);
 });
 await check('Minglos ID shows photo, updates while editing and keeps private details off the card',async()=>{
   const f=await fixture({width:320,avatar:'/icons/icon-192.png'}),p=f.page;
   const card=p.getByRole('region',{name:'Your Minglos ID'});
   await expect(card.getByRole('img',{name:'Your profile photo'})).toBeVisible();
   await expect(card.getByRole('heading',{name:'Asha'})).toBeVisible();
   await expect(card.getByText('Jaipur')).toBeVisible();
   await p.locator('#displayName').fill('Asha Changed');
   await expect(card.getByRole('heading',{name:'Asha Changed'})).toBeVisible();
   await p.locator('#bio').fill('I make friends over chai and a round of cards.');
   await card.getByRole('button',{name:'Show back'}).click();
   await expect(card.getByText('I make friends over chai and a round of cards.')).toBeVisible();
   await expect(card).not.toContainText('Asha Test');
   await expect(card).not.toContainText('test0@example.invalid');
   await expect(card).not.toContainText('9876543210');
   await expect(card).not.toContainText('1998-02-15');
   await expect(card.locator('canvas')).toHaveCount(0);
   await card.getByRole('button',{name:'Show front'}).click();
   await expect(card.getByText('Developer')).toBeVisible();
   await close(f);
 });
 await check('Minglos ID photo and flip remain usable without WebGL',async()=>{
   const f=await fixture({cardMotion:true,blockWebGL:true,avatar:'/icons/icon-192.png'}),p=f.page;
   const card=p.getByRole('region',{name:'Your Minglos ID'});
   await expect(card.getByRole('img',{name:'Your profile photo'})).toBeVisible();
   await card.getByRole('button',{name:'Show back'}).click();
   await expect(card.getByRole('heading',{name:'About me'})).toBeVisible();
   await close(f);
 });
 if (process.env.PROFILE_WEBGL) await check('Minglos ID 3D lanyard renders, accepts pointer drag and tap, and flips through its button',async()=>{
   const f=await fixture({cardMotion:true,avatar:'/icons/icon-192.png'}),p=f.page;
   const card=p.getByRole('region',{name:'Your Minglos ID'});
   await expect(card.locator('[data-motion-ready="true"]')).toBeVisible({timeout:20000});
   const canvas=card.locator('canvas');
   await expect(canvas).toBeVisible();
   await canvas.scrollIntoViewIfNeeded();
   const {x,y,width,height}=await canvas.boundingBox();
   const center={x:x+width*.5,y:y+height*.5};
   await expect.poll(async()=>{
     await p.mouse.move(center.x,center.y);
     return canvas.evaluate(c=>c.style.cursor);
   },{timeout:10000}).toBe('grab');
   await p.mouse.down();
   await expect(canvas).toHaveCSS('cursor','grabbing');
   await p.mouse.move(center.x+60,center.y-12,{steps:8});
   await p.mouse.up();
   await expect(card.getByRole('button',{name:'Show back'})).toBeVisible();
   await expect.poll(async()=>{
     await p.mouse.move(center.x+.2,center.y);
     await p.mouse.move(center.x,center.y+.2);
     return canvas.evaluate(c=>c.style.cursor);
   },{timeout:12000}).toBe('grab');
   await p.mouse.click(center.x,center.y);
   await expect(card.getByRole('button',{name:'Show front'})).toBeVisible();
   await card.getByRole('button',{name:'Show front'}).click();
   await expect(card.getByRole('button',{name:'Show back'})).toBeVisible();
   if(process.env.PROFILE_SHOTS) await card.screenshot({path:process.env.PROFILE_SHOTS+'/profile-lanyard-webgl.png'});
   await close(f);
 });
 await check('mobile header avatar stays circular without shrinking the tap target', async () => {
   const f = await fixture();
   f.state.users[0].avatar_url = '/icons/icon-192.png';
   await f.page.reload();
   const avatar = f.page.getByRole('button', { name: 'Your account', exact: true });
   const photo = avatar.locator('img');
   await expect(photo).toBeVisible();
   await expect.poll(() => photo.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
   for (const width of [320, 390, 760]) {
     await f.page.setViewportSize({ width, height: 844 });
     const button = await avatar.boundingBox();
     const image = await photo.boundingBox();
     expect(button.width).toBe(button.height);
     expect(button.width).toBeGreaterThanOrEqual(44);
     expect(image.width).toBe(image.height);
   }
   await avatar.click();
   await expect(f.page.getByRole('menuitem', { name: /My profile/ })).toBeVisible();
   await close(f);
 });
 await check('canonical social links, age boundaries, phone paste and safe return destinations',async()=>{
  const m={exports:{}};new Function('exports','module',ts.transpileModule(fs.readFileSync(path.join(root,'src/lib/profile-validation.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(m.exports,m);const v=m.exports;
  expect(v.instagramUrl('https://instagram.com/asha/?igsh=test')).toBe('https://instagram.com/asha');for(const x of['instagram.com/asha/other','instagram.com/p/123','@a..b','https://instagram.com.evil/asha'])expect(v.instagramUrl(x)).toBeUndefined();expect(v.linkedinUrl('linkedin.com/in/asha-test/?trk=x')).toBe('https://www.linkedin.com/in/asha-test');expect(v.linkedinUrl('linkedin.com/in/asha-test/extra')).toBeUndefined();
  expect(v.nationalPhone('+91 98765 43210')).toBe('9876543210');expect(v.adultDate('2008-12-07',new Date(2026,11,7))).toBe(true);expect(v.adultDate('2008-12-08',new Date(2026,11,7))).toBe(false);expect(v.adultDate('2000-02-30')).toBe(false);
  for(const x of['//evil.example','/\\evil.example','/%5cevil.example','/%2f/evil.example','https://evil.example','/login/'])expect(v.safeReturnPath(x,'/events/')).toBe('/events/');expect(v.safeReturnPath('/event/?id=abc')).toBe('/event/?id=abc');
 });
 await check('own profile load, +91 paste, canonical save, persistent values after reload',async()=>{const f=await fixture(),{page:p,state:s}=f;await p.locator('#phone').fill('+91 91234 56789');await expect(p.locator('#phone')).toHaveValue('9123456789');await p.locator('.pf-more summary').click();await p.locator('#instagram').fill('https://instagram.com/asha/?igsh=abc');await p.locator('#linkedin').fill('linkedin.com/in/asha-test?trk=abc');await save(p);await expect(p.locator('.save-bar')).toHaveCount(0);expect(s.saves[0].p_private.phone).toBe('+919123456789');expect(s.saves[0].p_private.instagram_url).toBe('https://instagram.com/asha');await p.reload();await expect(p.locator('#phone')).toHaveValue('9123456789');await p.locator('.pf-more summary').click();await expect(p.locator('#instagram')).toHaveValue('@asha');await close(f)});
 await check('invalid email, social URLs and underage date block requests and focus the field',async()=>{const f=await fixture(),{page:p,state:s}=f;await p.locator('#email').fill('wrong');await save(p);await expect(p.locator('#email')).toBeFocused();expect(s.saves).toHaveLength(0);await p.locator('#email').fill('a@example.invalid');await p.locator('.pf-more summary').click();await p.locator('#instagram').fill('instagram.com/asha/bad');await save(p);await expect(p.locator('#instagram')).toBeFocused();await p.locator('#instagram').fill('asha');await p.locator('#dob').fill('2020-01-01');await save(p);await expect(p.locator('#dob')).toBeFocused();expect(s.saves).toHaveLength(0);await close(f)});
 await check('verified contact fields stay read-only and are omitted from the save payload',async()=>{const f=await fixture({verified:true}),{page:p,state:s}=f;await expect(p.locator('#phone')).toHaveAttribute('readonly','');await expect(p.locator('#email')).toHaveAttribute('readonly','');await p.locator('#occupation').fill('Teacher');await save(p);await expect(p.locator('.save-bar')).toHaveCount(0);expect(s.saves[0].p_private).not.toHaveProperty('phone');expect(s.saves[0].p_private).not.toHaveProperty('email');await close(f)});
 await check('failed save retains edits; retry succeeds; double submit sends one request',async()=>{const f=await fixture(),{page:p,state:s}=f;s.saveFail=true;await p.locator('#displayName').fill('Updated');await save(p);await expect(p.getByRole('status').filter({hasText:'Couldn’t save'})).toBeVisible();await expect(p.locator('#displayName')).toHaveValue('Updated');s.saveFail=false;s.delay=500;await p.getByRole('button',{name:'Save',exact:true}).dblclick();await expect(p.locator('.save-bar')).toHaveCount(0);expect(s.saves).toHaveLength(2);await close(f)});
 await check('editing during a save remains dirty and never silently redirects',async()=>{const f=await fixture(),{page:p,state:s}=f;s.delay=500;await p.evaluate(()=>sessionStorage.setItem('mt-after-login','/events/'));await p.locator('#displayName').fill('Submitted');await save(p);await p.locator('#displayName').fill('New unsaved edit');await expect(p.getByRole('button',{name:'Save',exact:true})).toBeEnabled();await expect(p.locator('#displayName')).toHaveValue('New unsaved edit');expect(s.users[0].display_name).toBe('Submitted');expect(new URL(p.url()).pathname).toBe('/profile/');await close(f)});
 await check('internal navigation and logout warn about unsaved changes; local logout still clears credentials when token revocation is offline',async()=>{const f=await fixture(),{page:p,state:s}=f;await p.locator('#occupation').fill('Unsaved');p.once('dialog',d=>d.dismiss());await p.getByRole('link',{name:'Find a meetup',exact:true}).click();expect(new URL(p.url()).pathname).toBe('/profile/');p.once('dialog',d=>d.dismiss());await p.getByRole('button',{name:'Log out',exact:true}).click();await expect(p.locator('#occupation')).toHaveValue('Unsaved');s.logoutFail=true;p.once('dialog',d=>d.accept());await p.getByRole('button',{name:'Log out',exact:true}).click();await expect(p.locator('#displayName')).toHaveCount(0);await expect(p).toHaveURL(base+'/');expect(await p.evaluate(()=>localStorage.getItem('sb-eqzwolwhecotwiphmjrd-auth-token'))).toBeNull();await close(f)});
 await check('bad photo format and decode failure show errors, Escape closes and restores focus',async()=>{const f=await fixture(),p=f.page;await p.locator('#photo').setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('bad')});await expect(p.getByRole('status').filter({hasText:'Choose a JPG'})).toBeVisible();await p.getByRole('button',{name:'Change profile photo'}).focus();await p.locator('#photo').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('broken image')});await expect(p.getByRole('alert').filter({hasText:'couldn’t be opened'})).toBeVisible();await expect(p.getByRole('button',{name:'Use this photo'})).toBeDisabled();await p.keyboard.press('Escape');await expect(p.getByRole('dialog')).toHaveCount(0);await expect(p.getByRole('button',{name:'Change profile photo'})).toBeFocused();await close(f)});
 await check('photo crop/upload succeeds; failed profile link cleans its own uploaded object',async()=>{const f=await fixture(),{page:p,state:s}=f;const data=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=400;c.height=200;const x=c.getContext('2d');x.fillStyle='blue';x.fillRect(0,0,400,200);return c.toDataURL('image/png').split(',')[1]});const file={name:'photo.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')};s.photoLinkedFail=true;await p.locator('#photo').setInputFiles(file);await p.getByRole('button',{name:'Use this photo'}).click();await expect(p.getByRole('status').filter({hasText:'Couldn’t save your photo'})).toBeVisible();expect(s.removes).toBe(1);s.photoLinkedFail=false;await p.locator('#photo').setInputFiles(file);await p.getByRole('button',{name:'Use this photo'}).click();await expect(p.locator('.pf-av img')).toBeVisible();expect(s.uploads).toBe(2);await p.reload();await expect(p.locator('.pf-av img')).toBeVisible();await close(f)});
 await check('quest save failure releases controls and allows a successful retry',async()=>{const f=await fixture(),{page:p,state:s}=f;await p.getByText('Personality',{exact:true}).click();await p.getByRole('button',{name:'Curious',exact:true}).click();await p.getByRole('button',{name:'Warm',exact:true}).click();await p.getByRole('button',{name:'Witty',exact:true}).click();s.questFail=true;await p.getByRole('button',{name:'Lock them in',exact:true}).click();await expect(p.getByRole('button',{name:'Lock them in',exact:true})).toBeEnabled();s.questFail=false;await p.getByRole('button',{name:'Lock them in',exact:true}).click();await expect(p.locator('.q-done .q-words')).toHaveText('CuriousWarmWitty');await close(f)});
 await check('logged-out profile returns to login, then email login restores profile destination',async()=>{const f=await fixture({logged:false,verified:true,avatar:'/images/brand/characters.webp'}),p=f.page;await expect(p).toHaveURL(/\/login\//);expect(await p.evaluate(()=>sessionStorage.getItem('mt-after-login'))).toBe('/profile/');await p.getByLabel('Email',{exact:true}).fill('test0@example.invalid');await p.getByLabel('Password',{exact:true}).fill('test-password');await p.getByRole('button',{name:'Log in →',exact:true}).click();await expect(p.locator('#displayName')).toHaveValue('Asha');await close(f)});
 await check('login uses saved profile city instead of cached city or location prompts',async()=>{
   const f=await fixture({logged:false,avatar:'/icons/icon-192.png',mockCities:true}),p=f.page;
   await expect(p).toHaveURL(/\/login\//);
   await expect(p.getByRole('dialog',{name:'Coming soon'})).toHaveCount(0);
   expect(await p.evaluate(()=>window.profileGeoRequests)).toBe(0);
   await p.getByLabel('Email',{exact:true}).fill('test0@example.invalid');
   await p.getByLabel('Password',{exact:true}).fill('test-password');
   await p.getByRole('button',{name:'Log in →',exact:true}).click();
   await expect(p).toHaveURL(base+'/profile/');
   const cityButton=p.locator('.city-btn');
   await expect(cityButton).toHaveAccessibleName('Jaipur');
   await expect(p.getByRole('dialog',{name:'Choose your city'})).toHaveCount(0);
   await expect(p.getByRole('dialog',{name:'Coming soon'})).toHaveCount(0);
   expect(await p.evaluate(()=>window.profileGeoRequests)).toBe(0);
   await p.goto(base+'/events/');
   await expect(cityButton).toHaveAccessibleName('Jaipur');
   await expect(p.getByRole('dialog',{name:'Coming soon'})).toHaveCount(0);
   expect(await p.evaluate(()=>window.profileGeoRequests)).toBe(0);
   await p.goto(base+'/profile/');
   await expect(cityButton).toHaveAccessibleName('Jaipur');
   await cityButton.click();
   await p.getByRole('dialog',{name:'Choose your city'}).getByRole('button',{name:/Ahmedabad/}).click();
   await expect(cityButton).toHaveAccessibleName('Ahmedabad');
   await p.reload();
   await expect(cityButton).toHaveAccessibleName('Jaipur');
   await p.locator('#city').selectOption('ahmedabad');
   await save(p);
   await expect(cityButton).toHaveAccessibleName('Ahmedabad');
   expect(await p.evaluate(()=>window.profileGeoRequests)).toBe(0);
   await close(f);
 });
 await check('wrong email/password stays retryable; password reset validates and recovers from server failure',async()=>{const f=await fixture({logged:false}),{page:p,state:s}=f;await expect(p).toHaveURL(/login/);s.loginFail=true;await p.getByLabel('Email',{exact:true}).fill('test0@example.invalid');await p.getByLabel('Password',{exact:true}).fill('wrong-password');await p.getByRole('button',{name:'Log in →',exact:true}).click();await expect(p.getByRole('status').filter({hasText:'Wrong email or password'})).toBeVisible();s.loginFail=false;await p.getByRole('button',{name:'Log in →',exact:true}).click();await expect(p.locator('#displayName')).toBeVisible();await p.goto(base+'/login/?reset=1');await p.locator('#np').fill('new-password');await p.locator('#np2').fill('different-password');await p.getByRole('button',{name:'Save password →',exact:true}).click();await expect(p.getByRole('status').filter({hasText:'don’t match'})).toHaveCount(0);await expect(p.getByRole('status').filter({hasText:"don't match"})).toBeVisible();await p.locator('#np2').fill('new-password');s.passwordFail=true;await p.getByRole('button',{name:'Save password →',exact:true}).click();await expect(p.getByRole('status').filter({hasText:'Couldn’t update your password'})).toBeVisible();await expect(p.getByRole('button',{name:'Save password →',exact:true})).toBeEnabled();await close(f)});
 await check('account switch clears old private data before showing the next account',async()=>{const f=await fixture(),p=f.page;await p.evaluate(s=>{localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s));const c=new BroadcastChannel('sb-eqzwolwhecotwiphmjrd-auth-token');c.postMessage({event:'SIGNED_IN',session:s});c.close()},session(1));await expect(p.locator('#displayName')).toHaveValue('New Account');await expect(p.locator('#phone')).toHaveValue('9123456789');await close(f)});
 await check('failed profile or account load offers retry instead of an endless loader',async()=>{for(const failure of ['loadFail','meFail']){const f=await fixture({[failure]:true}),p=f.page;await expect(p.getByRole('button',{name:'Retry',exact:true})).toBeVisible();f.state[failure]=false;await p.getByRole('button',{name:'Retry',exact:true}).click();await expect(p.locator('#displayName')).toHaveValue('Asha');await close(f)}});
 await check('small phone, tablet and desktop layouts have no horizontal overflow',async()=>{for(const width of[320,768,1440]){const f=await fixture({width});await f.page.locator('#displayName').fill('Verylongnamethatshouldwrapwithoutsidescroll');expect(await f.page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);await close(f)}});
 expect(errors).toEqual([]);console.log(`${passed} profile/account browser scenarios passed; no live writes`);await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});
