// Browser regression against a production build. HTTP and WebSocket backends are isolated mocks.
const fs=require('node:fs'),path=require('node:path'),https=require('node:https'),os=require('node:os'),{execFileSync}=require('node:child_process'),ts=require('typescript');
const {chromium,webkit,expect:baseExpect}=require('@playwright/test');
const expect=baseExpect.configure({timeout:15000});
const base='https://127.0.0.1:3135',root=path.resolve(__dirname,'../..');
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const uid=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
function session(i=0){const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:ids[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'isolated-test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:ids[i],aud:'authenticated',role:'authenticated',email:`test${i}@example.invalid`,user_metadata:{},app_metadata:{provider:'email'},created_at:new Date().toISOString()}}}
const user=i=>({id:uid[i],display_name:i?'New Account':'Asha',avatar_url:null,bio:'I like meeting new people and playing games.',city_slug:'jaipur',occupation:'Developer',three_words:[],prompt_q:null,prompt_a:null});
const pri=i=>({user_id:uid[i],full_name:i?'Other person':'Asha Test',date_of_birth:'1998-02-15',gender:'woman',phone:i?'+919123456789':'+919876543210',email:`test${i}@example.invalid`,instagram_url:null,linkedin_url:null,heard_from:null,accepted_rules_at:null});
let passed=0;async function check(name,fn){if(process.env.PROFILE_FILTER&&!new RegExp(process.env.PROFILE_FILTER).test(name))return;await fn();passed++;console.log('PASS',name)}
(async()=>{
 // Serve the export via HTTPS so its real upgrade-insecure-requests CSP works
 // in WebKit too. The ephemeral local cert is trusted only by this test context.
 const tlsDir=fs.mkdtempSync(path.join(os.tmpdir(),'minglos-admin-qa-'));
 const keyFile=path.join(tlsDir,'key.pem'),certFile=path.join(tlsDir,'cert.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{stdio:'ignore'});
 const options={key:fs.readFileSync(keyFile),cert:fs.readFileSync(certFile)};
 fs.rmSync(tlsDir,{recursive:true,force:true});
 const server=https.createServer(options,(req,res)=>{let name=new URL(req.url,base).pathname;if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'out','.'+decodeURIComponent(name));if(!file.startsWith(path.join(root,'out')+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Missing':d)})});await new Promise(r=>server.listen(3135,'127.0.0.1',r));
 const c=process.env.HOST_WEBKIT||!process.env.CHROMIUM_MODULE?null:(await import(process.env.CHROMIUM_MODULE)).default;const browser=process.env.HOST_WEBKIT?await webkit.launch():await chromium.launch(c?{executablePath:await c.executablePath(),args:c.args}:{executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});const errors=[];
 async function fixture({logged=true,verified=false,width=390,role="main",loadFail=false,meFail=false,initial="/admin/?tab=requests"}={}){
  const state={users:[user(0),user(1)],private:[pri(0),pri(1)],saves:[],saveFail:false,delay:0,logoutFail:false,loadFail,meFail,photoFail:false,photoLinkedFail:false,uploads:0,removes:0,questFail:false,loginFail:false,passwordFail:false,memoryFail:false,reviewFail:false,ownReviewFail:false,reviewWrites:[],ownReview:null,permissionReads:0,canEdit:false};
  state.refreshCount=0;state.unlockNeedsRefresh=false;state.unlockCalls=0;state.revoked=false;state.history=[];state.historyFail=false;state.sessions=[];state.sessionsFail=false;state.recent=true;state.revokes=[];state.factors=[{id:"test-factor",factor_type:"totp",status:"verified",friendly_name:"Primary device",created_at:new Date().toISOString(),updated_at:new Date().toISOString()}];state.deviceCalls=[];state.role=role;state.locked=true;state.securityFail=false;state.adminCalls=0;state.expires=Date.now()+1800000;state.requestsFail=false;state.eventsFail=false;state.extraFail=false;state.updateFail=false;state.updates=[];state.saves=[];state.submits=[];
  const now=Date.now();
  const plan=(id,offset,host=null)=>({id,plan_ref:`memory-${id}`,title:'Boards & Chai',city_slug:'jaipur',category:'other',status:'approved',is_active:true,deleted_at:null,created_by:uid[1],host_id:host,starts_on:new Date(now+offset).toISOString().slice(0,10),starts_at:new Date(now+offset).toISOString(),ends_at:new Date(now+offset+7200000).toISOString(),time_label:'5 PM',end_label:'7 PM',booking_closes_at:new Date(now+offset-3600000).toISOString(),price:199,price_type:'reservation',seats:12,area:'City café',blurb:'A friendly meetup for people coming solo.',steps:['Meet','Play'],tags:['Hosted'],image_url:`/qa-images/photo-${id}.svg`,event_type:'Boards & Chai'});
  state.plans=[plan(801,-2*86400000),plan(802,-3*86400000,17),{...plan(803,-4*86400000),status:'declined'},plan(804,3*86400000),{...plan(805,-2*86400000),image_url:'/images/events/Boards/cover.webp'}];
  state.adminEvents=[{...state.plans[3],title:'Future meetup',category:'food',status:'draft',display_status:'draft',confirmed:0,pending:1,waitlisted:0,host_name:null,pending_req:null,updated_at:new Date().toISOString(),steps:[],tags:[]}];
  state.seats=[{request_id:91,plan_ref:'memory-804',plan_date:new Date(now+3*86400000).toISOString().slice(0,10),city_slug:'jaipur',display_name:'Test Guest',full_name:'Test Guest',status:'pending',party_size:1,profile_score:80,requested_at:new Date().toISOString(),paid_at:null,paid_amount:null,phone:null}];
  state.photos=[{id:1,plan_ref:'memory-801',url:'/qa-images/p1.svg',taken_at:new Date(now-2*86400000).toISOString(),caption:'First hello'},{id:2,plan_ref:'memory-801',url:'/qa-images/p2.svg',taken_at:new Date(now-2*86400000+600000).toISOString(),caption:'Games together'}];
  state.notes=[{rating:'5',comment:'A lovely evening',first_name:'Asha'},{rating:4,comment:'Good company',first_name:'Bilal'},{rating:99,comment:'Invalid rating',first_name:'Invalid'}];
  state.summary={avg_rating:4.2,rating_count:55,review_count:55};
  const ctx=await browser.newContext({viewport:{width,height:844},ignoreHTTPSErrors:true,reducedMotion:'reduce',serviceWorkers:'block'});await ctx.routeWebSocket('**/*',s=>s.close());
  if(logged)await ctx.addInitScript(s=>{if(!sessionStorage.getItem('profile-test-seeded')){localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s));sessionStorage.setItem('profile-test-seeded','1')}},session());
  await ctx.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));
  await ctx.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());if(req.url().startsWith(base))return r.continue();
   // WebKit sends a real CORS preflight even for Playwright-fulfilled RPCs.
   // All external traffic remains intercepted and uses synthetic responses.
   const cors={'access-control-allow-origin':base,'access-control-allow-methods':'GET, POST, PUT, PATCH, DELETE, OPTIONS','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, range, accept-profile, content-profile','access-control-expose-headers':'content-range'};
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors,body:''});
   let i=0;try{i=ids.indexOf(JSON.parse(Buffer.from((req.headers().authorization||'').split('.')[1],'base64url').toString()).sub);if(i<0)i=0}catch{}
   const op=url.pathname.split('/').pop();let body={};try{body=req.postDataJSON()||{}}catch{}
   let data=[],status=200;
   if(url.pathname.endsWith('/token')){if(url.searchParams.get('grant_type')==='refresh_token')state.refreshCount++;if(state.loginFail){status=400;data={error_code:'invalid_credentials',message:'Invalid login credentials'}}else data={...session(),user:session().user};}
   else if(url.pathname.endsWith('/user')&&req.method()==='PUT'){status=state.passwordFail?500:200;data=state.passwordFail?{message:'Unavailable'}:{user:session().user};}
   else if(url.pathname.endsWith('/logout')){status=state.logoutFail?500:204;data={message:'Try again'};}
   else if(op==='me'){if(state.meFail){status=500;data={message:'Unavailable'}}else data={...state.users[i],profile_score:40,profile_complete:true,is_host:false,role:'member',phone_verified:verified,email_verified:verified};}
   else if(op==='admin_security_status'){status=state.securityFail?503:200;data=state.securityFail?{message:'Offline'}:[{eligible:state.role!=='member',unlocked:!state.locked,enforced:true,expires_at:new Date(state.expires).toISOString(),recent:state.recent}];}
   else if(op==='admin_security_sessions'){status=state.sessionsFail?503:200;data=state.sessionsFail?{message:'Unavailable'}:state.sessions;}
   else if(op==='admin_security_revoke'){state.revokes.push(body.p_session_id);state.sessions=state.sessions.filter(s=>s.session_id!==body.p_session_id);data=true;}
   else if(op==='admin_security_history'){status=state.historyFail?503:200;data=state.historyFail?{message:'Unavailable'}:state.history;}
   else if(op==='admin_security_unlock'){state.unlockCalls++;if(state.revoked){status=403;data={code:'42501',message:'Session revoked. Sign in again.'};}else if(state.unlockNeedsRefresh&&!state.refreshCount){status=403;data={code:'42501',message:'Fresh authenticator verification required'};}else{state.locked=false;state.recent=true;state.expires=Date.now()+1800000;data=true;}}
   else if(op==='admin_mfa_begin'||op==='admin_mfa_authorize'){state.deviceCalls.push([op,body]);data=true;}
   else if(url.pathname.endsWith('/factors')&&req.method()==='POST'){
     const f={id:'backup-factor',factor_type:'totp',status:'unverified',friendly_name:body.friendly_name,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
     state.factors.push(f);state.deviceCalls.push(['enroll',body]);data={id:f.id,type:'totp',totp:{qr_code:'<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><path d="M0 0h180v180H0z" fill="white"/></svg>',secret:'SIMULATION',uri:'otpauth://totp/test'}};
   }
   else if(url.pathname.includes('/factors/')&&op==='challenge'){data={id:'challenge-test',type:'totp',expires_at:Math.floor(Date.now()/1000)+120};}
   else if(url.pathname.includes('/factors/')&&op==='verify'){
     const factor=url.pathname.split('/').at(-2);
     state.deviceCalls.push(['verify',factor]);const f=state.factors.find(x=>x.id===factor);
     if(!f||body.code!=='123456'){status=400;data={message:'Wrong code'}}else{f.status='verified';data={...session(),user:{...session().user,factors:state.factors}};}
   }
   else if(url.pathname.includes('/factors/')&&req.method()==='DELETE'){state.factors=state.factors.filter(f=>f.id!==op);state.deviceCalls.push(['remove',op]);data={id:op};}

   else if(url.pathname.endsWith('/user')&&req.method()==='GET')data={...session().user,factors:state.factors};
   else if(op==='my_team_access')data=state.role==='member'?null:{is_super:state.role==='main',cities:state.role==='city'?['jaipur']:[]};
   else if(op==='city_admin_operations')data={pending:123,waitlisted:2,host_applications:18,host_calls:1,check_ins_today:5,checked_in_today:1,upcoming_total:0,upcoming:[],activity:[],escalations:[]};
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
   return r.fulfill({status,headers:cors,contentType:'application/json',body:status===204?'':JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  if(process.env.HOST_WEBKIT)page.on('requestfailed',r=>{if(r.url().includes('supabase.co'))console.log('Mock request failed:',r.method(),new URL(r.url()).pathname,r.failure()?.errorText);});await page.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));await page.goto(base+initial);
  return{ctx,page,state};
 }
 async function close(f){f.page.removeAllListeners('dialog');f.page.on('dialog',d=>d.accept());await f.ctx.close()}


 try {
 await check('expired admin fresh OTP refreshes stale access token without logout',async()=>{
  const f=await fixture(),p=f.page,s=f.state;s.unlockNeedsRefresh=true;s.expires=Date.now()-1000;
  await expect(p.getByLabel('Authenticator code')).toBeVisible();
  await p.getByLabel('Authenticator code').fill('111111');
  await p.getByRole('button',{name:'Verify authenticator',exact:true}).click();
  await expect(p.getByText('Verification could not be completed',{exact:false})).toBeVisible({timeout:8000});
  expect(s.refreshCount).toBe(0);expect(s.unlockCalls).toBe(0);
  await p.getByLabel('Authenticator code').fill('123456');
  await p.getByRole('button',{name:'Verify authenticator',exact:true}).click();
  await expect(p.getByRole('button',{name:'Admin security',exact:true})).toBeVisible({timeout:8000});
  expect(s.refreshCount).toBe(1);expect(s.unlockCalls).toBe(2);
  expect(s.deviceCalls.filter(x=>x[0]==='verify')).toHaveLength(2);
  await close(f);
 });
 await check('recent MFA modal recovers stale token and closes without replaying action',async()=>{
  const f=await fixture(),p=f.page,s=f.state;s.locked=false;s.recent=false;s.unlockNeedsRefresh=true;
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(p.getByRole('button',{name:'Admin security',exact:true})).toBeVisible();
  await p.evaluate(()=>window.dispatchEvent(new Event('admin-security-verify')));
  await p.getByLabel('Authenticator code').fill('123456');
  await p.getByRole('button',{name:'Verify authenticator',exact:true}).click();
  await expect(p.getByRole('dialog',{name:'Admin security'})).toHaveCount(0,{timeout:8000});
  expect(s.refreshCount).toBe(1);expect(s.unlockCalls).toBe(2);expect(s.deviceCalls.filter(x=>x[0]==='verify')).toHaveLength(1);
  expect(s.updates).toHaveLength(0);
  await close(f);
 });
 await check('revoked admin session remains locked after correct OTP',async()=>{
  const f=await fixture(),p=f.page,s=f.state;s.revoked=true;
  await p.getByLabel('Authenticator code').fill('123456');
  await p.getByRole('button',{name:'Verify authenticator',exact:true}).click();
  await expect(p.getByText('This admin session was revoked. Sign in again.',{exact:true})).toBeVisible({timeout:8000});
  expect(s.refreshCount).toBe(0);expect(s.locked).toBe(true);expect(s.unlockCalls).toBe(1);
  await close(f);
 });
 for(const width of [320,390,430,768]) await check('city mobile stable five-tab navigation at '+width,async()=>{
  const f=await fixture({role:'city',width,initial:'/admin/'}),p=f.page,s=f.state;s.locked=false;
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  const nav=p.getByRole('navigation',{name:'Admin sections'});
  await expect(nav).toBeVisible();
  const geometry=()=>nav.evaluate(n=>({bottom:n.getBoundingClientRect().bottom,height:n.getBoundingClientRect().height,viewport:innerHeight,widths:[...n.querySelectorAll('.admin-v2-primary button')].map(b=>b.getBoundingClientRect().width),labels:[...n.querySelectorAll('.admin-v2-primary button')].map(b=>b.innerText.split('\n')[0])}));
  const before=await geometry();expect(before.labels).toEqual(['Overview','Requests','Check-in','Interest','Hosts']);
  expect(Math.max(...before.widths)-Math.min(...before.widths)).toBeLessThan(1);
  expect(Math.abs(before.bottom-before.viewport)).toBeLessThan(1);
  for(const name of [/Seat requests/,/Door check-in/,/Interest/,/Host applications/,/Overview/]){
   await nav.getByRole('button',{name}).click();
   await expect(nav.getByRole('button',{name})).toHaveAttribute('aria-current','page');
   await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
   const after=await geometry();expect(Math.abs(after.height-before.height)).toBeLessThan(1);
   expect(Math.abs(after.bottom-after.viewport)).toBeLessThan(1);
   expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await close(f);
 });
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
 for(const width of [320,768,1366]) await check('backup authenticator enrollment at '+width,async()=>{
  const f=await fixture({width}),p=f.page,s=f.state;s.locked=false;
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(p.getByRole('button',{name:'Admin security',exact:true})).toBeVisible();
  await p.getByRole('button',{name:'Admin security',exact:true}).click();
  await p.getByRole('button',{name:'Add backup authenticator'}).click();
  await expect(p.getByLabel('Existing authenticator code')).toBeVisible();
  await expect(p.getByAltText('Backup authenticator QR code')).toHaveCount(0);
  await p.getByLabel('Existing authenticator code').fill('111111');
  await p.getByRole('button',{name:'Verify existing authenticator'}).click();
  await expect(p.getByText('Verification could not be completed',{exact:false})).toBeVisible();
  await expect(p.getByAltText('Backup authenticator QR code')).toHaveCount(0);
  await p.getByLabel('Existing authenticator code').fill('123456');
  await p.getByRole('button',{name:'Verify existing authenticator'}).click();
  await expect(p.getByAltText('Backup authenticator QR code')).toBeVisible();
  expect(s.deviceCalls.map(x=>x[0])).toEqual(['admin_mfa_begin','verify','verify','enroll','admin_mfa_authorize']);
  await p.getByLabel('Backup authenticator code').fill('123456');
  await p.getByRole('button',{name:'Verify backup authenticator'}).click();
  await expect(p.getByText('Backup authenticator verified.',{exact:false})).toBeVisible();
  await expect(p.getByRole('button',{name:'Add backup authenticator'})).toHaveCount(0);
  await expect(p.getByRole('button',{name:'Remove',exact:true})).toHaveCount(2);
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await close(f);
 });
 for(const width of [320,768,1366]) await check('compact security activity pagination at '+width,async()=>{
  const f=await fixture({width}),p=f.page,s=f.state;s.locked=false;
  const actions=['new_session','verified','locked','revoked','authenticator_added','authenticator_removed'];
  s.history=Array.from({length:30},(_,i)=>({action:actions[i%actions.length],created_at:new Date(Date.now()-i*86400000).toISOString()}));
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await p.getByRole('button',{name:'Admin security',exact:true}).click();
  const activity=p.getByRole('region',{name:'Security activity'});
  const items=activity.getByRole('listitem');
  const prev=activity.getByRole('button',{name:'Previous activity page'}),next=activity.getByRole('button',{name:'Next activity page'});
  await expect(items).toHaveCount(5);
  await expect(activity.getByText('Showing 1–5 of 30')).toBeVisible();
  await expect(items.first()).toContainText('New admin session');
  await expect(prev).toBeDisabled();
  const firstHeight=await activity.evaluate(el=>el.getBoundingClientRect().height);
  await next.click();await expect(activity.getByText('Showing 6–10 of 30')).toBeVisible();
  await expect(items.first()).toContainText('Authenticator removed');
  for(let page=2;page<6;page++)await next.click();
  await expect(activity.getByText('Showing 26–30 of 30')).toBeVisible();
  await expect(next).toBeDisabled();await expect(items).toHaveCount(5);
  expect(Math.abs((await activity.evaluate(el=>el.getBoundingClientRect().height))-firstHeight)).toBeLessThan(20);
  expect(await activity.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await prev.click();await expect(activity.getByText('Showing 21–25 of 30')).toBeVisible();
  await p.getByRole('button',{name:'Close',exact:true}).click();await p.getByRole('button',{name:'Admin security',exact:true}).click();
  await expect(activity.getByText('Showing 1–5 of 30')).toBeVisible();
  await close(f);
 });
 await check('security activity error, retry, empty and short history',async()=>{
  const f=await fixture(),p=f.page,s=f.state;s.locked=false;s.historyFail=true;
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await p.getByRole('button',{name:'Admin security',exact:true}).click();
  const activity=p.getByRole('region',{name:'Security activity'});
  await expect(activity.getByText('Could not load security activity.')).toBeVisible();
  s.historyFail=false;await activity.getByRole('button',{name:'Retry activity'}).click();
  await expect(activity.getByText('No security activity yet.')).toBeVisible();
  s.history=[{action:'verified',created_at:new Date().toISOString()}];
  await p.getByRole('button',{name:'Close',exact:true}).click();await p.getByRole('button',{name:'Admin security',exact:true}).click();
  await expect(activity.getByRole('listitem')).toHaveCount(1);
  await expect(activity.getByText('Showing 1–1 of 1')).toBeVisible();
  await expect(activity.getByRole('navigation')).toHaveCount(0);
  await close(f);
 });
 for(const width of [320,768,1366]) await check('compact active session pagination and revoke at '+width,async()=>{
  const f=await fixture({width}),p=f.page,s=f.state;s.locked=false;
  s.sessions=Array.from({length:26},(_,i)=>({session_id:'session-'+i,current_session:i===25,verified_at:new Date(Date.now()-i*1000).toISOString()}));
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await p.getByRole('button',{name:'Admin security',exact:true}).click();
  const panel=p.getByRole('region',{name:'Active admin sessions'});
  const items=panel.getByRole('listitem');
  const prev=panel.getByRole('button',{name:'Previous sessions page'}),next=panel.getByRole('button',{name:'Next sessions page'});
  await expect(items).toHaveCount(5);await expect(items.first()).toContainText('This session');
  await expect(items.first().getByRole('button',{name:'Sign out'})).toBeEnabled();
  await expect(panel.getByText('Showing 1–5 of 26')).toBeVisible();await expect(prev).toBeDisabled();
  await next.click();await expect(panel.getByText('Showing 6–10 of 26')).toBeVisible();
  await expect(panel.getByRole('button',{name:'Sign out'})).toHaveCount(0);
  for(let i=0;i<4;i++)await next.click();
  await expect(panel.getByText('Showing 26–26 of 26')).toBeVisible();
  await expect(next).toBeDisabled();await expect(items).toHaveCount(1);
  p.once('dialog',d=>d.dismiss());await items.first().getByRole('button',{name:'Revoke'}).click();
  expect(s.revokes).toEqual([]);
  p.once('dialog',d=>d.accept());await items.first().getByRole('button',{name:'Revoke'}).click();
  await expect(panel.getByText('Showing 21–25 of 25')).toBeVisible();
  expect(s.revokes).toEqual(['session-24']);await expect(next).toBeDisabled();
  expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await p.getByRole('button',{name:'Close',exact:true}).click();await p.getByRole('button',{name:'Admin security',exact:true}).click();
  await expect(panel.getByText('Showing 1–5 of 25')).toBeVisible();
  await close(f);
 });
 await check('active sessions empty, retry and recent verification restriction',async()=>{
  const f=await fixture(),p=f.page,s=f.state;s.locked=false;s.sessionsFail=true;s.recent=false;
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await p.getByRole('button',{name:'Admin security',exact:true}).click();
  const panel=p.getByRole('region',{name:'Active admin sessions'});
  await expect(panel.getByText('Could not load active admin sessions.')).toBeVisible();
  s.sessionsFail=false;await panel.getByRole('button',{name:'Retry sessions'}).click();
  await expect(panel.getByText('No active sessions found.')).toBeVisible();
  s.sessions=[{session_id:'self',current_session:true,verified_at:new Date().toISOString()},{session_id:'other',current_session:false,verified_at:new Date().toISOString()}];
  await p.getByRole('button',{name:'Close',exact:true}).click();await p.getByRole('button',{name:'Admin security',exact:true}).click();
  await expect(panel.getByText('Verify again to revoke another session.')).toBeVisible();
  await expect(panel.getByRole('button',{name:'Revoke'})).toBeDisabled();
  await expect(panel.getByRole('button',{name:'Sign out'})).toBeEnabled();
  await expect(panel.getByRole('navigation')).toHaveCount(0);
  await close(f);
 });
 console.log(passed+' browser checks passed');
 } finally {await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1)});
