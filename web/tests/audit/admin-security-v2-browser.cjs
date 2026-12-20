// Browser regression against a production build. HTTP and WebSocket backends are isolated mocks.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),ts=require('typescript');
const {chromium,webkit,expect}=require('@playwright/test');
const base='http://127.0.0.1:3135',root=path.resolve(__dirname,'../..');
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const uid=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
function session(i=0){const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:ids[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'isolated-test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:ids[i],aud:'authenticated',role:'authenticated',email:`test${i}@example.invalid`,user_metadata:{},app_metadata:{provider:'email'},created_at:new Date().toISOString()}}}
const user=i=>({id:uid[i],display_name:i?'New Account':'Asha',avatar_url:null,bio:'I like meeting new people and playing games.',city_slug:'jaipur',occupation:'Developer',three_words:[],prompt_q:null,prompt_a:null});
const pri=i=>({user_id:uid[i],full_name:i?'Other person':'Asha Test',date_of_birth:'1998-02-15',gender:'woman',phone:i?'+919123456789':'+919876543210',email:`test${i}@example.invalid`,instagram_url:null,linkedin_url:null,heard_from:null,accepted_rules_at:null});
let passed=0;async function check(name,fn){if(process.env.PROFILE_FILTER&&!new RegExp(process.env.PROFILE_FILTER).test(name))return;await fn();passed++;console.log('PASS',name)}
(async()=>{
 const server=http.createServer((req,res)=>{let name=new URL(req.url,base).pathname;if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'out','.'+decodeURIComponent(name));if(!file.startsWith(path.join(root,'out')+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Missing':path.extname(file)==='.html'?d.toString().replace('; upgrade-insecure-requests',''):d)})});await new Promise(r=>server.listen(3135,'127.0.0.1',r));
 const c=process.env.HOST_WEBKIT?null:(await import(process.env.CHROMIUM_MODULE)).default;const browser=process.env.HOST_WEBKIT?await webkit.launch():await chromium.launch({executablePath:await c.executablePath(),args:c.args});const errors=[];
 async function fixture({logged=true,verified=false,width=390,height=844,role="main",loadFail=false,meFail=false,inboxUnlocked=false,applicationAlert=false,ownsHost=false,initial="/admin/?tab=requests"}={}){
  const state={users:[user(0),user(1)],private:[pri(0),pri(1)],saves:[],saveFail:false,delay:0,logoutFail:false,loadFail,meFail,photoFail:false,photoLinkedFail:false,uploads:0,removes:0,questFail:false,loginFail:false,passwordFail:false,memoryFail:false,reviewFail:false,ownReviewFail:false,reviewWrites:[],ownReview:null,permissionReads:0,canEdit:false};
  state.role=role;state.applicationAlert=applicationAlert;state.locked=!inboxUnlocked;state.inboxCalls=0;state.securityFail=false;state.adminCalls=0;state.expires=Date.now()+1800000;state.requestsFail=false;state.eventsFail=false;state.extraFail=false;state.updateFail=false;state.updates=[];state.saves=[];state.submits=[];
  const now=Date.now();
  const plan=(id,offset,host=null)=>({id,plan_ref:`memory-${id}`,title:'Boards & Chai',city_slug:'jaipur',category:'other',status:'approved',is_active:true,deleted_at:null,created_by:uid[1],host_id:host,starts_on:new Date(now+offset).toISOString().slice(0,10),starts_at:new Date(now+offset).toISOString(),ends_at:new Date(now+offset+7200000).toISOString(),time_label:'5 PM',end_label:'7 PM',booking_closes_at:new Date(now+offset-3600000).toISOString(),price:199,price_type:'reservation',seats:12,area:'City café',blurb:'A friendly meetup for people coming solo.',steps:['Meet','Play'],tags:['Hosted'],image_url:`/qa-images/photo-${id}.svg`,event_type:'Boards & Chai'});
  state.plans=[plan(801,-2*86400000),plan(802,-3*86400000,17),{...plan(803,-4*86400000),status:'declined'},plan(804,3*86400000),{...plan(805,-2*86400000),image_url:'/images/events/Boards/cover.webp'}];
  state.adminEvents=[{...state.plans[3],title:'Future meetup',category:'food',status:'draft',display_status:'draft',confirmed:0,pending:1,waitlisted:0,host_name:null,pending_req:null,updated_at:new Date().toISOString(),steps:[],tags:[]}];
  state.seats=[{request_id:91,plan_ref:'memory-804',plan_date:new Date(now+3*86400000).toISOString().slice(0,10),city_slug:'jaipur',display_name:'Test Guest',full_name:'Test Guest',status:'pending',party_size:1,profile_score:80,requested_at:new Date().toISOString(),paid_at:null,paid_amount:null,phone:null}];
  state.photos=[{id:1,plan_ref:'memory-801',url:'/qa-images/p1.svg',taken_at:new Date(now-2*86400000).toISOString(),caption:'First hello'},{id:2,plan_ref:'memory-801',url:'/qa-images/p2.svg',taken_at:new Date(now-2*86400000+600000).toISOString(),caption:'Games together'}];
  state.notes=[{rating:'5',comment:'A lovely evening',first_name:'Asha'},{rating:4,comment:'Good company',first_name:'Bilal'},{rating:99,comment:'Invalid rating',first_name:'Invalid'}];
  state.summary={avg_rating:4.2,rating_count:55,review_count:55};
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});await ctx.routeWebSocket('**/*',s=>s.close());
  if(logged)await ctx.addInitScript(s=>{if(!sessionStorage.getItem('profile-test-seeded')){localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s));sessionStorage.setItem('profile-test-seeded','1')}},session());
  await ctx.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));
  await ctx.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());if(req.url().startsWith(base))return r.continue();
   let i=0;try{i=ids.indexOf(JSON.parse(Buffer.from((req.headers().authorization||'').split('.')[1],'base64url').toString()).sub);if(i<0)i=0}catch{}
   const op=url.pathname.split('/').pop();let body={};try{body=req.postDataJSON()||{}}catch{}
   let data=[],status=200;
   if(url.pathname.endsWith('/token')){if(state.loginFail){status=400;data={error_code:'invalid_credentials',message:'Invalid login credentials'}}else data={...session(),user:session().user};}
   else if(url.pathname.endsWith('/user')&&req.method()==='PUT'){status=state.passwordFail?500:200;data=state.passwordFail?{message:'Unavailable'}:{user:session().user};}
   else if(url.pathname.endsWith('/logout')){status=state.logoutFail?500:204;data={message:'Try again'};}
   else if(op==='me'){if(state.meFail){status=500;data={message:'Unavailable'}}else data={...state.users[i],profile_score:40,profile_complete:true,is_host:false,role:'member',phone_verified:verified,email_verified:verified};}
   else if(op==='admin_security_status'){status=state.securityFail?503:200;data=state.securityFail?{message:'Offline'}:[{eligible:state.role!=='member',unlocked:!state.locked,enforced:true,expires_at:new Date(state.expires).toISOString(),recent:true}];}
   else if(op==='admin_security_sessions'||op==='admin_security_history')data=[];
   else if(url.pathname.endsWith('/user')&&req.method()==='GET')data={...session().user,factors:[{id:'test-factor',factor_type:'totp',status:'verified',friendly_name:'Test authenticator'}]};
   else if(op==='my_host')data=ownsHost?{id:17,status:'active'}:null;
   else if(op==='my_team_access')data=state.role==='member'?null:{is_super:state.role==='main',cities:state.role==='city'?['jaipur']:[]};
   else if(op==='admin_notifications'&&state.applicationAlert){
    const notice={id:218,kind:'team_host_application',title:'New host application',body:'A host application is ready to review in the Admin desk.',link:'/admin/?tab=hosts&inbox=1',read_at:null,created_at:new Date(now).toISOString()};
    if(req.method()==='HEAD')return r.fulfill({status:200,headers:{'content-range':'0-0/1'}});
    data=[notice];
   }
   else if(op==='admin_mobile_inbox'){
    state.inboxCalls++;
    if(state.role==='member'){status=403;data={message:'Admin access required',code:'42501'};}
    else {const queue=count=>({count,oldest_at:state.locked?null:new Date(now-7200000).toISOString()});
      data={unlocked:!state.locked,seats:queue(3),hosts:queue(2),...(state.role==='main'?{approvals:queue(1),members:queue(4)}:{})};}
   }
   else if(op==='admin_approvals_page')data={items:[],total:0,counts:{waiting_for_me:1},kinds:{},all_count:0,focus:null};
   else if(op==='admin_user_directory')data={rows:[],total:0};
   else if(op==='admin_dashboard'){state.adminCalls++;data={approvals:{waiting_for_me:0}};}
   else if(op==='admin_seat_requests_page'){state.adminCalls++;status=state.requestsFail?500:200;data=state.requestsFail?{message:'Offline'}:{items:state.seats,total:state.seats.length,expired_items:[],expired_total:0,requested_seats:state.seats.reduce((n,x)=>n+x.party_size,0),confirmed_seats:0,counts:{pending:state.seats.length},all_count:state.seats.length,events:[]};}
   else if(op==='admin_all_requests'){status=state.requestsFail?500:200;data=state.requestsFail?{message:'Offline'}:state.seats;}
   else if(op==='admin_events'){status=state.eventsFail?500:200;data=state.eventsFail?{message:'Offline'}:state.adminEvents;}
   else if(op==='admin_hosts')data=[];
   else if(op==='event_extras'){status=state.extraFail?500:200;data=state.extraFail?{message:'Offline'}:(body.p_ids||[]).map(id=>({id,event_type:'Boards & Chai',image_url:'/qa-images/p1.svg',maps_url:'https://maps.google.com/maps?q=Jaipur',address:'Saved private address',landmark:'Clock tower',meeting_point:'Front door',is_active:true}));}
   else if(op==='admin_save_event_draft'){state.saves.push(body);await new Promise(r=>setTimeout(r,300));data=804;}
   else if(op==='admin_submit_request'){state.submits.push(body);data='REQ-TEST';}
   else if(op==='save_my_profile'){
    state.saves.push(body);if(state.delay)await new Promise(r=>setTimeout(r,state.delay));
    if(state.saveFail){status=400;data={message:'Save unavailable',code:'P0001'}}else{Object.assign(state.users[i],body.p_public);Object.assign(state.private[i],body.p_private);data=null}
   }
   else if(url.pathname.includes('/storage/v1/object/avatars/')){if(req.method()==='DELETE'){state.removes++;data={}}else if(req.method()==='POST'){state.uploads++;status=state.photoFail?500:200;data=state.photoFail?{message:'Upload failed'}:{Key:'test-avatar'}}else return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8ioAAAAASUVORK5CYII=','base64')});}
   else if(url.pathname.endsWith('/storage/v1/object/avatars')&&req.method()==='DELETE'){state.removes++;data=[];}
   else if(op==='cities')data=[{slug:'jaipur',name:'Jaipur',is_live:true},{slug:'bhilwara',name:'Bhilwara',is_live:true}];
   else if(op==='custom_plans'){
     const ref=url.searchParams.get('plan_ref')?.replace(/^eq\./,'');data=ref?state.plans.filter(p=>p.plan_ref===ref):state.plans;
     if(state.memoryFail){status=500;data={message:'Memory unavailable'}}
   }
   else if(op==='photo_diaries')data=state.plans.map(p=>({...p,photos:p.plan_ref==='memory-801'?2:0,cover:p.image_url,first_at:p.starts_at,last_at:p.ends_at}));
   else if(op==='event_photos')data=state.photos.filter(p=>p.plan_ref===url.searchParams.get('plan_ref')?.replace(/^eq\./,''));
   else if(op==='plan_reviews')data=state.notes;
   else if(op==='plan_review_summary')data=state.summary;
   else if(op==='host_profiles')data=[{id:17,name:'Riya',bio:'Your friendly host',photo_url:null}];
   else if(op==='plan_reconfirmed'){state.permissionReads++;status=state.canEdit?200:403;data=state.canEdit?[]:{message:'Team or host only'};}
   else if(op==='seat_review_availability')data=[{capacity:12,available_seats:state.availableSeats??12,review_open:true}];
   else if(op==='review_event_seat_request'||op==='admin_approve_seat_request'){
     state.updates.push(body);
     await new Promise(r=>setTimeout(r,300));
     const seat=state.seats.find(row=>row.request_id===body.p_id && row.plan_ref===body.p_ref);
     if(state.updateFail){status=500;data={message:'Unavailable'};}
     else if(!seat || seat.status!==body.p_expected_status || seat.party_size!==body.p_party_size){data={outcome:'stale',available_seats:null};}
     else if(body.p_decision==='keep'){data={outcome:'kept',available_seats:state.availableSeats??12};}
     else{seat.status=body.p_decision==='declined'?'declined':seat.party_size>(state.availableSeats??12)?'waitlisted':'approved';data={outcome:seat.status,available_seats:state.availableSeats??12};}
   }
   else if(op==='plan_requests'&&req.method()==='PATCH'){state.updates.push(body);await new Promise(r=>setTimeout(r,300));status=state.updateFail?500:200;const matches=url.searchParams.get('status')==='eq.'+state.seats[0].status&&url.searchParams.get('party_size')==='eq.'+state.seats[0].party_size;if(!state.updateFail&&matches)state.seats[0].status=body.status;data=state.updateFail?{message:'Unavailable'}:matches?[{id:91}]:[];}
   else if(op==='plan_requests')data=[{id:1,user_id:uid[i],plan_ref:'memory-801',status:'attended',party_size:1,checked_in_at:new Date(now-2*86400000).toISOString(),created_at:new Date(now-3*86400000).toISOString(),decided_at:null,paid_at:new Date(now-3*86400000).toISOString()}];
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
   return r.fulfill({status,contentType:'application/json',body:status===204?'':JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));await page.goto(base+initial);
  return{ctx,page,state};
 }
 async function close(f){f.page.removeAllListeners('dialog');f.page.on('dialog',d=>d.accept());await f.ctx.close()}


 try {
 for(const width of [320,768,1366]) await check('admin MFA gate, retry, unlock and expiry at '+width,async()=>{
 const f=await fixture({width}),p=f.page,s=f.state;
 await expect(p.getByRole('heading',{name:'Unlock admin access'})).toBeVisible();
 await expect(p.getByLabel('Authenticator code')).toBeVisible();
 expect(s.adminCalls).toBe(0);
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 s.securityFail=true;await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(p.getByText('Could not verify admin security.',{exact:false})).toBeVisible();
 s.securityFail=false;s.locked=false;s.expires=Date.now()+15000;
 await p.getByRole('button',{name:'Retry',exact:true}).click();
 await expect(p.getByRole('button',{name:'Admin security',exact:true})).toBeVisible();
 s.expires=Date.now()+1000;await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(p.getByRole('heading',{name:'Unlock admin access'})).toBeVisible({timeout:6000});
 await close(f);
 });
 await check('normal member cannot see admin workspace',async()=>{const f=await fixture({role:'member'});await f.page.waitForTimeout(1500);expect(f.state.adminCalls).toBe(0);await expect(f.page.getByRole('button',{name:'Admin security',exact:true})).toHaveCount(0);await close(f)});
 await check('mobile admin inbox displays scoped counts and opens the pending applications',async()=>{
  const f=await fixture({initial:'/events/',inboxUnlocked:true}),p=f.page;
  const bar=p.getByRole('navigation',{name:'Main (mobile)'});
  await bar.getByRole('link',{name:'Account, 6 items to review'}).click();
  const inbox=p.getByRole('dialog',{name:'Admin inbox'});
  const membersRow=inbox.getByRole('link',{name:/New members today.*4/});
  await expect(membersRow).toBeVisible();
  await expect(membersRow).toHaveCSS('display','grid');
  await expect(membersRow).toHaveCSS('color','rgb(45, 57, 12)');
  expect(await inbox.evaluate(dialog=>dialog.parentElement===document.body)).toBe(true);
  await inbox.getByRole('link',{name:/Host applications.*2/}).click();
  await expect(p.getByLabel('Application status')).toHaveValue('applied');
  await p.goto(base+'/events/');
  await bar.getByRole('link',{name:'Account, 6 items to review'}).click();
  await inbox.getByRole('link',{name:/New members today.*4/}).click();
  await expect(p.getByLabel('Filter by role')).toHaveValue('today');
  await p.goto(base+'/events/');
  await bar.getByRole('link',{name:'Account, 6 items to review'}).click();
  await inbox.getByRole('link',{name:/Approvals.*1/}).click();
  await expect(p.getByRole('tab',{name:/Waiting for me/})).toHaveAttribute('aria-selected','true');
  await close(f);
 });
 await check('mobile city inbox shows assigned-city badges before verification',async()=>{
  const f=await fixture({initial:'/events/',role:'city'}),p=f.page;
  await p.getByRole('navigation',{name:'Main (mobile)'}).getByRole('link',{name:'Account, 5 items to review'}).click();
  const dialog=p.getByRole('dialog',{name:'Admin inbox'});
  await expect(dialog.getByText('Assigned cities')).toBeVisible();
  await expect(dialog.getByRole('link',{name:/Approvals|New members/})).toHaveCount(0);
  await expect(dialog.getByRole('link',{name:'Unlock the Admin desk'})).toHaveAttribute('href','/admin/');
  await expect(dialog.getByRole('link',{name:/Seat requests.*3/})).toBeVisible();
  await expect(dialog.getByRole('link',{name:/Host applications.*2/})).toBeVisible();
  await close(f);
 });
 await check('mobile host application alert appears outside the locked admin inbox',async()=>{
  const f=await fixture({initial:'/events/',applicationAlert:true}),p=f.page;
  const bar=p.getByRole('navigation',{name:'Main (mobile)'});
  await expect(p.getByRole('button',{name:'Your account, 1 unread notification',exact:true})).toBeVisible();
  const popup=p.getByRole('complementary',{name:'Host application pop-up'});
  await expect(popup).toBeVisible();
  await bar.getByRole('link',{name:'Account, 6 items to review',exact:true}).click();
  const dialog=p.getByRole('dialog',{name:'Admin inbox'});
  await expect(dialog.getByRole('link',{name:'Unlock the Admin desk',exact:true})).toBeVisible();
  await expect(dialog.getByRole('link',{name:/Seat requests.*3/})).toBeVisible();
  await expect(dialog.getByRole('link',{name:/Host applications.*2/})).toBeVisible();
  await expect(dialog.getByRole('link',{name:/Approvals.*1/})).toBeVisible();
  await expect(dialog.getByRole('link',{name:/New members today.*4/})).toBeVisible();
  await expect(dialog.getByText(/Oldest waiting/)).toHaveCount(0);
  await expect(dialog.getByRole('complementary',{name:'Host application pop-up'}).getByRole('link',{name:'Review application'})).toHaveAttribute('href','/admin/?tab=hosts&inbox=1');
  await popup.getByRole('button',{name:'Dismiss host application pop-up'}).click();
  await expect(popup).toHaveCount(0);
  await p.reload();
  await expect(p.getByRole('button',{name:'Your account, 1 unread notification',exact:true})).toBeVisible();
  await expect(popup).toHaveCount(0);
  await bar.getByRole('link',{name:'Account, 6 items to review',exact:true}).click();
  await dialog.getByRole('link',{name:/Host applications.*2/}).click();
  await expect(p.getByRole('heading',{name:'Unlock admin access'})).toBeVisible();
  expect(f.state.adminCalls).toBe(0);
  await close(f);
 });
 await check('mobile host application pop-up catches up with the inbox already open',async()=>{
  const f=await fixture({initial:'/events/'}),p=f.page;
  const bar=p.getByRole('navigation',{name:'Main (mobile)'});
  await expect(bar.getByRole('link',{name:'Account, 6 items to review',exact:true})).toHaveAttribute('aria-haspopup','dialog');
  await bar.getByRole('link',{name:'Account, 6 items to review',exact:true}).click();
  const dialog=p.getByRole('dialog',{name:'Admin inbox'});
  await expect(dialog.getByRole('link',{name:'Unlock the Admin desk',exact:true})).toBeVisible();
  f.state.applicationAlert=true;
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(dialog.getByRole('complementary',{name:'Host application pop-up'})).toBeVisible();
  await close(f);
 });
 await check('mobile member keeps the normal Account link and makes no inbox request',async()=>{
  const f=await fixture({initial:'/events/',role:'member'}),p=f.page;
  await expect(p.getByRole('navigation',{name:'Main (mobile)'}).getByRole('link',{name:'Account',exact:true})).toHaveAttribute('href','/profile/');
  expect(f.state.inboxCalls).toBe(0);
  await close(f);
 });
 for(const [width,height] of [[320,568],[390,640],[430,780]]) await check('mobile host logout stays above the navbar at '+width+'px',async()=>{
  const f=await fixture({initial:'/events/',ownsHost:true,width,height}),p=f.page;
  await p.getByRole('button',{name:'Your account',exact:true}).click();
  const menu=p.getByRole('menu',{name:'Your account'});
  await expect(menu.getByRole('menuitem',{name:/Host Dashboard/})).toBeVisible();
  const logout=menu.getByRole('menuitem',{name:'Log out',exact:true});
  await expect(logout).toBeInViewport();
  await expect.poll(()=>logout.evaluate(button=>{
   const box=button.getBoundingClientRect();
   const nav=document.querySelector('nav.tabbar').getBoundingClientRect();
   return box.bottom<=nav.top && button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
  })).toBe(true);
  await logout.click();
  await expect(p.getByRole('link',{name:'Log in or sign up'})).toBeVisible();
  await close(f);
 });
 console.log(passed+' browser checks passed');
 } finally {await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1)});
