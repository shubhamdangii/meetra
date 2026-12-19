// Browser regression against a production build. HTTP and WebSocket backends are isolated mocks.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),ts=require('typescript');
const {chromium,webkit,expect}=require('@playwright/test');
const prefix=process.env.MEMORIES_BASE_PATH||'',base='http://127.0.0.1:3132'+prefix,root=path.resolve(process.env.MEMORIES_TEST_ROOT || path.resolve(__dirname,'../..'));
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const uid=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
function session(i=0){const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:ids[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'isolated-test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:ids[i],aud:'authenticated',role:'authenticated',email:`test${i}@example.invalid`,user_metadata:{},app_metadata:{provider:'email'},created_at:new Date().toISOString()}}}
const user=i=>({id:uid[i],display_name:i?'New Account':'Asha',avatar_url:null,bio:'I like meeting new people and playing games.',city_slug:'jaipur',occupation:'Developer',three_words:[],prompt_q:null,prompt_a:null});
const pri=i=>({user_id:uid[i],full_name:i?'Other person':'Asha Test',date_of_birth:'1998-02-15',gender:'woman',phone:i?'+919123456789':'+919876543210',email:`test${i}@example.invalid`,instagram_url:null,linkedin_url:null,heard_from:null,accepted_rules_at:null});
let passed=0;async function check(name,fn){if(process.env.PROFILE_FILTER&&!new RegExp(process.env.PROFILE_FILTER).test(name))return;await fn();passed++;console.log('PASS',name)}
(async()=>{
 let mockHttp=null;
 const useHttpMock=!!(process.env.MEMORIES_WEBKIT||process.env.MEMORIES_HTTP_FIXTURE);
 const server=http.createServer(async (req,res)=>{
  const requestUrl=new URL(req.url,base);
  if(requestUrl.pathname.startsWith('/__mock_supabase/')){
   if(!mockHttp)return res.writeHead(503).end('Isolated fixture missing');
   const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks).toString();
   try{await mockHttp({request:()=>({url:()=>requestUrl.href,method:()=>req.method,headers:()=>req.headers,postDataJSON:()=>body?JSON.parse(body):null}),fulfill:({status=200,headers={},contentType,body})=>{res.writeHead(status,{...headers,...(contentType?{'content-type':contentType}:{})});res.end(status===204?undefined:body);}});}catch(err){console.error('Isolated HTTP fixture failed',String(err));if(!res.headersSent)res.writeHead(500);res.end();}return;
  }
  let name=new URL(req.url,base).pathname;if(prefix && name.startsWith(prefix+'/')) name=name.slice(prefix.length);if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'out','.'+decodeURIComponent(name));if(!file.startsWith(path.join(root,'out')+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Missing':path.extname(file)==='.html'?d.toString().replace(/;?\s*upgrade-insecure-requests/g,''):d)})});await new Promise(r=>server.listen(3132,'127.0.0.1',r));
 const c=process.env.CHROMIUM_MODULE?(await import(process.env.CHROMIUM_MODULE)).default:null;const browser=process.env.MEMORIES_WEBKIT==='1'?await webkit.launch():await chromium.launch(c?{executablePath:await c.executablePath(),args:c.args}:{executablePath:process.env.HOST_CHROMIUM_PATH||undefined});const errors=[];
 async function fixture({logged=false,verified=false,width=390,loadFail=false,meFail=false,flex=false}={}){
  const state={users:[user(0),user(1)],private:[pri(0),pri(1)],saves:[],saveFail:false,delay:0,logoutFail:false,loadFail,meFail,photoFail:false,photoLinkedFail:false,uploads:0,removes:0,questFail:false,loginFail:false,passwordFail:false,memoryFail:false,reviewFail:false,ownReviewFail:false,reviewWrites:[],ownReview:null,bookingStatus:'attended',bookingPaid:true,bookingRefund:null,bookingPlan:'memory-801',permissionReads:0,canEdit:false};
  const now=Date.now();
  const plan=(id,offset,host=null)=>({id,plan_ref:`memory-${id}`,title:'Boards & Chai',city_slug:'jaipur',category:'other',status:'approved',is_active:true,deleted_at:null,created_by:uid[1],host_id:host,starts_on:new Date(now+offset).toISOString().slice(0,10),starts_at:new Date(now+offset).toISOString(),ends_at:new Date(now+offset+7200000).toISOString(),time_label:'5 PM',end_label:'7 PM',booking_closes_at:new Date(now+offset-3600000).toISOString(),price:199,price_type:'reservation',seats:12,area:'City café',blurb:'A friendly meetup for people coming solo.',steps:['Meet','Play'],tags:['Hosted'],image_url:`/qa-images/photo-${id}.svg`,event_type:'Boards & Chai'});
  state.plans=[plan(801,-2*86400000,17),plan(802,-3*86400000,17),{...plan(803,-4*86400000,17),status:'declined'},plan(804,3*86400000),{...plan(805,-2*86400000,17),image_url:'/images/events/Boards/cover.webp'},{...plan(899,-5*86400000),title:'Unhosted meetup'}];
  state.photos=[{id:1,plan_ref:'memory-801',url:'/qa-images/p1.svg',taken_at:new Date(now-2*86400000).toISOString(),caption:'First hello'},{id:2,plan_ref:'memory-801',url:'/qa-images/p2.svg',taken_at:new Date(now-2*86400000+600000).toISOString(),caption:'Games together'}];
  state.notes=[{rating:'5',comment:'A lovely evening',first_name:'Asha'},{rating:4,comment:'Good company',first_name:'Bilal'},{rating:99,comment:'Invalid rating',first_name:'Invalid'}];
  state.summary={avg_rating:4.2,rating_count:55,review_count:55};
  const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:flex?'no-preference':'reduce',hasTouch:width<600,serviceWorkers:'block'});await ctx.routeWebSocket('**/*',s=>s.close());
  await ctx.addInitScript(() => sessionStorage.setItem('mt-weekend-scroll-card','1'));
  // Keep WebKit's intercepted API traffic same-origin; no real backend is used by this fixture.
  if(useHttpMock) await ctx.addInitScript(()=>{
   const originalFetch=window.fetch.bind(window);
   window.fetch=(input,init)=>{
    const address=new URL(input instanceof Request?input.url:String(input),location.href);
    if(/^[a-z0-9-]+\.supabase\.co$/i.test(address.hostname)){
     const mock=new URL('/__mock_supabase'+address.pathname+address.search,location.origin);
     return input instanceof Request?originalFetch(new Request(mock,input),init):originalFetch(mock,init);
    }
    return originalFetch(input,init);
   };
  });
  if(logged)await ctx.addInitScript(({s,key})=>{if(!sessionStorage.getItem('profile-test-seeded')){localStorage.setItem(key,JSON.stringify(s));sessionStorage.setItem('profile-test-seeded','1')}},{s:session(),key:process.env.MEMORIES_AUTH_STORAGE_KEY||'sb-eqzwolwhecotwiphmjrd-auth-token'});
  await ctx.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));
  const mockRoute=async r=>{
   const req=r.request(),url=new URL(req.url());if(url.origin===new URL(base).origin){if(!url.pathname.startsWith('/__mock_supabase/'))return r.continue();url.pathname=url.pathname.slice('/__mock_supabase'.length);}
   // Explicit cross-origin fixture headers: WebKit applies CORS even to intercepted requests.
   const cors={'access-control-allow-origin':new URL(base).origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET, POST, PUT, PATCH, DELETE, OPTIONS','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization, apikey, content-type, x-client-info, x-supabase-api-version, range, prefer','access-control-expose-headers':'content-range'};
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors,body:''});
   let i=0;try{i=ids.indexOf(JSON.parse(Buffer.from((req.headers().authorization||'').split('.')[1],'base64url').toString()).sub);if(i<0)i=0}catch{}
   const op=url.pathname.split('/').pop();let body={};try{body=req.postDataJSON()||{}}catch{}
   let data=[],status=200;
   if(url.pathname.endsWith('/token')){if(state.loginFail){status=400;data={error_code:'invalid_credentials',message:'Invalid login credentials'}}else data={...session(),user:session().user};}
   else if(url.pathname.endsWith('/user')&&req.method()==='PUT'){status=state.passwordFail?500:200;data=state.passwordFail?{message:'Unavailable'}:{user:session().user};}
   else if(url.pathname.endsWith('/logout')){status=state.logoutFail?500:204;data={message:'Try again'};}
   else if(op==='me'){if(state.meFail){status=500;data={message:'Unavailable'}}else data={...state.users[i],profile_score:40,profile_complete:true,is_host:false,role:'member',phone_verified:verified,email_verified:verified};}
   else if(op==='my_team_access')data={is_super:false,cities:[]};
   else if(op==='save_my_profile'){
    state.saves.push(body);if(state.delay)await new Promise(r=>setTimeout(r,state.delay));
    if(state.saveFail){status=400;data={message:'Save unavailable',code:'P0001'}}else{Object.assign(state.users[i],body.p_public);Object.assign(state.private[i],body.p_private);data=null}
   }
   else if(url.pathname.includes('/storage/v1/object/avatars/')){if(req.method()==='DELETE'){state.removes++;data={}}else if(req.method()==='POST'){state.uploads++;status=state.photoFail?500:200;data=state.photoFail?{message:'Upload failed'}:{Key:'test-avatar'}}else return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8ioAAAAASUVORK5CYII=','base64')});}
   else if(url.pathname.endsWith('/storage/v1/object/avatars')&&req.method()==='DELETE'){state.removes++;data=[];}
   else if(op==='cities')data=state.cities ?? [{slug:'jaipur',name:'Jaipur',is_live:true},{slug:'bhilwara',name:'Bhilwara',is_live:true},{slug:'udaipur',name:'Udaipur',is_live:false}];
   else if(op==='custom_plans'){
     const ref=url.searchParams.get('plan_ref');data=ref?.startsWith('eq.')?state.plans.filter(p=>p.plan_ref===ref.slice(3)):ref?.startsWith('in.(')?state.plans.filter(p=>ref.slice(4,-1).split(',').map(v=>v.replace(/^"|"$/g,'')).includes(p.plan_ref)):state.plans;
     if(url.searchParams.has('city_slug')) data=data.filter(p=>'eq.'+p.city_slug===url.searchParams.get('city_slug'));
     if(url.searchParams.get('is_active')==='eq.true') data=data.filter(p=>p.is_active);
     if(url.searchParams.get('host_id')==='not.is.null') data=data.filter(p=>p.host_id != null);
     if(url.searchParams.has('offset')) {
       const start = Number(url.searchParams.get('offset'));
       data = data.slice(start, start + Number(url.searchParams.get('limit')));
     }
     if(state.memoryFail){status=500;data={message:'Memory unavailable'}}
   }
   else if(op==='photo_diaries'){data=state.plans.map(p=>({...p,photos:p.plan_ref==='memory-801'?2:0,cover:p.image_url,first_at:p.starts_at,last_at:p.ends_at}));
     const offset = Number(url.searchParams.get('offset'));
     if(url.searchParams.has('limit')) data=data.slice(offset,offset+Number(url.searchParams.get('limit')));
   }
   else if(op==='event_photos')data=state.photos.filter(p=>p.plan_ref===url.searchParams.get('plan_ref')?.replace(/^eq\./,''));
   else if(op==='public_hosts')data=state.publicHosts??[];
   else if(op==='featured_reviews')data=state.featuredReviews??[];
   else if(op==='plan_reviews')data=state.notes;
   else if(op==='plan_review_summary')data=state.summary;
   else if(op==='host_profiles')data=[{id:17,name:'Riya',bio:'Your friendly host',photo_url:null}];
   else if(op==='plan_reconfirmed'){state.permissionReads++;status=state.canEdit?200:403;data=state.canEdit?[]:{message:'Team or host only'};}
   else if(op==='plan_requests')data=[{id:1,user_id:uid[i],plan_ref:state.bookingPlan,status:state.bookingStatus,party_size:1,checked_in_at:state.bookingStatus==='attended'?new Date(now-2*86400000).toISOString():null,created_at:new Date(now-3*86400000).toISOString(),decided_at:null,paid_at:state.bookingPaid?new Date(now-3*86400000).toISOString():null,refund_status:state.bookingRefund}];
   else if(op==='host_reviews'){status=state.ownReviewFail?500:200;data=state.ownReviewFail?{message:'Review unavailable'}:state.ownReview?[state.ownReview]:[];}
   else if(op==='submit_review'){
     state.reviewWrites.push(body);await new Promise(r=>setTimeout(r,200));status=state.reviewFail?400:200;
     if(!state.reviewFail)state.ownReview={rating:body.p_rating,comment:body.p_comment,tags:body.p_tags};
     data=state.reviewFail?{message:'Could not save review'}:null;
   }
   else if(op==='users'){
    if(req.method()==='PATCH'){
     if((body.avatar_url&&state.photoLinkedFail)||(!body.avatar_url&&state.questFail)){status=400;data={message:'Update failed'}}else{Object.assign(state.users[i],body);data=[{id:uid[i]}]}
    }else if(state.loadFail&&url.searchParams.get('select')?.includes('occupation')){status=500;data={message:'Load unavailable'}}else data=[state.users[i]];
   }
   else if(op==='user_private')data=[state.private[i]];
   else if(op==='my_invites')data={code:'TEST00',joined:0,came:0};
   const accept=req.headers().accept||'';if(accept.includes('vnd.pgrst.object')&&Array.isArray(data))data=data[0]||null;
   return r.fulfill({status,headers:cors,contentType:'application/json',body:status===204?'':JSON.stringify(data)});
  };
  const httpFixture=useHttpMock;
  if(httpFixture)mockHttp=mockRoute;
  await ctx.route('**/*',r=>{
   if(httpFixture&&new URL(r.request().url()).pathname.startsWith('/__mock_supabase/'))return r.continue();
   return mockRoute(r);
  });
  const page=await ctx.newPage();page.on('pageerror',e=>{
   // WebKit emits this specific access-control error for intercepted startup reads
   // when the test immediately navigates from /past/ to the homepage. The actual
   // gallery data and controls are asserted below. Never ignore other page errors.
   const fixtureStartupRead=/^\/?[a-z0-9-]+\.supabase\.co\/rest\/v1\/(?:hidden_templates|cities|custom_plans|rpc\/event_catalog_verification|rpc\/site_cache_version)(?:\?[^ ]*)? due to access control checks\.$/;
   if(process.env.MEMORIES_WEBKIT==='1'&&fixtureStartupRead.test(e.message)){console.warn('WebKit isolated startup fixture:',e.message);return;}
   errors.push(e.message);
  });await page.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));await page.goto(base+'/past/');await expect(page.getByRole('heading',{name:'Past experiences.',level:1})).toBeVisible();if(process.env.MEMORIES_WEBKIT==='1')await page.waitForLoadState('networkidle');
  return{ctx,page,state};
 }
 async function close(f){f.page.removeAllListeners('dialog');f.page.on('dialog',d=>d.accept());if(process.env.MEMORIES_WEBKIT==='1')await f.page.waitForLoadState('networkidle');await f.ctx.close()}
 const save=p=>p.getByRole('button',{name:'Save',exact:true}).click();
 for(const width of (process.env.MEMORIES_WEBKIT==='1'?[393]:[320,393,1366])) await check(`compact past albums ${width}px`,async()=>{
   const f=await fixture({width}),{page:p,state:s}=f;
   s.plans.push({...s.plans[0],city_slug:'bhilwara',plan_ref:'x1022-bhilwara-20261206',title:'Gouransh Is Live',image_url:null});
   await p.goto(base+'/#past-experiences');
   const archive=p.getByRole('region',{name:'Past experiences.'});
   await archive.getByRole('button',{name:'Bhilwara',exact:true}).click();
   const rail=archive.getByRole('region',{name:'Past event photos in Bhilwara'});
   await expect(rail.getByRole('link',{name:/Gouransh Is Live/})).toBeVisible();
   await expect(archive.getByRole('button',{name:'Photo grid',exact:true})).toHaveCount(0);
   expect((await rail.getByRole('link',{name:/Gouransh Is Live/}).boundingBox()).height).toBeLessThanOrEqual(215);
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   if(process.env.GALLERY_SCREENSHOT_DIR) await archive.screenshot({path:path.join(process.env.GALLERY_SCREENSHOT_DIR,`compact-past-${width}.png`)});
   await rail.getByRole('link',{name:/Gouransh Is Live/}).click();
   await expect(p.getByRole('heading',{name:'Gouransh Is Live',exact:true})).toBeVisible();
   const storyboard=p.getByRole('region',{name:'Storyboard',exact:true});
   const booth=p.getByRole('region',{name:'Photo Booth',exact:true});
   const diary=p.getByRole('region',{name:'Photo Diary',exact:true});
   await expect(storyboard).toBeVisible();await expect(booth).toBeVisible();await expect(diary).toBeVisible();
   expect((await storyboard.boundingBox()).height).toBeLessThanOrEqual(245);
   expect((await booth.boundingBox()).height).toBeLessThanOrEqual(245);
   expect((await diary.boundingBox()).height).toBeLessThanOrEqual(245);
   await expect(storyboard.getByRole('button',{name:/Open photo/})).toHaveCount(3);
   await expect(booth.getByRole('button',{name:/Open photo/})).toHaveCount(3);
   await expect(diary.getByRole('button',{name:/Open photo/})).toHaveCount(2);
   const photoLabels=await p.locator('.diary-photo-layout .diary-thumb').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
   expect(photoLabels.length).toBe(8);expect(new Set(photoLabels).size).toBe(8);
   const photoSrcs=await p.locator('.diary-photo-layout .diary-thumb img').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('src')));
   expect(new Set(photoSrcs).size).toBe(8);
   const boothRail=booth.getByRole('region',{name:'Photo booth strip'});
   if(await boothRail.evaluate(el=>el.scrollWidth>el.clientWidth+2)){
   await booth.getByRole('button',{name:'Scroll Photo booth strip right'}).click();
   await expect.poll(()=>boothRail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
   await booth.getByRole('button',{name:'Scroll Photo booth strip left'}).click();
   await expect.poll(()=>boothRail.evaluate(el=>el.scrollLeft)).toBe(0);
   if (width<600 && process.env.MEMORIES_WEBKIT!=='1') {
     await boothRail.scrollIntoViewIfNeeded();
     const b=await boothRail.boundingBox(), cdp=await f.ctx.newCDPSession(p);
     const x=b.x+b.width-25,y=b.y+b.height/2;
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
     for(let n=1;n<=8;n++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-n*18,y}]});await p.waitForTimeout(20);}
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     await expect.poll(()=>boothRail.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
   }
   }
   await expect(p.getByRole('button',{name:'View all photos'})).toBeVisible();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   if(process.env.GALLERY_SCREENSHOT_DIR) await p.locator('.diary-photo-layout').screenshot({path:path.join(process.env.GALLERY_SCREENSHOT_DIR,`compact-album-${width}.png`)});
   await p.getByRole('button',{name:'View all photos'}).click();
   const viewer=p.getByRole('dialog',{name:'Photo viewer'});await expect(viewer).toContainText('1 / 8');await p.keyboard.press('ArrowRight');await expect(viewer).toContainText('2 / 8');await p.keyboard.press('Escape');await expect(viewer).toHaveCount(0);
   await p.reload();await expect(storyboard).toBeVisible();
   await close(f);
 });
 await check('compact past uploaded captions and host controls',async()=>{
   const f=await fixture({logged:true}),{page:p,state:s}=f;
   await p.goto(base+'/past/?diary=memory-801');
   const diary=p.locator('.diary-timeline');
   await expect(p.getByRole('region',{name:'Photo Gallery',exact:true})).toBeVisible();
   await expect(p.getByRole('region',{name:'Storyboard',exact:true})).toHaveCount(0);
   await expect(p.getByRole('region',{name:'Photo Booth',exact:true})).toHaveCount(0);
   await expect(p.locator('.diary-photo-layout .diary-thumb')).toHaveCount(2);
   await diary.getByText('Photo captions and times',{exact:true}).click();
   await expect(diary.getByText('First hello',{exact:true})).toBeVisible();
   await expect(diary.getByRole('button',{name:/Edit caption/})).toHaveCount(0);
   s.canEdit=true; await p.reload();
   await diary.getByText('Photo captions and editing',{exact:true}).click();
   await expect(diary.getByRole('button',{name:'Edit caption for photo 1'})).toBeVisible();
   await expect(diary.getByRole('button',{name:'Remove photo 1'})).toBeVisible();
   await close(f);
 });
 for(const width of [320,393,1366]) await check('landing host introductions '+width,async()=>{
   const f=await fixture({width}),p=f.page,s=f.state;
   const makeHost=(id,name,bio)=>({id,name,bio,city_slug:'bhilwara',photo_url:null,gallery:[],avg_rating:null,reviews:0,events:1,upcoming:0});
   s.publicHosts=[makeHost(142,'Shivang',''),makeHost(191,'Akshita','   '),makeHost(189,'Simran','Here to explore, connect and create.')];
   await p.goto(base+'/');
   await p.locator('.hosts-band').scrollIntoViewIfNeeded();
   const cards=p.locator('.hosts-band .host');
   await expect(cards).toHaveCount(3,{timeout:20000});
   const intro=(name)=>p.getByRole("link",{name:name+", see profile",exact:true}).locator('.host-intro-note');
   await expect(intro('Shivang')).toHaveText('Live music & jamming.');
   await expect(intro('Akshita')).toHaveText('Vision board meetups.');
   await expect(intro('Simran')).toHaveText('Here to explore, connect and create.');
   const sizes=await cards.evaluateAll(els=>els.map(e=>({height:e.getBoundingClientRect().height,overflow:e.scrollWidth-e.clientWidth})));
   expect(sizes.every(x=>x.overflow<=1)).toBe(true);
   expect(Math.max(...sizes.map(x=>x.height))-Math.min(...sizes.map(x=>x.height))).toBeLessThanOrEqual(2);
   if(process.env.GALLERY_SCREENSHOT_DIR)await p.locator('.hosts-band').screenshot({path:path.join(process.env.GALLERY_SCREENSHOT_DIR,'host-intros-'+width+'.png')});
   s.publicHosts[0].bio='My own updated host introduction.';
   await p.reload(); await p.locator('.hosts-band').scrollIntoViewIfNeeded();
   await expect(intro('Shivang')).toHaveText('My own updated host introduction.');
   await close(f);
 });
 for(const width of [320,393,1366]) await check('compact real review slider '+width,async()=>{
   const f=await fixture({width,flex:true}),p=f.page,s=f.state;
   const original=s.plans[0];
   s.featuredReviews=Array.from({length:5},(_,i)=>({plan_ref:i===0?original.plan_ref:'no-matching-photo-'+i,first_name:'Guest '+i,event_title:'Boards & Chai',rating:5,comment:i===0?'A lovely evening. ':('Wonderful meetup and welcoming group. ').repeat(8),created_at:new Date(Date.now()-i*1000).toISOString()}));
   await p.goto(base+'/');await p.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
   await p.waitForTimeout(400);
   await p.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight*0.6));
   await expect(p.locator('.overheard .oh-card')).toHaveCount(5,{timeout:20000});
   await expect(p.locator('.overheard .oh-card').first()).toContainText('Guest 0');
   await expect(p.locator('.overheard .oh-card').first().locator('img')).toHaveCount(1);
   await expect(p.locator('.overheard .oh-card .oh-thumb')).toHaveCount(5);
   await expect(p.locator('.overheard .oh-card').nth(1).locator('img')).toHaveAttribute('alt','Minglos');
   const rail=p.getByRole('region',{name:'Reviews',exact:true});
   await p.mouse.move(0,0);
   await expect.poll(()=>rail.evaluate(el=>el.scrollLeft),{timeout:9000}).toBeGreaterThan(0);
   if(process.env.GALLERY_SCREENSHOT_DIR) await p.locator('.overheard').screenshot({path:path.join(process.env.GALLERY_SCREENSHOT_DIR,'reviews-'+width+'.png')});
   const card=p.locator('.overheard .oh-card').nth(1);
   await card.getByRole('button',{name:'Read full review'}).click();
   await expect(card.getByRole('button',{name:'Show less'})).toBeVisible();
   await card.getByRole('button',{name:'Show less'}).click();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 for (const width of [320, 393, 1366]) {
   await check(`homepage city archive previews, expands, opens series and eight-photo album at ${width}px`, async () => {
     const f = await fixture({width});
     const { page, state } = f;
     const original = state.plans[0];
     for (let i = 0; i < 105; i++) {
       state.plans.push({...original, id:1000+i, plan_ref:`historic-${i}`, title:`Board games ${i}`});
     }
     state.cities=[
       {slug:'jaipur',name:'Jaipur',is_live:true},
       {slug:'ahmedabad',name:'Ahmedabad/Gandhinagar',is_live:true},
       {slug:'gurgaon',name:'Gurgaon',is_live:true},
       {slug:'bhilwara',name:'Bhilwara',is_live:true},
       {slug:'udaipur',name:'Udaipur',is_live:false},
     ];
     for (const city of ['ahmedabad','gurgaon']) {
       state.plans.push({...original,city_slug:city,plan_ref:`boards-${city}`,title:'Boards & Chai'},
         {...original,city_slug:city,plan_ref:`sketch-${city}`,title:'Sketch Walk',event_type:'Sketch Walk'});
     }
     state.plans.push({...original, city_slug:'bhilwara', plan_ref:'x1022-bhilwara-20261206',
       title:'Gouransh Is Live', image_url:null});
     state.plans.push({...original, id:999, is_active:false, plan_ref:'hidden-meetup', title:'Hidden meetup'});
     await page.goto(base + '/#past-experiences');
     const archive = page.getByRole('region', {name:'Past experiences.'});
     const jaipur = archive.getByRole('region', {name:'Jaipur',exact:true});
     await expect(jaipur.locator('time')).toHaveCount(1);
     await expect(archive.getByRole('button',{name:'All cities',exact:true})).toHaveCount(0);
     await expect(archive.getByText('Gouransh Is Live')).toHaveCount(0);
     await jaipur.getByRole('button', {name:'Show all 109 experiences'}).click();
     await expect(jaipur.locator('time')).toHaveCount(109);
     await expect(archive.getByText('Unhosted meetup',{exact:true})).toBeVisible();
     await jaipur.getByRole('button', {name:'Show fewer'}).click();
     expect(await archive.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
     if (process.env.GALLERY_SCREENSHOT_DIR) {
       await archive.screenshot({path:path.join(process.env.GALLERY_SCREENSHOT_DIR, `gallery-${width}.png`)});
     }
     const currentAlbum = jaipur.getByRole('link', {name:/View album/});
     if (await currentAlbum.count())
       await jaipur.getByRole('button',{name:'Next experience'}).click();
     await jaipur.getByRole('button',{name:/View meetup series photos/}).first().click();
     await expect(page.getByRole('dialog',{name:'Photo viewer'})).toContainText('Meetup series photo');
     await page.keyboard.press('Escape');
     await archive.getByRole('button',{name:'Udaipur',exact:true}).click();
     await expect(archive.getByText('No past experiences in this archive yet.')).toBeVisible();
     await expect(archive.getByRole('heading',{name:'Meetup photos from across Minglos'})).toHaveCount(0);
     await expect(archive.getByRole('button',{name:/^View .+ series photos$/})).toHaveCount(0);
     for (const city of ['Ahmedabad/Gandhinagar','Gurgaon']) {
       await archive.getByRole('button',{name:city,exact:true}).click();
       const rail=archive.getByRole('region',{name:`Past event photos in ${city}`});
       await expect(rail.getByRole('button',{name:'Next experience'})).toBeEnabled();
       await expect(rail.locator('time')).toHaveCount(1);
       await rail.locator('button[aria-current=true]').press('ArrowRight');
       await expect(rail.locator('button[aria-current=true]')).toBeFocused();
     }
     await archive.getByRole('button',{name:'Bhilwara',exact:true}).click();
     const bhilwara=archive.getByRole('region',{name:'Past event photos in Bhilwara'});
     await expect(bhilwara.getByRole('button',{name:/^Gouransh Is Live,/})).toBeVisible();
     await expect(bhilwara.locator('time')).toHaveCount(1);
     await expect(archive.getByRole('link',{name:/Goransh Live · Open diary/})).toHaveCount(0);
     await expect(archive.getByRole('button',{name:/^View .+ series photos$/})).toHaveCount(0);
     await expect(archive.getByRole('region',{name:'Jaipur',exact:true})).toHaveCount(0);
     const album = archive.getByRole('link',{name:/Gouransh Is Live/});
     await expect(album).toContainText('8 photos');
     await album.click();
     await expect(page.getByRole('heading',{name:'Gouransh Is Live',exact:true})).toBeVisible();
     const strip = page.locator('.diary-photo-layout .diary-thumb');
     await expect(strip).toHaveCount(8);
     await strip.first().click();
     await expect(page.getByRole('dialog',{name:'Photo viewer'})).toContainText('1 / 8');
     if (width===1366) {
       await page.goto(base+'/past/goransh-live/');
       await expect(page.getByRole('heading',{name:'Gouransh Is Live',exact:true})).toBeVisible();
       await expect(page.locator('.diary-photo-layout .diary-thumb')).toHaveCount(8);
     }
     await close(f);
   });
 }
 if (process.env.PAST_FLEX_WEBGL) await check('homepage Flex Carousel uses event photos, expands and changes city', async () => {
   const f = await fixture({flex:true,width:1440});
   const { page, state } = f;
   state.plans[1] = {...state.plans[1], title:'Sketch Walk', event_type:'Sketch Walk'};
   state.plans.push({...state.plans[0],id:909,plan_ref:'memories-bhilwara-909',title:'Bhilwara meetup',city_slug:'bhilwara'});
   await page.goto(base+'/#past-experiences');
   const archive=page.getByRole('region',{name:'Past experiences.'});
   const jaipur=archive.getByRole('region',{name:'Jaipur',exact:true});
   const carousel=jaipur.getByRole('region',{name:'Past event photos in Jaipur'});
   await expect(carousel.locator('canvas')).toBeVisible({timeout:20000});
   await expect(jaipur.locator('[data-flex-ready="true"]')).toBeVisible({timeout:20000});
   await jaipur.getByRole('button',{name:'Next experience'}).click();
   await expect(jaipur.locator('strong')).toHaveText('Sketch Walk');
   await carousel.press('ArrowLeft');
   await expect(jaipur.locator('strong')).toHaveText('Boards & Chai');
   const pageScroll = () => page.evaluate(() => window.scrollY);
   const focusCarousel = () => carousel.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
   await focusCarousel();
   await carousel.hover();
   const beforeWheel = await pageScroll();
   await page.mouse.wheel(0, 100);
   await expect.poll(pageScroll).toBeGreaterThan(beforeWheel);
   await expect(jaipur.locator('strong')).toHaveText('Boards & Chai');
   expect(await carousel.evaluate(el=>el.dispatchEvent(
     new WheelEvent('wheel',{deltaX:120,deltaY:90,bubbles:true,cancelable:true})
   ))).toBe(true);
   await focusCarousel();
   const beforeKey = await pageScroll();
   await carousel.press('ArrowDown');
   await expect.poll(pageScroll).toBeGreaterThan(beforeKey);
   await expect(jaipur.locator('strong')).toHaveText('Boards & Chai');
   await focusCarousel();
   await carousel.hover();
   const beforeHorizontal = await pageScroll();
   expect(await carousel.evaluate(el=>[0,1].map(()=>el.dispatchEvent(
     new WheelEvent('wheel',{deltaX:120,bubbles:true,cancelable:true})
   )))).toEqual([false,false]);
   await expect(jaipur.locator('strong')).toHaveText('Sketch Walk');
   expect(await pageScroll()).toBe(beforeHorizontal);
   await carousel.press('Home');
   await expect(jaipur.locator('strong')).toHaveText('Boards & Chai');
   const box=await carousel.boundingBox();
   const y=box.y+box.height/2;
   await page.mouse.click(box.x+box.width/2,y);
   await expect(carousel).toHaveAttribute('data-expanded','true');
   await carousel.press('Escape');
   await expect(carousel).toHaveAttribute('data-expanded','false');
   await expect(jaipur.getByRole('link',{name:/View album/})).toHaveAttribute('href','/past/?diary=memory-801');
   if(process.env.GALLERY_SCREENSHOT_DIR) await archive.screenshot({path:path.join(process.env.GALLERY_SCREENSHOT_DIR,'past-flex-390.png')});
   await archive.getByRole('button',{name:'Bhilwara',exact:true}).click();
   await expect(archive.getByRole('region',{name:'Jaipur',exact:true})).toHaveCount(0);
   await expect(archive.getByRole('region',{name:'Bhilwara',exact:true})).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 await check('homepage phone carousel swipes and opens a photo with WebGL blocked', async () => {
   const f=await fixture({flex:true,width:390});
   const {page,state,ctx}=f;
   state.plans[1]={...state.plans[1],title:'Sketch Walk',event_type:'Sketch Walk'};
   await ctx.addInitScript(()=>{
     const get=HTMLCanvasElement.prototype.getContext;
     HTMLCanvasElement.prototype.getContext=function(kind,...options){
       return kind.startsWith('webgl') ? null : get.call(this,kind,...options);
     };
   });
   await page.goto(base+'/#past-experiences');
   const archive=page.getByRole('region',{name:'Past experiences.'});
   const carousel=archive.getByRole('region',{name:'Past event photos in Jaipur'});
   await expect(carousel).toHaveAttribute('data-phone-carousel','true');
   await expect(carousel.locator('canvas')).toHaveCount(0);
   const first=carousel.getByRole('button',{name:/^Boards & Chai,/}).first();
   const second=carousel.getByRole('button',{name:/^Sketch Walk,/});
   await first.scrollIntoViewIfNeeded();
   const box=await first.boundingBox();
   const y=Math.round(box.y+box.height/2), x=Math.round(box.x+box.width/2+66);
   await page.touchscreen.tap(box.x+box.width/2,y);
   await expect(first).toHaveAttribute('aria-expanded','true');
   const cdp=await ctx.newCDPSession(page);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   for(let step=1;step<=10;step++){
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-step*23,y}]});
     await page.waitForTimeout(27);
   }
   await page.waitForTimeout(110);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await expect(second).toHaveAttribute('aria-current','true');
   await expect(first).toHaveAttribute('aria-expanded','false');
   await expect(carousel.getByRole('button',{name:/View meetup series photos for Sketch Walk/})).toBeVisible();
   await carousel.getByRole('button',{name:'Previous experience'}).click();
   await expect(first).toHaveAttribute('aria-current','true');
   await expect(carousel.getByRole('link',{name:/View album/})).toBeVisible();
   await close(f);
 });
 if (process.env.PAST_FLEX_WEBGL) await check('homepage phone uses the Flex lens over the native touch rail', async () => {
   const f=await fixture({flex:true,width:390});
   const {page,state,ctx}=f;
   state.plans[1]={...state.plans[1],title:'Sketch Walk',event_type:'Sketch Walk'};
   await page.goto(base+'/#past-experiences');
   const carousel=page.getByRole('region',{name:'Past event photos in Jaipur'});
   const lens=carousel.locator('[data-phone-lens="true"] .flex-carousel');
   await expect(lens.locator('canvas')).toBeVisible({timeout:20000});
   const current=carousel.locator('button[aria-current="true"]');
   const box=await current.boundingBox();
   const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height/2);
   await page.touchscreen.tap(x,y);
   await expect(lens).toHaveAttribute('data-expanded','true');
   await expect.poll(()=>lens.evaluate(el=>Number(el.style.getPropertyValue('--flex-carousel-lift')))).toBeGreaterThan(1.08);
   await expect(current.locator('img')).toHaveCSS('visibility','hidden');
   const cdp=await ctx.newCDPSession(page);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+64,y}]});
   for(let i=1;i<=10;i++) {
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+64-i*23,y}]});
     await page.waitForTimeout(27);
   }
   await page.waitForTimeout(110);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await expect(current).toHaveAccessibleName(/Sketch Walk/);
   await expect(lens).toHaveAttribute('data-expanded','false');
   await close(f);
 });
 await check('homepage archive starts in the visitor’s saved navbar city', async () => {
   const f = await fixture();
   await f.page.evaluate(() => localStorage.setItem('mt-city', JSON.stringify('bhilwara')));
   await f.page.goto(base + '/#past-experiences');
   const archive = f.page.getByRole('region', {name:'Past experiences.'});
   await expect(archive.getByRole('button',{name:'Bhilwara',exact:true})).toHaveAttribute('aria-pressed','true');
   await expect(archive.getByRole('region',{name:'Bhilwara',exact:true})).toBeVisible();
   await expect(archive.getByRole('region',{name:'Jaipur',exact:true})).toHaveCount(0);
   await close(f);
 });
 await check('homepage archive retries failed requests', async () => {
   const f = await fixture();
   f.state.memoryFail = true;
   await f.page.goto(base + '/#past-experiences');
   const archive = f.page.getByRole('region', {name:'Past experiences.'});
   await expect(archive.getByRole('alert')).toBeVisible();
   f.state.memoryFail = false;
   await archive.getByRole('button',{name:'Retry'}).click();
   await expect(archive.locator('time')).toHaveCount(1);
   await close(f);
 });
 await check('past archive includes hostless and photo-less listings but excludes future, declined and QA events',async()=>{const f=await fixture(),{page:p,state:s}=f;s.plans.push({...s.plans[0],id:999,plan_ref:'qa-999',title:'QA TEST ONLY internal'});await p.reload();await expect(p.locator('.diary-card')).toHaveCount(4);for(const id of ['801','802','805','899']) await expect(p.locator('.diary-card[href*="memory-'+id+'"]')).toBeVisible();for(const id of ['803','804']) await expect(p.locator('.diary-card[href*="memory-'+id+'"]')).toHaveCount(0);await expect(p.locator('.diary-card[href*="qa-999"]')).toHaveCount(0);await p.goto(base+'/past/?diary=memory-899');await expect(p.getByRole('heading',{name:'Unhosted meetup',exact:true})).toBeVisible();await expect(p.getByText('No event photos have been shared yet.')).toBeVisible();await p.goto(base+'/#past-experiences');const archive=p.getByRole('region',{name:'Past experiences.'});await expect(archive.getByRole('button',{name:/Unhosted meetup,/})).toBeVisible();await close(f)});
 await check('hosted diary, correct full rating total, next meetup and host CTA',async()=>{const f=await fixture(),p=f.page;await p.locator('.diary-card[href*="memory-801"]').click();await expect(p.getByRole('heading',{name:'Boards & Chai',exact:true})).toBeVisible();await expect(p.getByRole('link',{name:'Riya',exact:true})).toHaveAttribute('href',prefix+'/host-profile/?id=17');await expect(p.locator('.diary-rating')).toContainText('4.2');await expect(p.locator('.diary-rating')).toContainText('55 reviews');await expect(p.locator('.diary-reviews')).not.toContainText('Invalid rating');await expect(p.getByRole('link',{name:'View the next meetup',exact:true})).toHaveAttribute('href',prefix+'/event/?id=memory-804');await expect(p.getByRole('link',{name:'Host one too',exact:true})).toHaveAttribute('href',prefix+'/host/');expect(f.state.reviewWrites).toHaveLength(0);await close(f)});
 await check('lightbox next, previous, Escape and broken-photo fallback',async()=>{const f=await fixture(),p=f.page;await p.goto(base+'/past/?diary=memory-801');await p.getByRole('region',{name:'Photo Gallery',exact:true}).getByRole('button',{name:/^Open photo/}).first().click();await expect(p.getByRole('dialog',{name:'Photo viewer'})).toBeVisible();await expect(p.locator('.lightbox figcaption')).toContainText('1 / 2');await p.keyboard.press('ArrowRight');await expect(p.locator('.lightbox figcaption')).toContainText('2 / 2');await p.getByRole('button',{name:'Previous photo',exact:true}).click();await expect(p.locator('.lightbox figcaption')).toContainText('1 / 2');await p.keyboard.press('Escape');await expect(p.getByRole('dialog',{name:'Photo viewer'})).toHaveCount(0);await p.route('**/qa-images/p1.svg',r=>r.fulfill({status:404,body:'Missing'}));await p.reload();await expect(p.getByText('Photo unavailable',{exact:true}).first()).toBeVisible();await p.getByRole('region',{name:'Photo Gallery',exact:true}).getByRole('button',{name:/^Open photo/}).first().click();await expect(p.getByRole('button',{name:'Retry photo',exact:true})).toBeVisible();await close(f)});
 await check('memory errors show Retry instead of a fake empty state',async()=>{const f=await fixture(),{page:p,state:s}=f;s.memoryFail=true;await p.reload();await expect(p.getByRole('button',{name:'Retry',exact:true})).toBeVisible();s.memoryFail=false;await p.getByRole('button',{name:'Retry',exact:true}).click();await expect(p.locator('.diary-card')).toHaveCount(4);await close(f)});
 await check('future and declined diary URLs are not rendered as completed memories',async()=>{const f=await fixture(),p=f.page;for(const ref of['memory-803','memory-804']){await p.goto(base+'/past/?diary='+ref);await expect(p.getByRole('heading',{name:'Memory not available',exact:true})).toBeVisible()}await close(f)});
 await check('assigned host details render; regular attendees do not receive photo edit controls',async()=>{const f=await fixture({logged:true}),p=f.page;await p.goto(base+'/past/?diary=memory-802');await expect(p.getByRole('link',{name:'Riya',exact:true})).toHaveAttribute('href',prefix+'/host-profile/?id=17');await expect(p.getByRole('button',{name:'📸 Add more photos',exact:true})).toHaveCount(0);expect(f.state.permissionReads).toBeGreaterThan(0);expect(f.state.reviewWrites).toHaveLength(0);await close(f)});
 await check('host-less upcoming event remains bookable with an honest host placeholder',async()=>{const f=await fixture({logged:true}),p=f.page;await p.goto(base+'/event/?id=memory-804');await expect(p.locator('.host-tba')).toContainText('Host not confirmed yet');await expect(p.locator('#book')).toBeVisible();await expect(p.locator('#book')).not.toContainText('Host required');await close(f)});
 for (const width of [390,1366]) await check('Explore uses navbar city only at '+width+'px',async()=>{
   const f=await fixture({width}),{page:p,state:s}=f;
   s.plans.push({...s.plans[3],id:806,plan_ref:'memory-806',city_slug:'bhilwara',title:'Bhilwara meetup'});
   await p.evaluate(()=>localStorage.setItem('mt-city',JSON.stringify('jaipur')));
   await p.goto(base+'/events/');await expect(p.locator('.city-btn')).toHaveAccessibleName('Jaipur');
   await expect(p.locator('.x-city')).toHaveCount(0);
   await expect(p.getByText('Bhilwara meetup',{exact:true})).toHaveCount(0);
   await p.locator('.city-btn').click();await p.getByRole('dialog',{name:'Choose your city'}).getByRole('button',{name:/Bhilwara/}).click();
   await expect(p.locator('.city-btn')).toHaveAccessibleName('Bhilwara');await expect(p.getByText('Bhilwara meetup',{exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Filters',exact:true}).click();await expect(p.getByRole('dialog',{name:'Filters'})).toBeVisible();
   await close(f);
 });
 await check('review failure keeps draft, retry saves once, refresh retains it, Cancel restores saved text',async()=>{const f=await fixture({logged:true}),{page:p,state:s}=f;await p.goto(base+'/saved/');await p.getByRole('radio',{name:'4 stars',exact:true}).click();await expect(p.locator('.past a[href*="/ticket/"]')).toHaveCount(0);await p.getByLabel('Your review',{exact:true}).fill('A good evening');s.reviewFail=true;await p.getByRole('button',{name:'Send review',exact:true}).click();await expect(p.getByRole('alert').filter({hasText:'Could not save review'})).toBeVisible();await expect(p.getByLabel('Your review')).toHaveValue('A good evening');s.reviewFail=false;await p.getByRole('button',{name:'Send review',exact:true}).dblclick();await expect(p.locator('.rate-done')).toContainText('A good evening');expect(s.reviewWrites).toHaveLength(2);await p.reload();await expect(p.locator('.rate-done')).toContainText('A good evening');await p.locator('.rate-done').getByRole('button',{name:'Edit',exact:true}).click();await p.getByLabel('Your review').fill('Unsaved edit');await p.getByRole('button',{name:'Cancel',exact:true}).click();await expect(p.locator('.rate-done')).toContainText('A good evening');await expect(p.locator('.rate-done')).not.toContainText('Unsaved edit');await close(f)});
 for (const width of [390,1366]) await check('confirmed paid booking without check-in can review in past plans and pass at '+width+'px',async()=>{
   const f=await fixture({logged:true,width}),{page:p,state:s}=f;s.bookingStatus='approved';
   await p.goto(base+'/saved/');await p.getByRole('radio',{name:'5 stars',exact:true}).click();
   await p.getByLabel('Your review').fill('Booked and reviewed');await p.getByRole('button',{name:'Send review',exact:true}).click();
   await expect(p.locator('.rate-done')).toContainText('Booked and reviewed');
   await expect(p.locator('.past a[href*="/ticket/"]')).toHaveCount(0);await p.goto(base+'/ticket/?id='+s.bookingPlan);
   await expect(p.locator('.rate-done')).toContainText('Booked and reviewed');
   await p.locator('.rate-done').getByRole('button',{name:'Edit'}).click();
   await p.getByRole('radio',{name:'4 stars',exact:true}).click();
   await p.getByRole('button',{name:'Save rating'}).click();
   await expect(p.locator('.rate-done').getByRole('radio',{name:'Change to 4 stars'})).toHaveAttribute('aria-checked','true');
   expect(s.reviewWrites).toHaveLength(2);
   if(process.env.REVIEW_SCREENSHOTS){fs.mkdirSync(process.env.REVIEW_SCREENSHOTS,{recursive:true});await p.locator('.rate-done').screenshot({path:path.join(process.env.REVIEW_SCREENSHOTS,'pass-review-'+width+'.png')});}
   await close(f);
 });
 await check('unpaid or cancelled past booking does not expose review; future event does not expose review',async()=>{
   const f=await fixture({logged:true}),{page:p,state:s}=f;s.bookingStatus='approved';s.bookingPaid=false;
   await p.goto(base+'/saved/');await expect(p.getByText('Past plans',{exact:true})).toBeVisible();await expect(p.getByRole('radio',{name:'5 stars',exact:true})).toHaveCount(0);
   s.bookingPaid=true;s.bookingPlan='memory-804';await p.reload();await expect(p.getByText('Coming up',{exact:true})).toBeVisible();await expect(p.getByRole('link',{name:/View pass/})).toBeVisible();await expect(p.getByRole('radio',{name:'5 stars',exact:true})).toHaveCount(0);
   s.bookingPlan='memory-801';s.bookingStatus='cancelled';await p.reload();await expect(p.getByText('No upcoming plans',{exact:true})).toBeVisible();await expect(p.getByRole('radio',{name:'5 stars',exact:true})).toHaveCount(0);
   expect(s.reviewWrites).toHaveLength(0);await close(f);
 });
 await check('free confirmed inactive past event remains reviewable without restoring discovery listing',async()=>{
   const f=await fixture({logged:true}),{page:p,state:s}=f;s.bookingStatus='approved';s.bookingPaid=false;
   Object.assign(s.plans[0],{is_active:false,price:0,price_type:'free'});
   await p.goto(base+'/saved/');await expect(p.getByRole('radio',{name:'5 stars',exact:true})).toBeVisible();
   await expect(p.locator('.past a[href*="/ticket/"]')).toHaveCount(0);await p.goto(base+'/ticket/?id='+s.bookingPlan);await expect(p.getByRole('radio',{name:'5 stars',exact:true})).toBeVisible();
   await close(f);
 });
 await check('review loading failure blocks accidental overwrite and offers retry',async()=>{const f=await fixture({logged:true}),{page:p,state:s}=f;s.ownReviewFail=true;await p.goto(base+'/saved/');await expect(p.getByRole('button',{name:'Retry',exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'Send review',exact:true})).toHaveCount(0);s.ownReviewFail=false;await p.getByRole('button',{name:'Retry',exact:true}).click();await expect(p.getByRole('radio',{name:'5 stars',exact:true})).toBeVisible();await close(f)});
 await check('320px and desktop memory layouts do not overflow',async()=>{for(const width of[320,1366]){const f=await fixture({width}),p=f.page;await p.goto(base+'/past/?diary=memory-801');await expect(p.locator('.diary-rating')).toBeVisible();expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);await close(f)}});
 expect(errors).toEqual([]);console.log(`${passed} memory/review browser scenarios passed; no real reviews or photos changed`);await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});
