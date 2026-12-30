// Browser regression against a production build. HTTP and WebSocket backends are isolated mocks.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),ts=require('typescript');
const {chromium,webkit,expect}=require('@playwright/test');
const port=Number(process.env.ADMIN_TEST_PORT ?? 3132),prefix=process.env.ADMIN_TEST_BASE_PATH||'',origin='http://127.0.0.1:'+port,base=origin+prefix,root=path.resolve(__dirname,'../..');
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const uid=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
function session(i=0){const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:ids[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'isolated-test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:ids[i],aud:'authenticated',role:'authenticated',email:`test${i}@example.invalid`,user_metadata:{},app_metadata:{provider:'email'},created_at:new Date().toISOString()}}}
const user=i=>({id:uid[i],display_name:i?'New Account':'Asha',avatar_url:null,bio:'I like meeting new people and playing games.',city_slug:'jaipur',occupation:'Developer',three_words:[],prompt_q:null,prompt_a:null});
const pri=i=>({user_id:uid[i],full_name:i?'Other person':'Asha Test',date_of_birth:'1998-02-15',gender:'woman',phone:i?'+919123456789':'+919876543210',email:`test${i}@example.invalid`,instagram_url:null,linkedin_url:null,heard_from:null,accepted_rules_at:null});
let passed=0;const failed=[];let resetAfterFailure=async()=>{};async function check(name,fn){if(process.env.PROFILE_FILTER&&!new RegExp(process.env.PROFILE_FILTER).test(name))return;try{await fn();passed++;console.log('PASS',name)}catch(error){failed.push(name);console.error('FAIL',name,error);await resetAfterFailure()}}
(async()=>{
 let mockHttp=null;
 const useHttpMock=!!(process.env.HOST_WEBKIT||process.env.HOST_HTTP_FIXTURE);
 const server=http.createServer(async (req,res)=>{
  const requestUrl=new URL(req.url,origin);
  if(requestUrl.pathname.startsWith('/__mock_supabase/')){
   if(!mockHttp)return res.writeHead(503).end('Isolated fixture missing');
   const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks).toString();
   try{await mockHttp({request:()=>({url:()=>requestUrl.href,method:()=>req.method,headers:()=>req.headers,postDataJSON:()=>body?JSON.parse(body):null}),fulfill:({status=200,headers={},contentType,body})=>{res.writeHead(status,{...headers,...(contentType?{'content-type':contentType}:{})});res.end(status===204?undefined:body);}});}catch(err){console.error('Isolated HTTP fixture failed',String(err));if(!res.headersSent)res.writeHead(500);res.end();}return;
  }
  let name=new URL(req.url,origin).pathname;if(prefix&&name.startsWith(prefix+'/'))name=name.slice(prefix.length);if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'out','.'+decodeURIComponent(name));if(!file.startsWith(path.join(root,'out')+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Missing':path.extname(file)==='.html'?d.toString().replace(/;?\s*upgrade-insecure-requests/g,''):d)})});await new Promise(r=>server.listen(port,'127.0.0.1',r));
 const c=process.env.HOST_WEBKIT||process.env.HOST_CHROMIUM_PATH||process.env.HOST_PLAYWRIGHT_CHROMIUM?null:(await import(process.env.CHROMIUM_MODULE)).default;const browser=process.env.HOST_WEBKIT?await webkit.launch():await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH||(c?await c.executablePath():undefined),args:c?.args??['--no-sandbox']});const errors=[];resetAfterFailure=async()=>{await Promise.all(browser.contexts().map(ctx=>ctx.close().catch(()=>{})))};
 async function fixture({logged=true,verified=false,width=390,role="main",loadFail=false,meFail=false,sameOriginMock=false,initial="/admin/?tab=requests"}={}){
  const state={users:[user(0),user(1)],private:[pri(0),pri(1)],saves:[],saveFail:false,delay:0,logoutFail:false,loadFail,meFail,photoFail:false,photoLinkedFail:false,uploads:0,removes:0,questFail:false,loginFail:false,passwordFail:false,memoryFail:false,reviewFail:false,ownReviewFail:false,reviewWrites:[],ownReview:null,permissionReads:0,canEdit:false};
  state.role=role;state.requestsFail=false;state.eventsFail=false;state.extraFail=false;state.updateFail=false;state.updates=[];state.saves=[];state.submits=[];
  const now=Date.now();
  const plan=(id,offset,host=null)=>({id,plan_ref:`memory-${id}`,title:'Boards & Chai',city_slug:'jaipur',category:'other',status:'approved',is_active:true,deleted_at:null,created_by:uid[1],host_id:host,starts_on:new Date(now+offset).toISOString().slice(0,10),starts_at:new Date(now+offset).toISOString(),ends_at:new Date(now+offset+7200000).toISOString(),time_label:'5 PM',end_label:'7 PM',booking_closes_at:new Date(now+offset-3600000).toISOString(),price:199,price_type:'reservation',seats:12,area:'City café',blurb:'A friendly meetup for people coming solo.',steps:['Meet','Play'],tags:['Hosted'],image_url:`/qa-images/photo-${id}.svg`,event_type:'Boards & Chai'});
  state.plans=[plan(801,-2*86400000),plan(802,-3*86400000,17),{...plan(803,-4*86400000),status:'declined'},plan(804,3*86400000),{...plan(805,-2*86400000),image_url:'/images/events/Boards/cover.webp'}];
  state.adminEvents=[{...state.plans[3],title:'Future meetup',category:'food',status:'draft',display_status:'draft',confirmed:0,pending:1,waitlisted:0,host_name:null,pending_req:null,updated_at:new Date().toISOString(),steps:[],tags:[]}];
  state.seats=[{request_id:91,plan_ref:'memory-804',plan_date:new Date(now+3*86400000).toISOString().slice(0,10),city_slug:'jaipur',display_name:'Test Guest',full_name:'Test Guest',status:'pending',party_size:1,profile_score:80,requested_at:new Date().toISOString(),paid_at:null,paid_amount:null,phone:null}];
  state.photos=[{id:1,plan_ref:'memory-801',url:'/qa-images/p1.svg',taken_at:new Date(now-2*86400000).toISOString(),caption:'First hello'},{id:2,plan_ref:'memory-801',url:'/qa-images/p2.svg',taken_at:new Date(now-2*86400000+600000).toISOString(),caption:'Games together'}];
  state.notes=[{rating:'5',comment:'A lovely evening',first_name:'Asha'},{rating:4,comment:'Good company',first_name:'Bilal'},{rating:99,comment:'Invalid rating',first_name:'Invalid'}];
  state.summary={avg_rating:4.2,rating_count:55,review_count:55};
  const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',serviceWorkers:'block'});await ctx.routeWebSocket('**/*',s=>s.close());
  // Isolate the browser's fake API from WebKit's cross-origin network interception.
  // Actual application fetch logic still runs; no target request can reach Supabase.
  if(sameOriginMock)await ctx.addInitScript(()=>{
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
  if(logged)await ctx.addInitScript(s=>{if(!sessionStorage.getItem('profile-test-seeded')){localStorage.setItem('sb-xzpujadspyhrtassekkd-auth-token',JSON.stringify(s));localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s));sessionStorage.setItem('profile-test-seeded','1')}},session());
  await ctx.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));
  const mockRoute=async r=>{
   const req=r.request(),url=new URL(req.url());if(url.origin===origin){if(!url.pathname.startsWith('/__mock_supabase/'))return r.continue();url.pathname=url.pathname.slice('/__mock_supabase'.length);}
   const cors={'access-control-allow-origin':origin,'access-control-allow-credentials':'true','access-control-allow-methods':'GET, POST, PUT, PATCH, DELETE, OPTIONS','access-control-allow-headers':req.headers()['access-control-request-headers']||'authorization, apikey, content-type, x-client-info, x-supabase-api-version, range, prefer','access-control-expose-headers':'content-range'};
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors,body:''});
   let i=0;try{i=ids.indexOf(JSON.parse(Buffer.from((req.headers().authorization||'').split('.')[1],'base64url').toString()).sub);if(i<0)i=0}catch{}
   const op=url.pathname.split('/').pop();let body={};try{body=req.postDataJSON()||{}}catch{}
   let data=[],status=200;
   if(op==='homepage_theme')data=state.theme||{mode:'default',month:null,revision:0};
   else if(op==='admin_set_homepage_theme')data=state.theme={mode:body.p_mode,month:body.p_month,revision:body.p_revision+1};
   else if(url.pathname.endsWith('/token')){if(state.loginFail){status=400;data={error_code:'invalid_credentials',message:'Invalid login credentials'}}else data={...session(),user:session().user};}
   else if(url.pathname.endsWith('/user')&&req.method()==='PUT'){status=state.passwordFail?500:200;data=state.passwordFail?{message:'Unavailable'}:{user:session().user};}
   else if(url.pathname.endsWith('/logout')){status=state.logoutFail?500:204;data={message:'Try again'};}
   else if(op==='me'){if(state.meFail){status=500;data={message:'Unavailable'}}else data={...state.users[i],profile_score:40,profile_complete:true,is_host:false,role:'member',phone_verified:verified,email_verified:verified};}
   else if(op==='my_host' && state.mockHost!==undefined)data=state.mockHost;
   else if(op==='public_host' && state.mockPublicHost!==undefined)data=state.mockPublicHost;
   else if(op==='host_my_events' && state.mockEvents!==undefined)data=state.mockEvents;
   else if(op==='my_team_access')data=state.role==='member'?null:{is_super:state.role==='main',cities:state.role==='city'?['jaipur']:[]};
   else if(op==='city_admin_operations')data={pending:0,waitlisted:0,host_applications:0,host_calls:0,check_ins_today:0,checked_in_today:0,upcoming_total:0,upcoming:[],activity:[],escalations:[]};
   else if(op==='event_catalog_verification')data=state.plans.map(p=>({plan_ref:p.plan_ref,ready:p.verified===true,completed:false}));
   else if(op==='admin_dashboard')data={approvals:{waiting_for_me:0}};
   else if(op==='admin_mobile_inbox')data={unlocked:true,seats:{count:1,oldest_at:null},hosts:{count:0,oldest_at:null},...(state.role==='main'?{approvals:{count:0,oldest_at:null},members:{count:0,oldest_at:null}}:{})};
   else if(op==='admin_security_status')data={eligible:true,unlocked:true,enforced:true,expires_at:new Date(Date.now()+1800000).toISOString(),recent:true};
   else if(op==='admin_dashboard_range')data={events:{live:0,upcoming:0,completed:0,hidden:0,no_host:0,seats:0,booked:0},requests:{total:0,confirmed:0,pending:0,waitlisted:0,declined:0,expired:0,cancelled:0},per_day:[],next:[],hosts:[]};
   else if(op==='admin_payments_summary')data={collected:0,successful:0,failed:0,refunded:0,refunds_done:0,pending_refunds:0,pending_amount:0,net:0};
   else if(op==='admin_booking_email_status')data=(state.bookingEmails ?? []).filter(email=>body.p_request_ids.includes(email.request_id));
   else if(op==='admin_seat_requests_page'){
     status=state.requestsFail?500:200;
     const scoped=state.seats.filter(x=>(!body.p_from||x.plan_date>=body.p_from)&&(!body.p_to||x.plan_date<=body.p_to)&&(!body.p_city||x.city_slug===body.p_city)&&(!body.p_host_refs||body.p_host_refs.includes(x.plan_ref)));
     const matches=scoped.filter(x=>(!body.p_event||x.plan_ref===body.p_event)&&(!body.p_score||x.profile_score>=body.p_score)&&(!body.p_query||[x.full_name,x.display_name,x.request_id,x.plan_ref].join(' ').toLowerCase().includes(body.p_query)||(body.p_query_refs||[]).includes(x.plan_ref)));
     const selected=matches.filter(x=>!body.p_status||(body.p_status==='payment_due'?x.status==='approved'&&!x.paid_at:body.p_status==='expired'?x.expired:body.p_status==='confirmed_seats'?['approved','attended'].includes(x.status):body.p_status==='noncancelled'?x.status!=='cancelled':body.p_status===x.status));
     const active=selected.filter(x=>!x.expired||body.p_status==='expired'),expired=selected.filter(x=>x.expired&&body.p_status!=='expired');
     const count={};for(const x of matches.filter(x=>!x.expired))count[x.status]=(count[x.status]||0)+1;
     count.payment_due=matches.filter(x=>x.status==='approved'&&!x.paid_at).length;
     const events=Array.from(new Set(scoped.map(x=>x.plan_ref))).map(ref=>({ref,d:scoped.find(x=>x.plan_ref===ref).plan_date,n:scoped.filter(x=>x.plan_ref===ref&&x.status!=='cancelled').length}));
     data=state.requestsFail?{message:'Offline'}:{items:active.slice((body.p_page-1)*10,body.p_page*10),expired_items:expired.slice((body.p_expired_page-1)*10,body.p_expired_page*10),total:active.length,expired_total:expired.length,requested_seats:selected.reduce((a,x)=>a+x.party_size,0),confirmed_seats:active.filter(x=>['approved','attended'].includes(x.status)).reduce((a,x)=>a+x.party_size,0),counts:count,all_count:matches.filter(x=>!x.expired).length,events};
   }
   else if(op==='admin_approvals_page'){
     const all=state.approvals||[], kind=all.filter(x=>!body.p_kind||x.entity===body.p_kind);
     const matches=kind.filter(x=>(body.p_status==='all'||x.status===body.p_status)&&(!body.p_query||[x.req_no,x.target_label].join(' ').toLowerCase().includes(body.p_query.toLowerCase())));
     const counts={},kinds={};for(const x of kind)counts[x.status]=(counts[x.status]||0)+1;for(const x of all)kinds[x.entity]=(kinds[x.entity]||0)+1;
     data={items:matches.slice((body.p_page-1)*10,body.p_page*10),total:matches.length,counts,kinds,all_count:all.length,focus:all.find(x=>x.req_no===body.p_focus)||null};
   }
   else if(op==='manual_seat_payment'){
     state.manualActions??=[];state.manualActions.push(body);
     const seat=state.seats.find(x=>x.request_id===body.p_id);
     if(!seat){status=400;data={message:'Booking unavailable'};}
     else {if(body.p_action==='sent')state.manualSent=true;
       if(body.p_action==='confirm'){if(body.p_reference!=='123456789012'||body.p_paise!==19900){status=400;data={message:'Reference and amount mismatch'};}else{seat.paid_at=new Date().toISOString();seat.paid_amount=19900;}}
       if(status===200)data={state:seat.paid_at?'confirmed':state.manualSent?'instructions_shared':'ready',paise:19900,prepared:true,available:!seat.paid_at,email:'guest@example.test',sent_at:state.manualSent?new Date().toISOString():null};
     }
   }
   else if(op==='admin_all_requests'){status=state.requestsFail?500:200;data=state.requestsFail?{message:'Offline'}:state.seats;}
   else if(op==='admin_events'){status=state.eventsFail?500:200;data=state.eventsFail?{message:'Offline'}:state.adminEvents;}
   else if(op==='admin_hosts')data=[];
   else if(op==='admin_user_directory')data={total:0,rows:[]};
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
  };
  const httpFixture=useHttpMock&&sameOriginMock;
  if(httpFixture)mockHttp=mockRoute;
  await ctx.route('**/*',r=>{
   if(httpFixture&&new URL(r.request().url()).pathname.startsWith('/__mock_supabase/'))return r.continue();
   return mockRoute(r);
  });
  const page=await ctx.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error('BROWSER PAGE ERROR',e.stack||e.message)});page.on('console',m=>{if(m.type()==='error')console.error('BROWSER CONSOLE ERROR',m.text())});await page.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));if(initial!==null){await page.goto(base+initial);if(initial.startsWith('/admin'))await expect(page.locator('.admin-v2-pagehead h1')).toBeVisible();}
  return{ctx,page,state};
 }
 async function close(f){f.page.removeAllListeners('dialog');f.page.on('dialog',d=>d.accept());await f.ctx.close()}
 // A missing or malformed queue response must not take down the entire admin page.
 await check('admin responsive V4 mobile inbox malformed data does not crash',async()=>{
   const f=await fixture({width:390,initial:null}),p=f.page;
   try {
     await p.route('**/rpc/admin_mobile_inbox',r=>r.fulfill({json:[]}));
     const received=p.waitForResponse(r=>r.url().includes('/rpc/admin_mobile_inbox'));
     await p.goto(base+'/admin/?tab=dashboard');await received;
     await expect(p.locator('.admin-v2-pagehead h1')).toHaveText('Dashboard');
     await p.waitForTimeout(300);
     await expect(p.locator('.admin-v2-pagehead h1')).toHaveText('Dashboard');
     expect(errors).toEqual([]);
   } finally {await close(f)}
 });
 // All admin sections share the same shell; verify navigation and overflow with isolated RPC data.
 for(const width of [320,390,768,1024,1280,1440]) await check('admin responsive V4 main sections '+width,async()=>{
   const f=await fixture({width,initial:'/admin/?tab=dashboard'}),p=f.page;
   try {
     await p.route('**/rpc/admin_homepage_trending',r=>r.fulfill({json:{mode:'manual',manual_game:'secret-santa',effective_game:'secret-santa',revision:0,updated_at:new Date().toISOString(),rankings:[]}}));
     const sections=[['dashboard','Dashboard'],['events','Events'],['requests','Seat requests'],['door','Door check-in'],['approvals','Approvals'],['payments','Payments'],['hosts','Hosts'],['host-support','Host support'],['interest','Interest'],['brands','Brand enquiries'],['merch','Merchandise'],['trending-games','Trending games'],['themes','Themes'],['users','User management'],['cities','Cities'],['team','Team'],['chat','Chat reports'],['activity','Activity']];
     for(const [key,title] of sections){
       await p.goto(base+'/admin/?tab='+key);
       await expect(p.locator('.admin-v2-pagehead h1')).toHaveText(title);
       await p.locator('.admin-v2-content').waitFor({state:'visible'});
       await p.waitForTimeout(200);
       expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),key+' at '+width).toBeLessThanOrEqual(1);
       if(width<=1024){
         const bar=p.locator('.admin-v2-nav'),more=p.locator('.admin-v2-more');
         await expect(more).toBeVisible();
         const b=await bar.boundingBox();
         expect(Math.abs(b.y+b.height-844),key+' bottom nav').toBeLessThanOrEqual(2);
         const widths=await p.locator('.admin-v2-primary button').evaluateAll(bs=>bs.map(b=>b.getBoundingClientRect().width));
         expect(Math.max(...widths)-Math.min(...widths)).toBeLessThanOrEqual(1);
         await more.click();
         await expect(p.getByRole('searchbox',{name:'Find more admin tools'})).toBeVisible();
         await more.click();
       }
       if(process.env.ADMIN_RESPONSIVE_SHOTS && [390,768,1440].includes(width)){
         fs.mkdirSync(process.env.ADMIN_RESPONSIVE_SHOTS,{recursive:true});
         await p.screenshot({path:path.join(process.env.ADMIN_RESPONSIVE_SHOTS,key+'-'+width+'.png'),fullPage:true});
       }
     }
   } finally {await close(f)}
 });
 for(const width of [320,390,768,1024,1280,1440]) await check('admin responsive V4 city sections '+width,async()=>{
   const f=await fixture({width,role:'city',initial:'/admin/?tab=dashboard'}),p=f.page;
   try{
     for(const [key,title] of [['dashboard','Overview'],['requests','Seat requests'],['door','Door check-in'],['interest','Interest'],['hosts','Host applications']]){
       await p.goto(base+'/admin/?tab='+key);await expect(p.locator('.admin-v2-pagehead h1')).toHaveText(title);
       await p.waitForTimeout(200);
       expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),key+' at '+width).toBeLessThanOrEqual(1);
       await expect(p.locator('.admin-v2-primary button')).toHaveCount(5);
       await expect(p.locator('.admin-v2-more')).toHaveCount(0);
     }
   }finally{await close(f)}
 });
 for (const width of [320,390,821,1366]) await check('site navigation and profile shortcuts '+width, async()=>{
   const f=await fixture({width,verified:true,initial:'/admin/?tab=requests'}),p=f.page;
   if(await p.locator('.admin-v2-more').isVisible()){
     const title=p.locator('.admin-v2-primary button span').first();
     expect(await title.evaluate(e=>e.offsetHeight <= parseFloat(getComputedStyle(e).lineHeight)+1)).toBe(true);
     await p.locator('.admin-v2-more').click();
   }
   const tools=p.getByRole('searchbox',{name:'Find more admin tools'});
   await tools.fill('no result');
   await expect(p.locator('.admin-v2-extra')).toContainText('No tools found');
   await tools.fill('approval');
   await expect(p.locator('.admin-v2-extra button')).toHaveCount(1);
   await tools.press('Enter');
   await expect(p.locator('.admin-v2-pagehead h1')).toHaveText('Approvals');
   await p.goto(base+'/profile/');
   const nav=p.getByRole('navigation',{name:'Profile sections'});
   await expect(nav).toBeVisible();
   for(const target of ['phone-card','profile-settings','pf-completion-title']){
     await nav.locator('a[href="#'+target+'"]').click();
     await expect(p.locator('#'+target)).toBeInViewport();
   }
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 if(process.env.THEME_QA)for(const width of [360,1366])await check('seasonal themes '+width,async()=>{
  const f=await fixture({width,verified:true,initial:'/admin/?tab=themes'}),p=f.page;
  const cards=p.locator('.mt-grid button'), apply=p.locator('.mt-actions .btn-sun');
  await expect(cards).toHaveCount(12);
  const home=await f.ctx.newPage();await home.goto(base+'/');
  const hero=home.locator('.swap-hero');
  await expect(hero).toBeVisible();
  await expect(hero).not.toHaveAttribute('data-season',/./);
  for(let m=1;m<=12;m++){
   await cards.nth(m-1).click({timeout:4000});
   expect(f.state.theme?.revision||0).toEqual(m-1);
   await apply.click({timeout:4000});
   await expect(hero).toHaveAttribute('data-season',String(m));
   await expect(hero.locator('.season-label')).toBeVisible();
   for(const page of [p,home])expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await p.locator('.mt-mode button').nth(1).click();
  await apply.click();
  await expect(p.locator('.mt-live')).toContainText('Automatic');
  await expect(hero).toHaveAttribute('data-season',String(new Date(Date.now()+19800000).getUTCMonth()+1));
  await p.locator('.mt-actions .btn-white').click();
  await expect(hero).not.toHaveAttribute('data-season',/./);
  await expect(p.locator('.mt-live')).toContainText('Original Minglos');
  await close(f);
 });
 for(const width of [320,390,768,1366]) await check('merchandise queue responsive filtering and saved status at '+width,async()=>{
   const f=await fixture({width,initial:'/'}),p=f.page;
   const rows=Array.from({length:55},(_,i)=>({id:i+1,item:i===1?'board-games-tote':'sunrise-trek-cap',colour:'Ink',size:'One size',member_name:'Member '+(i+1),phone:i<2?'+919000000001':null,contact_ok:i!==1,fulfilment_status:i===1?'contacted':'interested',created_at:new Date().toISOString(),total_count:55}));
   let writes=0,fail=false,readFail=false;
   await p.route('**/rest/v1/rpc/admin_merch_queue',r=>{const args=r.request().postDataJSON();return r.fulfill({status:readFail?503:200,json:readFail?{message:'Unavailable'}:rows.slice(args.p_offset,args.p_offset+args.p_limit)});});
   await p.route('**/rest/v1/rpc/admin_merch_set_status',async r=>{const b=r.request().postDataJSON();writes++;if(fail)return r.fulfill({status:500,json:{message:'Save unavailable'}});rows.find(x=>x.id===b.p_id).fulfilment_status=b.p_status;await new Promise(resolve=>setTimeout(resolve,150));return r.fulfill({json:null});});
   await p.goto(base+'/admin/?tab=merch');
   await expect(p.getByRole('heading',{name:'Merchandise fulfilment'})).toBeVisible();
   await expect(p.getByRole('list',{name:'Merchandise interests'}).getByRole('listitem')).toHaveCount(50);
   await expect(p.getByRole('navigation',{name:'Merchandise pages'})).toContainText('1–50 of 55');
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await p.getByRole('searchbox',{name:'Search this page'}).fill('Member 2');
   await p.getByRole('combobox',{name:'Product',exact:true}).selectOption('board-games-tote');
   await expect(p.getByRole('list',{name:'Merchandise interests'}).getByRole('listitem')).toHaveCount(1);
   await p.getByRole('button',{name:'Manage interest 2 for Member 2',exact:true}).click();
   let dialog=p.getByRole('dialog',{name:'Manage merchandise interest'});
   await expect(dialog.getByText('No contact permission. Do not contact this member.')).toBeVisible();
   await expect(dialog.getByRole('link',{name:/WhatsApp/})).toHaveCount(0);
   await dialog.getByRole('combobox',{name:'New fulfilment status'}).selectOption('confirmed');
   expect(writes).toBe(0);
   await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
   await expect(dialog).toBeHidden();
   expect(writes).toBe(0);
   await p.getByRole('button',{name:'Clear filters',exact:true}).click();
   await p.getByRole('button',{name:'Manage interest 1 for Member 1',exact:true}).click();
   dialog=p.getByRole('dialog',{name:'Manage merchandise interest'});
   await expect(dialog.getByRole('link',{name:'Open WhatsApp ↗'})).toHaveAttribute('href','https://wa.me/919000000001');
   await dialog.getByRole('combobox',{name:'New fulfilment status'}).selectOption('payment_pending');
   fail=true;
   await dialog.getByRole('button',{name:'Save status'}).click();
   await expect(dialog.getByRole('alert')).toContainText('Couldn’t confirm');
   fail=false;
   await dialog.getByRole('button',{name:'Save status'}).dblclick();
   await expect(dialog).toBeHidden();
   expect(writes).toBe(2);
   await expect(p.getByRole('listitem').filter({has:p.getByRole('button',{name:'Manage interest 1 for Member 1',exact:true})})).toContainText('Payment pending');
   await p.getByRole('button',{name:'Next',exact:true}).click();
   await expect(p.getByRole('navigation',{name:'Merchandise pages'})).toContainText('51–55 of 55');
   await expect(p.getByRole('list',{name:'Merchandise interests'}).getByRole('listitem')).toHaveCount(5);
   await p.getByRole('searchbox',{name:'Search this page'}).fill('not a member');
   await expect(p.getByText('No matching interests on this page')).toBeVisible();
   await p.getByRole('button',{name:'Clear filters',exact:true}).first().click();
   readFail=true;
   await p.getByRole('button',{name:/Refresh/}).click();
   await expect(p.getByRole('alert').filter({hasText:'Couldn’t load merchandise'})).toBeVisible();
   readFail=false;
   await p.getByRole('button',{name:'Retry',exact:true}).click();
   await expect(p.getByRole('list',{name:'Merchandise interests'}).getByRole('listitem')).toHaveCount(5);
   await close(f);
 });
 await check('merchandise admin not available to city admins and members',async()=>{
   const f=await fixture({role:'city',initial:'/admin/?tab=merch'});
   await expect(f.page.getByRole('heading',{name:'Merchandise fulfilment'})).toHaveCount(0);
   await expect(f.page.getByRole('heading',{name:'Seat requests',exact:true})).toBeVisible();
   await close(f);
   const m=await fixture({role:'member',initial:'/'});
   await m.page.goto(base+'/admin/?tab=merch');
   await expect(m.page.getByText(/This page is for the .* team only/)).toBeVisible();
   await expect(m.page.getByRole('heading',{name:'Merchandise fulfilment'})).toHaveCount(0);
   await close(m);
 });

 for(const width of [390,1366]) await check('trending homepage controls manual and automatic mode at '+width,async()=>{
   const f=await fixture({width,initial:'/'}),p=f.page;
   let saved={mode:'manual',manual_game:'secret-santa',effective_game:'secret-santa',revision:0,updated_at:new Date().toISOString(),rankings:[{game_id:'undercover',play_count:7},{game_id:'trivia',play_count:3}]};
   let writes=0,fail=false,readFail=false;
   await p.route('**/rest/v1/rpc/admin_homepage_trending',r=>r.fulfill({status:readFail?503:200,json:readFail?{message:'Unavailable'}:saved}));
   await p.route('**/rest/v1/rpc/admin_set_homepage_trending',async r=>{
     const b=r.request().postDataJSON();writes++;
     if(fail)return r.fulfill({status:500,json:{message:'Save unavailable'}});
     expect(b.p_revision).toBe(saved.revision);
     saved={...saved,mode:b.p_mode,manual_game:b.p_game,effective_game:b.p_mode==='manual'?b.p_game:saved.rankings[0].game_id,revision:saved.revision+1};
     await new Promise(resolve=>setTimeout(resolve,100));
     return r.fulfill({json:saved});
   });
   await p.route('**/rest/v1/rpc/homepage_trending_game',r=>r.fulfill({json:saved.effective_game}));
   await p.reload();
   await expect(p.locator('#trend-h')).toContainText('Secret Santa');
   await expect(p.locator('.trend-snow')).toHaveCount(1);
   await p.goto(base+'/admin/?tab=trending-games');
   await expect(p.getByRole('heading',{name:'Trending games',exact:true})).toBeVisible();
   await expect(p.getByText('Live: Secret Santa')).toBeVisible();
   await expect(p.getByRole('radio',{name:'Manual'})).toBeChecked();
   await p.getByRole('combobox',{name:/Featured game/}).selectOption('trivia');
   await expect(p.getByRole('article',{name:'Featured game preview'})).toContainText('Trivia');
   await expect(p.getByText('Live: Secret Santa')).toBeVisible();
   fail=true;
   await p.getByRole('button',{name:'Save settings'}).click();
   await expect(p.getByText(/Save unavailable/)).toBeVisible();
   await expect(p.getByRole('button',{name:'Save settings'})).toBeEnabled();
   fail=false;
   await p.getByRole('button',{name:'Save settings'}).dblclick();
   await expect(p.getByText(/Live: .*Trivia/)).toBeVisible();
   expect(writes).toBe(2);
   await p.reload();
   await expect(p.getByRole('combobox',{name:/Featured game/})).toHaveValue('trivia');
   await p.goto(base+'/');
   await expect(p.locator('#trend-h')).toContainText('Trivia');
   await expect(p.locator('.trend-art img')).toHaveAttribute('src','/images/games/trivia.webp');
   await expect(p.locator('.trend-snow')).toHaveCount(0);
   await p.goto(base+'/admin/?tab=trending-games');
   await p.getByRole('radio',{name:'Automatic'}).check();
   await expect(p.getByRole('article',{name:'Featured game preview'})).toContainText('Undercover');
   await p.getByRole('button',{name:'Save settings'}).click();
   await expect(p.getByText('Live: Undercover')).toBeVisible();
   await p.goto(base+'/');
   await expect(p.locator('#trend-h')).toHaveText('Undercover');
   await expect(p.locator('.trend-art img')).toHaveAttribute('src','/images/games/undercover.webp');
   saved={...saved,effective_game:'trivia'};
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await expect(p.locator('#trend-h')).toContainText('Trivia');
   await p.goto(base+'/admin/?tab=trending-games');
   await expect(p.getByRole('radio',{name:'Automatic'})).toBeChecked();
   readFail=true;
   await p.getByRole('button',{name:'Refresh',exact:true}).click();
   await expect(p.getByRole('alert').filter({hasText:'Couldn’t load trending settings'})).toBeVisible();
   readFail=false;
   await p.getByRole('button',{name:'Retry',exact:true}).click();
   await expect(p.getByRole('radio',{name:'Automatic'})).toBeChecked();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 await check('trending admin unavailable to city admins and members',async()=>{
   const f=await fixture({role:'city',initial:'/admin/?tab=trending-games'}),p=f.page;
   await expect(p.getByRole('heading',{name:'Seat requests',exact:true})).toBeVisible();
   await expect(p.getByRole('button',{name:'Trending games',exact:true})).toHaveCount(0);
   await close(f);
   const m=await fixture({role:'member',initial:'/'});
   await m.page.goto(base+'/admin/?tab=trending-games');
   await expect(m.page.getByText(/This page is for the .* team only/)).toBeVisible();
   await expect(m.page.getByRole('button',{name:'Save settings'})).toHaveCount(0);
   await close(m);
 });


 for(const width of [320,768,1366]) await check('large admin history paging and old approval notification at '+width,async()=>{
   const f=await fixture({width}),p=f.page,s=f.state;
   const template=s.seats[0];s.seats=Array.from({length:10002},(_,i)=>({...template,request_id:i+1,display_name:'Guest '+(i+1),full_name:'Guest '+(i+1)}));
   await p.reload();
   await expect(p.getByRole('navigation',{name:'Pages'})).toContainText('10002');
   await expect(p.getByRole('list',{name:'Seat requests'}).getByRole('listitem')).toHaveCount(10);
   await p.getByRole('button',{name:'Next page'}).click();
   await expect(p.getByRole('navigation',{name:'Pages'})).toContainText('11–20');
   await p.getByRole('textbox',{name:'Search seat requests'}).fill('10002');
   await expect(p.getByRole('list',{name:'Seat requests'}).getByRole('listitem')).toHaveCount(1);
   await expect(p.getByRole('button',{name:/Review request for Guest 10002/})).toBeVisible();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   s.approvals=Array.from({length:10002},(_,i)=>({id:10002-i,req_no:'REQ-'+(10002-i),entity:'event',action:'create',target_id:null,target_label:(10002-i===2?'Unique second approval':'Old event '+(10002-i)),old_value:null,new_value:{},status:'approved',maker_id:uid[0],maker_name:'Admin',resubmits:0,created_at:new Date().toISOString(),mine:true}));
   await p.goto(base+'/admin/?tab=approvals&req=REQ-1');
   await expect(p.getByRole('heading',{name:'Old event 1',exact:true})).toBeVisible();
   await p.keyboard.press('Escape');await expect(p.getByRole('heading',{name:'Old event 1',exact:true})).toHaveCount(0);
   await p.getByRole('textbox',{name:'Search approvals'}).fill('REQ-1');
   await expect(p.getByRole('navigation',{name:'Pages'})).toContainText('1114');
   await p.getByRole('textbox',{name:'Search approvals'}).fill('Unique second approval');
   await expect(p.getByText('Unique second approval',{exact:true})).toBeVisible();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 await check('user directory searches, filters, restores and guards access on desktop and mobile',async()=>{
   for(const width of [1440,390,375]){
     const f=await fixture({width,initial:'/admin/?tab=users'}),p=f.page;
     const row={auth_id:ids[1],user_id:uid[1],name:'Returning Member',email:'returning@example.invalid',email_verified:true,city_slug:'jaipur',profile_score:40,created_at:new Date().toISOString(),last_sign_in_at:null,banned:false,host_id:null,host_status:null,main_admin:false,admin_cities:[],restore_host_id:17};
     let writes=0,fail=false,restoreFail=true,searches=[];
     await p.route('**/rpc/admin_user_directory', async r=>{let body=r.request().postDataJSON();searches.push(body);if(fail)return r.fulfill({status:500,json:{message:'Offline'}});const matches=(!body.p_search||row.email.includes(body.p_search))&&(body.p_role!=='restore'||row.restore_host_id!==null);return r.fulfill({json:{total:matches?1:0,rows:matches?[row]:[]}})});
     await p.route('**/rpc/admin_restore_host',async r=>{writes++;const body=r.request().postDataJSON();if(body.p_host_id!==17||body.p_user_id!==uid[1]||body.p_note!=='Identity verified')throw Error('wrong restore args');await new Promise(resolve=>setTimeout(resolve,150));if(restoreFail)return r.fulfill({status:400,json:{message:'Approval unavailable'}});row.host_id=17;row.host_status='active';row.restore_host_id=null;return r.fulfill({json:true})});
     await p.reload();
     await expect(p.getByRole('heading',{name:'User management'})).toBeVisible();
     await expect(p.getByText('Returning Member',{exact:true})).toBeVisible();
     await expect(p.locator('.user-role').filter({hasText:'Host reapproval needed'})).toBeVisible();
     await p.getByRole('textbox',{name:'Search users'}).fill('missing');await p.getByRole('button',{name:'Search',exact:true}).click();
     await expect(p.getByText('0 matching accounts')).toBeVisible();
     await p.getByRole('textbox',{name:'Search users'}).fill('returning');await p.getByRole('button',{name:'Search',exact:true}).click();
     await p.getByLabel('Filter by role').selectOption('restore');await expect.poll(()=>searches.at(-1).p_role).toBe('restore');
     await p.getByRole('button',{name:'View Returning Member'}).click();
     await expect(p.getByRole('button',{name:'Approve and restore host'})).toBeDisabled();
     await p.getByLabel('Reason for reapproval').fill('Identity verified');
     if(process.env.USER_SCREENSHOTS)await p.screenshot({path:process.env.USER_SCREENSHOTS+'/restore-'+width+'.png',fullPage:true});
     await p.getByRole('button',{name:'Approve and restore host'}).click();
     await expect(p.getByText('Restoration could not be confirmed.',{exact:false})).toBeVisible();
     await expect(p.getByRole('button',{name:'Approve and restore host'})).toBeDisabled();
     await p.keyboard.press('Escape');
     await p.getByRole('button',{name:'Refresh',exact:true}).click();
     await p.getByRole('button',{name:'View Returning Member'}).click();
     restoreFail=false;
     await p.getByLabel('Reason for reapproval').fill('Identity verified');
     await p.getByRole('button',{name:'Approve and restore host'}).dblclick({force:true});
     await expect(p.getByRole('button',{name:'View Returning Member'})).toBeVisible();
     await expect.poll(()=>writes).toBe(2);
     await expect(p.locator('.user-role').filter({hasText:/^Host$/})).toBeVisible();
     fail=true;await p.getByRole('button',{name:'Refresh',exact:true}).click();await expect(p.locator('.admin-user-directory').getByRole('alert')).toContainText('Couldn’t load registered accounts');
     fail=false;await p.getByRole('button',{name:'Retry',exact:true}).click();await expect(p.getByText('Returning Member',{exact:true})).toBeVisible();
     expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
     if(process.env.USER_SCREENSHOTS)await p.screenshot({path:process.env.USER_SCREENSHOTS+'/directory-'+width+'.png',fullPage:true});
     await close(f);
   }
   for(const role of ['city','member']){
     const f=await fixture({role,initial:role==='member'?'/':'/admin/?tab=users'}),p=f.page;
     if(role==='member')await p.goto(base+'/admin/?tab=users');
     await expect(p.getByRole('heading',{name:'User management'})).toHaveCount(0);
     await expect(p.getByRole('button',{name:'User management'})).toHaveCount(0);
     await close(f);
   }
 });
 await check('direct host promotion confirms identity and reports delivery without duplicate writes',async()=>{
   for(const width of [1366,390]){
     const f=await fixture({width,initial:'/admin/?tab=users'}),p=f.page;
     const row={auth_id:ids[1],user_id:uid[1],name:'New Host Member',email:'new@example.invalid',email_verified:true,city_slug:'jaipur',profile_score:90,created_at:new Date().toISOString(),last_sign_in_at:null,banned:false,host_id:null,host_status:null,main_admin:false,admin_cities:[],restore_host_id:null};
     const other={...row,auth_id:'synthetic-other',name:'Unverified Member',email_verified:false};
     const banned={...row,auth_id:'synthetic-banned',name:'Banned Member',banned:true};
     const restored={...row,auth_id:'synthetic-restore',name:'Reapproval Member',restore_host_id:99};
     let writes=0;let fail=true;
     await p.route('**/rpc/admin_user_directory',r=>r.fulfill({json:{total:4,rows:[row,other,banned,restored]}}));
     await p.route('**/rpc/admin_promote_user_to_host',async r=>{
       writes++;const args=r.request().postDataJSON();
       expect(args).toEqual({p_user_id:uid[1],p_auth_id:ids[1],p_city:'jaipur',p_note:'Verified by Minglos'});
       await new Promise(resolve=>setTimeout(resolve,180));
       if(fail)return r.fulfill({status:400,json:{message:'Promotion unavailable'}});
       row.host_id=23;row.host_status='active';
       return r.fulfill({json:{created:true,host_id:23,email:'pending',whatsapp:'disabled'}});
     });
     await p.reload();
     const make=p.getByRole('button',{name:'Make New Host Member a host'});
     await expect(make).toBeVisible();
     for(const name of ['Unverified Member','Banned Member','Reapproval Member'])await expect(p.getByRole('button',{name:'Make '+name+' a host'})).toHaveCount(0);
     await make.click();
     let modal=p.getByRole('dialog',{name:'New Host Member'});
     await expect(modal.getByLabel('Host city')).toHaveValue('jaipur');
     const confirm=modal.getByRole('button',{name:'Confirm and make host'});
     await expect(confirm).toBeDisabled();
     await modal.getByLabel('Reason for promotion').fill('Verified by Minglos');
     await modal.getByRole('button',{name:'Cancel',exact:true}).click();
     expect(writes).toBe(0);
     await modal.getByRole('button',{name:'Make host',exact:true}).click();
     await modal.getByLabel('Reason for promotion').fill('Verified by Minglos');
     await confirm.click();
     await expect(modal.getByRole('alert')).toContainText('Host access could not be confirmed');
     await expect(confirm).toBeDisabled();
     await modal.getByRole('button',{name:'Close',exact:true}).click();
     await make.click();
     modal=p.getByRole('dialog',{name:'New Host Member'});
     await modal.getByLabel('Reason for promotion').fill('Verified by Minglos');
     fail=false;
     await modal.getByRole('button',{name:'Confirm and make host'}).dblclick({force:true});
     await expect(modal.getByRole('heading',{name:'Host access granted'})).toBeVisible();
     await expect(modal.getByText('Queued for delivery')).toBeVisible();
     await expect(modal.getByText('Sending is disabled')).toBeVisible();
     await expect(modal.getByText('Host desk is open. One in-app notification was sent.')).toBeVisible();
     expect(writes).toBe(2);
     await modal.getByRole('button',{name:'Close',exact:true}).click();
     await expect(make).toHaveCount(0);
     await expect(p.getByRole('row').filter({hasText:'New Host Member'}).locator('.user-role')).toHaveText('Host');
     expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
     await close(f);
   }
 });
 await check('open door list drops a cancelled guest and shows the newly approved guest on focus',async()=>{
   const f=await fixture(),p=f.page;
   const now=new Date();Object.assign(f.state.plans[3],{starts_at:now.toISOString(),starts_on:now.toISOString().slice(0,10),ends_at:new Date(+now+3600000).toISOString()});
   let guest='Guest A';
   await p.route('**/rpc/admin_plan_queue',route=>route.fulfill({json:[{request_id:91,display_name:guest,status:'approved',party_size:1}]}));
   await p.goto(base+'/admin/?tab=door');
   await expect(p.locator('.ci-row')).toContainText('Guest A');
   guest='Guest B';
   await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect(p.locator('.ci-row')).toContainText('Guest B');
   await expect(p.getByText('Guest A',{exact:true})).toHaveCount(0);
   await close(f);
 });
 async function hostMocks(f){
   const p=f.page, calls={insert:[],profile:[],application:null,fail:false};
   await p.route('**/rpc/my_host',r=>r.fulfill({json:null}));
   await p.route('**/host_applications*',async r=>{
     if(r.request().method()==='POST'){const body=r.request().postDataJSON();calls.insert.push(body);await new Promise(resolve=>setTimeout(resolve,250));
       if(calls.fail)return r.fulfill({status:500,json:{message:'Application unavailable'}});
       calls.application={id:1,city_slug:body.city_slug,status:'applied',team_note:null,created_at:new Date().toISOString()};return r.fulfill({status:201,body:''});}
     return r.fulfill({json:calls.application});
   });
   await p.route('**/user_private*',r=>{
     if(r.request().method()==='PATCH'){calls.profile.push(r.request().postDataJSON());return r.fulfill({json:[{user_id:uid[0]}]});}
     return r.fulfill({json:f.state.private[0]});
   });
   return calls;
 }
 for(const width of [320,390,1366]) await check('Host wizard one question at a time, validation, back and submission at '+width,async()=>{
   const f=await fixture({role:'member',width,initial:'/'}),p=f.page,calls=await hostMocks(f);
   await p.goto(base+'/host/');
   const form=p.locator('#host-application'),next=form.getByRole('button',{name:'Continue →'}),back=form.getByRole('button',{name:'← Back'}),skip=form.getByRole('button',{name:'Skip for now'});
   const at=async(n,id)=>{await expect(form.getByText('Step '+n+' of 6',{exact:true})).toBeVisible();await expect(form.locator('input,select,textarea')).toHaveCount(1);await expect(form.locator(id)).toBeVisible();expect(await form.locator('progress').evaluate(e=>e.value)).toBe(n-1);expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);};
   await at(1,'#h-name');await expect(form.locator('#h-name')).toHaveValue('Asha Test');await expect(back).toBeDisabled();
   await form.locator('#h-name').fill('');await next.click();await expect(form.getByRole('alert')).toContainText('Enter your full name');await at(1,'#h-name');
   await form.locator('#h-name').fill('Asha Creator');await next.click();await at(2,'#h-city');
   await form.locator('#h-city').selectOption('bhilwara');await back.click();await at(1,'#h-name');await expect(form.locator('#h-name')).toHaveValue('Asha Creator');await next.click();await at(2,'#h-city');await expect(form.locator('#h-city')).toHaveValue('bhilwara');
   if(process.env.HOST_WIZARD_SHOTS)await p.screenshot({path:path.join(process.env.HOST_WIZARD_SHOTS,'city-'+width+'.png')});
   await next.click();await at(3,'#h-phone');await form.locator('#h-phone').fill('123');await next.click();await expect(form.getByRole('alert')).toContainText('valid 10-digit mobile');await at(3,'#h-phone');await form.locator('#h-phone').fill('9876543210');await next.click();await at(4,'#h-email');
   await form.locator('#h-email').fill('not-an-email');await next.click();await expect(form.getByRole('alert')).toContainText('Check your email');await skip.click();await at(5,'#h-insta');
   await form.locator('#h-insta').fill('invalid name');await next.click();await expect(form.getByRole('alert')).toContainText('Instagram usernames');await skip.click();await at(6,'#h-why');
   expect(calls.insert).toHaveLength(0);expect(calls.profile).toHaveLength(0);
   await form.locator('#h-why').fill('I want to host board games.');
   if(process.env.HOST_WIZARD_SHOTS)await p.screenshot({path:path.join(process.env.HOST_WIZARD_SHOTS,'final-'+width+'.png')});
   const submit=form.getByRole('button',{name:'Submit application →'});
   calls.fail=true;await submit.click();await expect(form.getByRole('alert')).toContainText('Application unavailable');await expect(form.locator('#h-why')).toHaveValue('I want to host board games.');
   calls.fail=false;await submit.dblclick();await expect(p.getByRole('list',{name:'Application progress'})).toBeVisible();
   expect(calls.insert).toHaveLength(2);expect(calls.insert[1]).toEqual({city_slug:'bhilwara',pitch:'I want to host board games.'});
   expect(calls.profile[0]).toMatchObject({full_name:'Asha Creator',phone:'+919876543210'});
   expect(calls.profile[0]).not.toHaveProperty('email');expect(calls.profile[0]).not.toHaveProperty('instagram_url');await close(f);
 });
 await check('Host wizard verified phone and optional blank submission',async()=>{
   const f=await fixture({role:'member',verified:true,initial:'/'}),p=f.page,calls=await hostMocks(f);await p.goto(base+'/host/');
   const form=p.locator('#host-application'),next=form.getByRole('button',{name:'Continue →'});await next.click();await form.locator('#h-city').selectOption('jaipur');await next.click();
   await expect(form.locator('#h-phone')).toHaveAttribute('readonly','');await expect(form.locator('#h-phone')).toHaveValue('9876543210');await next.click();await form.getByRole('button',{name:'Skip for now'}).click();await form.getByRole('button',{name:'Skip for now'}).click();
   await form.getByRole('button',{name:'Submit application →'}).click();await expect(p.getByRole('list',{name:'Application progress'})).toBeVisible();expect(calls.insert).toEqual([{city_slug:'jaipur',pitch:null}]);expect(calls.profile).toHaveLength(0);await close(f);
 });
 await check('Host wizard guest login draft restores the final step without submitting',async()=>{
   const f=await fixture({logged:false,role:'member',initial:'/'}),p=f.page,calls=await hostMocks(f);await p.goto(base+'/host/');
   const form=p.locator('#host-application'),next=form.getByRole('button',{name:'Continue →'});
   await form.locator('#h-name').fill('Guest Creator');await next.click();await form.locator('#h-city').selectOption('jaipur');await next.click();await form.locator('#h-phone').fill('9876543210');await next.click();await form.getByRole('button',{name:'Skip for now'}).click();await form.getByRole('button',{name:'Skip for now'}).click();await form.locator('#h-why').fill('Guest idea');
   await form.getByRole('button',{name:'Submit application →'}).click();await expect(p).toHaveURL(/login/);expect(calls.insert).toHaveLength(0);
   // Simulate the existing authentication return with an isolated session, no real Google login.
   await p.evaluate(s=>localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s)),session());
   await p.goto(base+'/host/');await expect(form.getByText('Step 6 of 6')).toBeVisible();await expect(form.locator('#h-why')).toHaveValue('Guest idea');expect(calls.insert).toHaveLength(0);await expect(form.locator('h2')).toBeFocused();await form.getByRole('button',{name:'← Back'}).click();await expect(form.locator('#h-insta')).toHaveValue('');await form.getByRole('button',{name:'← Back'}).click();await expect(form.locator('#h-email')).toHaveValue('');await next.click();
   await next.click();await form.getByRole('button',{name:'Submit application →'}).click();await expect(p.getByRole('list',{name:'Application progress'})).toBeVisible();expect(calls.insert).toEqual([{city_slug:'jaipur',pitch:'Guest idea'}]);await close(f);
 });
 await check('host tracker shows Applied, Call and Approved for current and legacy applications', async () => {
   const f = await fixture({role:'member',initial:'/host/'}), p = f.page;
   let status = 'applied';
   await p.route('**/rpc/my_host', r => r.fulfill({body:'null',contentType:'application/json'}));
   await p.route('**/host_applications*', r => r.fulfill({json:{
     id:1,city_slug:'jaipur',status,team_note:'Keep this note',created_at:'2026-12-01',
   }}));
   for (const [stored, label] of [['applied','Applied'],['shortlisted','Applied'],['waitlisted','Applied'],['call_scheduled','Call'],['trial','Call']]) {
     status = stored;
     await p.goto(base + '/host/');
     const track = p.getByRole('list',{name:'Application progress'});
     await expect(track.locator('.lbl')).toHaveText(['Applied','Call','Approved']);
     await expect(track.locator('[aria-current="step"] .lbl')).toHaveText(label);
     await expect(p.getByText('Keep this note')).toBeVisible();
   }
   await close(f);
 });
 await check('host admin records a call before a single main admin approval', async () => {
   const f = await fixture(), p = f.page;
   let status = 'applied', approvals = 0;
   await p.route('**/rpc/admin_host_applications', r => r.fulfill({json:[{
     id:18,display_name:'Applicant',city_slug:'jaipur',status,profile_score:40,created_at:'2026-12-01',
     host_id:status === 'approved' ? 40 : null,
   }]}));
   await p.route('**/host_applications?*', r => {status=r.request().postDataJSON().status;return r.fulfill({json:[{id:18}]});});
   await p.route('**/rpc/admin_approve_host_application', r => {
     approvals++;status='approved';return r.fulfill({json:'Applicant'});
   });
   await p.goto(base+'/admin/?tab=hosts');
   await p.getByRole('button',{name:/Applications/}).click();
   await p.getByRole('button',{name:/Applicant.*No event yet/}).click();
   const review=p.getByRole('dialog',{name:'Review application'});
   await expect(review).toBeVisible();
   await expect(review.getByRole('button',{name:/Approve as host/})).toHaveCount(0);
   await expect(review.getByRole('button',{name:/shortlist|trial/i})).toHaveCount(0);
   await review.getByRole('button',{name:'Schedule call'}).click();
   await review.getByRole('button',{name:/Approve as host/}).click();
   await p.getByRole('radio',{name:/No event for now/}).click();
   await p.getByRole('button',{name:/Make them a host/}).click();
   await expect(review.getByRole('link',{name:/Host profile/})).toBeVisible();
   expect(approvals).toBe(1);
   await close(f);
 });
 await check('host access and application failures offer Retry and recover', async () => {
   const f = await fixture({role: 'member',initial:'/host/'}), p = f.page;
   let failAccess = true, failApplication = true, host = null;
   await p.route('**/rpc/my_host', r => r.fulfill({
     status: failAccess ? 503 : 200, contentType: 'application/json',
     body: JSON.stringify(failAccess ? {message: 'Offline'} : host),
   }));
   await p.route('**/host_applications*', r => r.fulfill({
     status: failApplication ? 403 : 200, contentType: 'application/json',
     body: JSON.stringify(failApplication ? {message: 'Offline'} : null),
   }));
   await p.goto(base + '/host/');
   const apply = p.getByRole('button', {name: 'Continue →', exact:true});
   const retry = p.getByRole('button', {name:'Retry', exact:true});
   await expect(p.getByRole('alert').filter({hasText:'host access'})).toBeVisible();
   await expect(apply).toHaveCount(0);
   failAccess = false;
   await retry.click();
   await expect(p.getByRole('alert').filter({hasText:'host application'})).toBeVisible();
   await expect(apply).toHaveCount(0);
   failApplication = false;
   await retry.click();
   await expect(apply).toBeVisible();
   failAccess = true;
   await p.reload();
   await expect(retry).toBeVisible();
   host = {id:74, name:'Test Host', city_slug:'jaipur', status:'active', reviews:0};
   failAccess = false;
   await retry.click();
   await expect(p.getByText('Host Studio · Verified host', {exact:true})).toBeVisible();
   await close(f);
 });
 for(const width of [320,393,1280]) await check('host completed events summary '+width,async()=>{
   const f=await fixture({role:'member',width,sameOriginMock:true,initial:null}),p=f.page;
   const host={id:74,name:'Test Host',city_slug:'jaipur',status:'active',reviews:4,avg_rating:5,bio:'Test'};
   const event={...f.state.plans[1],host_id:74,title:'Completed mountain meetup',display_status:'completed',seats:8,confirmed:8,attended:8,pending:0};
   const upcoming={...f.state.plans[3],host_id:74,title:'Upcoming board meetup',display_status:'active',confirmed:3,attended:0,pending:1};
   const cancelled={...event,id:809,plan_ref:'cancelled-809',title:'Cancelled meetup',status:'cancelled',display_status:'cancelled',confirmed:0,attended:0};
   const draft={...upcoming,id:810,plan_ref:'draft-810',title:'Draft meetup',status:'draft',display_status:'draft',confirmed:0,pending:0};
   let rows=[event,upcoming,cancelled,draft];
   f.state.mockHost=host; f.state.mockEvents=rows;
   await p.goto(base+'/host/?dashboard=1');
   await expect(p.locator('.hd-head')).toBeVisible({timeout:20000});
   const stat=(label)=>p.locator('.hs-overview-stats > div').filter({has:p.getByText(label,{exact:true})}).locator('strong');
   await expect(stat('Completed events')).toHaveText('1');
   await expect(stat('Guests attended')).toHaveText('8');
   await expect(stat('Upcoming events')).toHaveText('1');
   await expect(stat('Confirmed upcoming guests')).toHaveText('3');
   const save=async(name)=>{if(process.env.HOST_SCREENSHOTS)await p.screenshot({path:path.join(process.env.HOST_SCREENSHOTS,name+'-'+width+'.png')});};
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await save('overview');
   await p.getByRole('navigation',{name:'Host workspace'}).getByRole('button',{name:/My events/}).click();
   const completed=p.locator('.hs-event-counts').getByRole('button',{name:/Completed/});
   await expect(completed).toContainText('1');
   await completed.click();
   await expect(p.locator('.hd-ev')).toHaveCount(1);
   await expect(p.locator('.hd-ev')).toContainText('8 guests attended');
   await expect(p.locator('.hd-ev')).not.toContainText(/seats left|who.s coming/i);
   await expect(p.locator('.hd-group-heading')).toContainText('Completed');
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await save('completed');
   await p.getByLabel('My event status').selectOption('cancelled');
   await expect(p.locator('.hd-ev')).toHaveCount(1);
   await expect(p.locator('.hd-group-heading')).toContainText('Cancelled');
   await p.getByLabel('My event status').selectOption('active');
   await expect(p.locator('.hd-ev')).toHaveCount(1);
   await expect(p.locator('.hd-ev')).toContainText('seats left');
   await p.getByLabel('My event status').selectOption('draft');
   await expect(p.locator('.hd-ev')).toContainText('Draft meetup');
   f.state.mockEvents=rows=[{...event,attended:7},...rows.slice(1)];
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await p.getByRole('button',{name:'Overview',exact:true}).click();
   await expect(stat('Guests attended')).toHaveText('7');
   const older=Array.from({length:11},(_,i)=>({...event,id:900+i,plan_ref:'older-'+i,title:'Older meetup '+i,attended:0,confirmed:0,starts_at:new Date(Date.parse(event.starts_at)-(i+1)*86400000).toISOString(),ends_at:new Date(Date.parse(event.ends_at)-(i+1)*86400000).toISOString()}));
   f.state.mockEvents=rows=[...rows,...older];
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await expect(stat('Completed events')).toHaveText('12');
   await p.getByRole('button',{name:/Last completed event/}).click();
   await expect(p.locator('.hd-ev')).toHaveCount(10);
   await expect(p.locator('.hd-ev').first()).toContainText('Completed mountain meetup');
   await p.getByLabel('Sort events').selectOption('soon');
   await expect(p.locator('.hd-ev').first()).toContainText('Older meetup 10');
   await p.getByLabel('Sort events').selectOption('recent');
   await expect(p.locator('.hd-ev').first()).toContainText('Completed mountain meetup');
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 for(const width of [320,393,1280]) await check('compact host profile '+width,async()=>{
   const f=await fixture({role:'member',width,sameOriginMock:true,initial:null}),p=f.page;
   const host={id:74,name:'Asha Verma',city_slug:'jaipur',status:'active',reviews:4,avg_rating:5,bio:'Friendly meetups and weekend trips.'};
   f.state.mockHost=host;
   f.state.mockPublicHost={...host,city:'jaipur',photo_url:null,gallery:[],reviews:[{rating:5,comment:'Wonderful meetup with a lovely group.',first_name:'Guest',event:'Mountain meetup',at:new Date().toISOString()}],events:[]};
   await p.goto(base+'/host-profile/?id=74');
   await expect(p.getByRole('heading',{name:host.name,exact:true})).toBeVisible({timeout:15000});
   await expect(p.getByRole('link',{name:'Edit host profile'})).toBeVisible();
   await expect(p.getByRole('link',{name:'Host Dashboard',exact:true}).last()).toBeVisible();
   const measure=()=>p.locator('.hp2').evaluate(el=>{const r=x=>el.querySelector(x).getBoundingClientRect();return {cover:r('.hp2-cover').height,avatar:r('.hp2-av').width,head:r('.hp2-head').height,stats:r('.hp2-stats').height,statsBottom:r('.hp2-stats').bottom,overflow:document.documentElement.scrollWidth-innerWidth}});
   await expect.poll(async()=>Math.abs(await p.locator('.hp2-av').evaluate(e=>e.getBoundingClientRect().width-e.offsetWidth)),{timeout:5000}).toBeLessThan(1);
   const m=await measure();
   console.log('PROFILE_LAYOUT',width,JSON.stringify(m));
   if(width<600){expect(m.cover).toBeLessThanOrEqual(140);expect(m.avatar).toBeLessThanOrEqual(80);expect(m.head).toBeLessThanOrEqual(180);expect(m.stats).toBeLessThanOrEqual(160);}
   else expect(m.cover).toBeLessThanOrEqual(245);
   expect(m.overflow).toBeLessThanOrEqual(1);
   await expect(p.locator('.hp2-stat')).toHaveCount(4);
   await expect(p.locator('.hp2-list')).toContainText('Wonderful meetup');
   if(process.env.HOST_SCREENSHOTS)await p.screenshot({path:path.join(process.env.HOST_SCREENSHOTS,'profile-own-'+width+'.png')});
   f.state.mockHost=null;
   await p.reload();
   await expect(p.getByRole('heading',{name:host.name,exact:true})).toBeVisible({timeout:15000});
   await expect(p.locator('.hp2-cta').getByRole('link',{name:'Edit host profile'})).toHaveCount(0);
   await expect(p.locator('.hp2-cta').getByRole('button',{name:/Share/})).toBeVisible();
   expect((await measure()).overflow).toBeLessThanOrEqual(1);
   if(process.env.HOST_SCREENSHOTS)await p.screenshot({path:path.join(process.env.HOST_SCREENSHOTS,'profile-public-'+width+'.png')});
   await close(f);
 });
 for(const width of [320,820]) await check('compact host profile long content '+width,async()=>{
   const f=await fixture({role:'member',width,sameOriginMock:true,initial:null}),p=f.page;
   const host={id:74,name:'AshaVermaLongNameForResponsiveHostProfileTesting',city_slug:'jaipur',status:'active',avg_rating:5,bio:'A'.repeat(250)};
   f.state.mockHost=host;
   const next=f.state.plans[3];Object.assign(next,{host_id:74,verified:true});
   f.state.mockPublicHost={...host,city:'jaipur',photo_url:null,gallery:[],reviews:[{rating:5,comment:'R'.repeat(250),first_name:'LongReviewNameWithoutSpaces',event:'Mountain meetup',at:new Date().toISOString()}],events:[]};
   await p.goto(base+'/host-profile/?id=74');
   await expect(p.getByRole('heading',{name:host.name,exact:true})).toBeVisible({timeout:20000});
   await expect(p.locator('.hp2-cta').getByRole('link',{name:'Edit host profile'})).toBeVisible();
   await expect(p.locator('.hp2-cta').getByRole('link',{name:'See plans'})).toBeVisible();
   const measureChecks=()=>p.locator('.hp2').evaluate(el=>{
     const r=el.getBoundingClientRect(), selectors='.hp2-id h1,.hp2 .mg-breadcrumb [aria-current],.hp2-bio p,.hp2-list .top b,.hp2-list p,.hp2-cta .btn,.hp2-stat';
     return [...el.querySelectorAll(selectors)].map(e=>{const b=e.getBoundingClientRect();return {outside:b.left<r.left-1||b.right>r.right+1,overflow:e.scrollWidth>e.clientWidth+1,short:e.matches('.hp2-cta .btn')&&b.height<43.5};});
   });
   await expect.poll(async()=> (await measureChecks()).every(c=>!c.outside&&!c.overflow&&!c.short),{timeout:5000}).toBe(true);
   if(process.env.HOST_SCREENSHOTS)await p.screenshot({path:path.join(process.env.HOST_SCREENSHOTS,'profile-long-'+width+'.png')});
   await close(f);
 });
 for(const width of [390,1280]) await check('host studio mock '+width,async()=>{
   const f=await fixture({role:'member',width,initial:'/host/'}),p=f.page;
   const host={id:74,name:'Test Host',city_slug:'jaipur',status:'active',reviews:3,avg_rating:4.8,bio:'Test'};
   const ev={...f.state.plans[3],host_id:74,title:'Host board games',display_status:'active',confirmed:3,attended:1,pending:2,req_id:null,req_no:null,req_status:null,req_remark:null};
   const drafts=[{...ev,id:805,plan_ref:'draft-805',title:'Host draft',status:'draft',display_status:'draft',confirmed:0}];
   const hidden={...ev,id:806,plan_ref:'hidden-806',title:'Hidden host meetup'};
   const past={...f.state.plans[1],host_id:74,title:'Past host jamming',category:'music',display_status:'completed',seats:50,price:0,price_type:'free'};
   let savedDraft, submitted;
   let guestFail=true,tickets=[],writes=[],guestRequests=[{request_id:12,full_name:'Confirmed Guest',display_name:'Guest',party_size:2,status:'approved'},{request_id:13,full_name:'Arrived Guest',display_name:'Arrived',party_size:1,status:'attended'},{request_id:14,display_name:'Pending Guest',party_size:1,status:'pending',can_review:true}];
   await p.route('**/rpc/my_host',r=>r.fulfill({json:host}));
   await p.route('**/rpc/host_my_events',r=>r.fulfill({json:[ev,...drafts,hidden,past,...(submitted?[submitted]:[])]}));
   await p.route('**/rpc/event_extras',r=>r.fulfill({json:(r.request().postDataJSON().p_ids||[]).map(id=>({id,is_active:id!==806,event_type:'Boards & Chai',image_url:'/qa-images/p1.svg',maps_url:null,address:id===past.id?'Old private venue':null,landmark:null,meeting_point:null}))}));
   await p.route('**/rpc/host_save_event_draft',r=>{savedDraft=r.request().postDataJSON();return r.fulfill({json:807});});
   await p.route('**/rpc/host_submit_event',r=>{
     expect(r.request().postDataJSON().p_id).toBe(807);
     submitted={...ev,...savedDraft.p_payload,id:807,plan_ref:'new-807',status:'pending',display_status:'pending',req_no:'HOST-807'};
     return r.fulfill({json:'HOST-807'});
   });
   await p.route('**/rpc/plan_attendance_pilot',r=>r.fulfill({json:null}));
   await p.route('**/rpc/seat_review_availability',r=>r.fulfill({json:{capacity:12,available_seats:9,review_open:true}}));
   await p.route('**/rpc/host_seat_requests',r=>r.fulfill({status:guestFail?503:200,json:guestFail?{message:'Offline'}:guestRequests}));
   await p.route('**/rpc/review_event_seat_request',r=>{const b=r.request().postDataJSON();assertHostDecision(b);guestRequests=guestRequests.map(g=>g.request_id===b.p_id?{...g,status:b.p_decision,can_review:false}:g);return r.fulfill({json:{outcome:b.p_decision,available_seats:8}});});
   function assertHostDecision(b){if(b.p_id!==14||b.p_ref!==ev.plan_ref||b.p_expected_status!=='pending'||b.p_party_size!==1||b.p_decision!=='approved')throw Error('Invalid host decision');}
   await p.route('**/rpc/host_support_list',r=>r.fulfill({json:tickets}));
   await p.route('**/rpc/host_create_support',r=>{writes.push(r.request().postDataJSON());tickets=[{id:42,kind:'Event change',message:'Move the venue',status:'open',created_at:new Date().toISOString()}];return r.fulfill({json:42});});
   await p.reload();
   await expect(p.getByText('Host Studio · Verified host')).toBeVisible();
   await expect(p.locator('.hs-next')).toContainText('Host board games');
   ev.pending=4;
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await expect(p.locator('.hs-next')).toContainText('4 new requests');
   await p.getByRole('button',{name:'My events',exact:true}).click();
   await p.getByLabel('My event status',{exact:true}).selectOption('inactive');
   await expect(p.locator('.hd-ev')).toHaveCount(1);
   await expect(p.locator('.hd-ev')).toContainText('Hidden host meetup');
   await p.getByLabel('My event status',{exact:true}).selectOption('active');
   await expect(p.locator('.hd-ev')).toHaveCount(1);
   await expect(p.locator('.hd-ev')).toContainText('Host board games');
   await p.getByLabel('My event status',{exact:true}).selectOption('all');
   await p.getByRole('textbox',{name:'Search my events'}).fill('draft');
   await expect(p.locator('.hd-ev')).toHaveCount(1);
   await expect(p.locator('.hd-ev')).toContainText('Host draft');
   await p.getByRole('textbox',{name:'Search my events'}).fill('');
   await p.getByRole('navigation',{name:'Host workspace'}).getByRole('button',{name:'Guests',exact:true}).click();
   await expect(p.getByRole('alert').filter({hasText:'Guest list could not load'})).toBeVisible();
   guestFail=false;
   await p.getByRole('button',{name:'Retry',exact:true}).click();
   await expect(p.getByText('Confirmed Guest',{exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Approve',exact:true}).click();
   await expect(p.getByRole('status').filter({hasText:'Approved ✓'})).toBeVisible();
   await expect(p.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);
   await p.getByLabel('Guest status').selectOption('attended');
   await expect(p.getByText('Confirmed Guest',{exact:true})).toHaveCount(0);
   await expect(p.getByText('Arrived Guest',{exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Overview',exact:true}).click();
   const create=()=>p.getByRole('button',{name:'Create an event',exact:false}).click();
   await create();
   const chooser=p.getByRole('dialog',{name:'Create an event'});
   await expect(chooser.getByRole('button',{name:/Use a template/})).toBeVisible();
   await chooser.getByRole('button',{name:/Copy a past event/}).click();
   await chooser.getByRole('searchbox',{name:'Search past events'}).fill('jamming');
   await chooser.getByRole('button',{name:'Copy Past host jamming'}).click();
   const dialog=p.getByRole('dialog',{name:'Propose an event'});
   await expect(dialog.getByLabel('Title *',{exact:true})).toHaveValue('Past host jamming');
   const next=dialog.getByRole('button',{name:'Continue →'});
   await next.click();
   await expect(dialog.getByLabel('Area *',{exact:true})).toHaveValue('');
   await expect(dialog.getByLabel('Full address',{exact:true})).toHaveValue('');
   await expect(dialog.getByLabel('Starts (IST) *',{exact:true})).toHaveValue('');
   await next.click();
   await expect(dialog.getByLabel('Area *',{exact:true})).toBeFocused();
   await expect(dialog.getByRole('alert')).toContainText('Area');
   await dialog.getByLabel('Area *',{exact:true}).fill('New area');
   await dialog.getByLabel('Full address',{exact:true}).fill('New venue, first floor');
   const time=hours=>new Date(Date.now()+hours*3600000+5.5*3600000).toISOString().slice(0,16);
   await dialog.getByLabel('Starts (IST) *',{exact:true}).fill(time(48));
   await dialog.getByLabel('Ends (IST) *',{exact:true}).fill(time(47));
   await next.click();
   await expect(dialog.getByRole('alert')).toContainText('End time must be after');
   await dialog.getByLabel('Ends (IST) *',{exact:true}).fill(time(50));
   await next.click();
   await expect(dialog.getByLabel('Seats *',{exact:true})).toHaveValue('50');
   await next.click();
   await expect(dialog.getByText('Event preview',{exact:true})).toBeVisible();
   await expect(dialog.getByText(/^Booking closes /)).toBeVisible();
   await expect(dialog.getByText('50 seats · Free',{exact:true})).toBeVisible();
   await dialog.getByRole('button',{name:'Edit place and time'}).click();
   await expect(dialog.getByLabel('Area *',{exact:true})).toHaveValue('New area');
   await dialog.getByRole('button',{name:/4. Review/}).click();
   await dialog.getByRole('button',{name:'Send to the team →'}).click();
   await expect(p.getByRole('heading',{name:/Waiting for the team/})).toBeVisible();
   expect(savedDraft).toMatchObject({p_id:null,p_payload:{title:'Past host jamming',area:'New area',address:'New venue, first floor',seats:50}});

   await create();
   await chooser.getByRole('button',{name:/Start fresh/}).click();
   await dialog.getByLabel('Title *',{exact:true}).fill('Unfinished local event');
   await dialog.getByLabel('Event type',{exact:true}).selectOption('Boards & Chai');
   await next.click();
   await expect(dialog.getByLabel('Area *',{exact:true})).toBeVisible();
   await dialog.getByRole('button',{name:'Save draft',exact:true}).click();
   await expect(dialog).toHaveCount(0);
   await expect(p.getByText('Unfinished drafts on this device')).toBeVisible();
   await p.reload();
   await p.getByRole('button',{name:'Resume',exact:true}).click();
   await expect(dialog.getByRole('button',{name:/Place & time/})).toHaveAttribute('aria-current','step');
   await dialog.getByRole('button',{name:/1. Details/}).click();
   await expect(dialog.getByLabel('Title *',{exact:true})).toHaveValue('Unfinished local event');
   await dialog.getByLabel('Close',{exact:true}).click();
   await p.getByRole('button',{name:'Discard changes',exact:true}).click();
   await create();
   await chooser.getByRole('button',{name:/Use a template/}).click();
   await expect(p.getByRole('button',{name:'Templates',exact:true})).toHaveAttribute('aria-pressed','true');
   await p.getByRole('button',{name:'Use template',exact:true}).first().click();
   await expect(dialog.getByLabel('Title *',{exact:true})).not.toHaveValue('');
   await dialog.getByLabel('Close',{exact:true}).click();
   await p.getByRole('button',{name:'Discard changes',exact:true}).click();
   await p.getByRole('button',{name:'Help',exact:true}).click();
   await p.getByLabel('Describe your request').fill('Move the venue');
   await p.getByRole('button',{name:'Submit support request'}).click();
   await expect(p.getByText('HOST-S42 · Event change')).toBeVisible();
   expect(writes).toHaveLength(1);
   expect(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
   await close(f);
 });
 await check('host support admin reply uses the dedicated RPC',async()=>{
   const f=await fixture({initial:'/admin/?tab=host-support'}),p=f.page;
   let ticket={id:42,host_name:'Test Host',plan_ref:'memory-804',kind:'Event change',message:'Move the venue',status:'open',created_at:new Date().toISOString(),team_note:null},writes=[];
   await p.route('**/rpc/admin_host_support_list',r=>r.fulfill({json:[ticket]}));
   await p.route('**/rpc/admin_update_host_support',r=>{const body=r.request().postDataJSON();writes.push(body);ticket={...ticket,status:body.p_status,team_note:body.p_note};return r.fulfill({json:null});});
   await p.reload();
   await p.getByRole('button',{name:'Review request'}).click();
   await p.getByLabel('Status',{exact:true}).selectOption('in_review');
   await p.getByLabel('Reply to host').fill('Checking venue');
   await p.getByRole('button',{name:'Save update'}).click();
   await expect(p.getByText('Team response: Checking venue')).toBeVisible();
   expect(writes).toEqual([{p_id:42,p_status:'in_review',p_note:'Checking venue'}]);
   await close(f);
 });
 for(const width of [390,1366])await check('manual UPI admin approval message and final confirmation '+width,async()=>{
   const f=await fixture({width}),p=f.page,s=f.state;
   try{
     Object.assign(s.plans[3],{host_id:17,host_name:'Riya',verified:true,payment_mode:'whatsapp'});s.seats[0].phone='+919876543210';
     await p.reload();
     await p.getByRole('button',{name:/Review request for Test Guest/}).click();
     await p.getByRole('button',{name:'Approve',exact:true}).click();
     const panel=p.getByRole('region',{name:'Manual UPI payment'});
     await expect(panel).toBeVisible();
     const link=panel.getByRole('link',{name:'Open WhatsApp payment message'});
     await expect(link).toBeVisible();
     const href=new URL(await link.getAttribute('href'));
     expect(href.searchParams.get('phone')).toBe('919876543210');
     expect(href.searchParams.get('text')).toContain('booking #91');
     expect(href.searchParams.get('text')).toContain('You do not need to enter a transaction number');
     await expect(panel.getByRole('link',{name:'Open email draft'})).toBeVisible();
     expect(s.seats[0].paid_at).toBeNull();
     await panel.getByRole('button',{name:'Mark instructions shared'}).click();
     await expect(panel).toContainText('Marked as manually shared');
     const confirm=panel.getByRole('button',{name:'Verify payment & confirm seat'});
     await expect(confirm).toBeDisabled();
     await panel.getByLabel('Bank transaction reference (admin only)').fill('123456789012');
     await expect(confirm).toBeDisabled();
     await panel.getByRole('checkbox',{name:/I matched this booking/}).check();
     expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
     await confirm.click();
     await expect.poll(()=>s.seats[0].paid_at).not.toBeNull();
     expect(s.manualActions.filter(x=>x.p_action==='confirm')).toHaveLength(1);
   }finally{await close(f)}
 });
 for(const [party,paise] of [[1,99900],[2,499900],[4,999900]])await check('BollyTech admin verifies '+party+' guest payment',async()=>{
   const f=await fixture({width:party===4?1366:390,initial:null}),p=f.page,s=f.state;
   try{
     const planRef='x1139-bhilwara-20261226';
     Object.assign(s.plans[3],{plan_ref:planRef,title:'BollyTech Pre-New Year Party',price:999,host_id:17,host_name:'Riya',verified:true,payment_mode:'whatsapp'});
     Object.assign(s.seats[0],{plan_ref:planRef,status:'approved',party_size:party});
     const photo=(await require('sharp')({create:{width:210,height:100,channels:3,background:'#eeeeee'}}).jpeg().toBuffer()).toString('base64');
     const staged={onsite:true,qr_ready:true,state:'reported',paise,available:true,prepared:true,reported_at:new Date().toISOString()};
     const calls=[];
     await p.route('**/rpc/review_seat_proof',r=>r.fulfill({json:{photo,token:'isolated-proof',submitted:new Date().toISOString()}}));
     await p.route('**/rpc/manual_seat_payment',async r=>{
       const payload=r.request().postDataJSON();
       if(payload.p_action!=='confirm')return r.fulfill({json:staged});
       calls.push(payload);
       s.seats[0].paid_at=new Date().toISOString();
       s.seats[0].paid_amount=payload.p_paise;
       return r.fulfill({json:{onsite:true,state:'confirmed',paise,available:false}});
     });
     await p.goto(base+'/admin/?tab=requests');
     await p.getByRole('button',{name:/Awaiting payment/}).click();
     await p.getByRole('button',{name:/View request for Test Guest/}).click();
     const panel=p.getByRole('region',{name:'Manual UPI payment'});
     await expect(panel).toBeVisible();
     await expect(panel.getByRole('link',{name:/WhatsApp payment/})).toHaveCount(0);
     await panel.getByRole('button',{name:'View payment screenshot'}).click();
     await expect(panel.getByRole('img',{name:'Private payment screenshot'})).toBeVisible();
     const confirm=panel.getByRole('button',{name:'Verify payment & release entry QR'});
     await expect(confirm).toBeDisabled();
     await panel.getByLabel('Bank transaction reference (admin only)').fill('123456789012');
     await expect(confirm).toBeDisabled();
     await panel.getByRole('checkbox',{name:/matched/}).check();
     await confirm.click();
     await expect.poll(()=>s.seats[0].paid_amount).toBe(paise);
     expect(calls).toEqual([{p_id:91,p_action:'confirm',p_reference:'123456789012',p_paise:paise}]);
   }finally{await close(f)}
 });
 await check('seat request failure offers Retry and recovers without fake empty state',async()=>{const f=await fixture(),{page:p,state:s}=f;s.requestsFail=true;await p.reload();await expect(p.getByRole('alert').filter({hasText:'Couldn’t load seat requests'})).toBeVisible();s.requestsFail=false;await p.getByRole('button',{name:'Retry',exact:true}).click();await expect(p.locator('.rq-id')).toContainText('Test Guest');await close(f)});
 await check('approval stays blocked until a verified host and meeting details are present',async()=>{const f=await fixture(),{page:p,state:s}=f;await p.getByRole('button',{name:/Review request for Test Guest/}).click();const d=p.getByRole('dialog',{name:'Request details'});await expect(d.getByRole('button',{name:'Approve',exact:true})).toBeDisabled();await expect(d.getByText(/Assign a verified host before approving requests/)).toBeVisible();expect(s.updates).toHaveLength(0);Object.assign(s.plans[3],{host_id:17,host_name:'Riya',verified:false});await p.reload();await p.getByRole('button',{name:/Review request for Test Guest/}).click();await expect(d.getByRole('button',{name:'Approve',exact:true})).toBeDisabled();await expect(d.getByText(/Confirm the event’s venue and meeting point/)).toBeVisible();expect(s.updates).toHaveLength(0);await close(f)});
 await check('seat approval double-click writes once and failure permits retry',async()=>{const f=await fixture(),{page:p,state:s}=f;Object.assign(s.plans[3],{host_id:17,host_name:'Riya',verified:true});await p.reload();await p.getByRole('button',{name:/Review request for Test Guest/}).click();const d=p.getByRole('dialog',{name:'Request details'});await d.getByRole('button',{name:'Approve',exact:true}).dblclick();await expect.poll(()=>s.updates.length).toBe(1);await expect(d.locator('.rq-st')).toContainText('Approved');expect(s.seats[0].status).toBe('approved');await close(f)});
 await check('seat update error retains request and unlocks retry',async()=>{const f=await fixture(),{page:p,state:s}=f;Object.assign(s.plans[3],{host_id:17,host_name:'Riya',verified:true});await p.reload();await p.getByRole('button',{name:/Review request for Test Guest/}).click();const d=p.getByRole('dialog',{name:'Request details'});s.updateFail=true;await d.getByRole('button',{name:'Approve',exact:true}).click();await expect(d.getByText("Couldn't update: Unavailable",{exact:true})).toBeVisible();expect(s.seats[0].status).toBe('pending');s.updateFail=false;await d.getByRole('button',{name:'Approve',exact:true}).click();await expect(d.locator('.rq-st')).toContainText('Approved');expect(s.updates.length).toBe(2);await close(f)});
 await check('WhatsApp drafts on mobile follow the approved booking with current timing and venue release',async()=>{
   const f=await fixture({width:390}),{page:p,state:s,ctx}=f;
   Object.assign(s.plans[3],{host_id:17,host_name:'Riya',price:0,price_type:'free'});
   const venue='Domis Cafe, opposite Shivaji Park';
   const maps='https://maps.app.goo.gl/test-minglos';
   await p.route('**/rpc/my_event_location',r=>r.fulfill({json:{allowed:true,address:venue,maps_url:maps+'?g_st=ic'}}));
   const opened=[];
   await ctx.route('https://api.whatsapp.com/send?**',r=>{opened.push(new URL(r.request().url()).searchParams.get('text'));return r.fulfill({body:'Isolated draft test'});});
   const phone=process.env.WA_TEST_PHONE||'+919876543210';
   Object.assign(s.seats[0],{phone});
   await p.reload();
   await p.getByRole('button',{name:/Review request for Test Guest/}).click();
   const approval=p.getByRole('link',{name:'Send approval on WhatsApp'});
   const reminder=p.getByRole('link',{name:'Send reminder on WhatsApp'});
   await expect(approval).toHaveCount(0);
   await p.getByRole('button',{name:'Approve',exact:true}).click();
   await expect(approval).toBeVisible();
   for (const action of [approval,reminder]) {
     const draft=new URL(await action.getAttribute('href'));
     expect(draft.origin).toBe('https://api.whatsapp.com');
     expect(draft.pathname).toBe('/send');
     expect(draft.searchParams.get('phone')).toBe(phone.replace(/\D/g,''));
     expect(draft.searchParams.get('text')).toContain('Boards & Chai');
     expect(await action.getAttribute('rel')).toBe('noopener noreferrer');
   }
   const initialApproval=new URL(await approval.getAttribute('href')).searchParams.get('text');
   expect(initialApproval).toContain('Hey! 💚 Team Minglos here.');
   expect(initialApproval).toContain('🎟️ Your Plans & Passes:\nhttps://minglos.in/saved/');
   expect(initialApproval).not.toContain(venue);
   expect(initialApproval).not.toContain(maps);
   const includeVenue=p.getByRole('checkbox',{name:'Include the exact venue in this approval draft'});
   await includeVenue.check();
   const earlyApproval=new URL(await approval.getAttribute('href')).searchParams.get('text');
   expect(earlyApproval).toContain(venue);
   expect(earlyApproval).toContain(maps);
   expect(earlyApproval).not.toContain('g_st');
   await includeVenue.uncheck();

   const start=Date.parse(s.plans[3].starts_at);
   await p.clock.setFixedTime(start-134*60000);
   await reminder.click();
   await expect.poll(()=>opened.length).toBe(1);
   expect(opened[0].split('\n')).toHaveLength(2);
   expect(opened[0]).toContain('2 hours to go for Boards & Chai');
   expect(opened[0]).toContain('💚');
   expect(opened[0]).toContain('✨');

   await p.clock.setFixedTime(start-105*60000);
   await approval.click();
   await expect.poll(()=>opened.length).toBe(2);
   expect(opened[1]).toContain('💚');
   expect(opened[1]).toContain('🎟️');
   expect(opened[1]).toContain('📅');
   expect(opened[1]).toContain('📍');
   expect(opened[1]).toContain('🗺️');
   expect(opened[1]).toContain(venue);
   expect(opened[1]).toContain(maps);
   expect(opened[1]).toMatch(/– .+ IST/);
   await p.clock.setFixedTime(new Date());

   expect(s.updates.length).toBe(1);
   await p.getByRole('dialog',{name:'Request details'}).getByRole('button',{name:'Close',exact:true}).click();
   await p.getByRole('button',{name:/^Approved/}).click();
   await p.getByRole('button',{name:/View request for Test Guest/}).click();
   await expect(reminder).toBeVisible();

   Object.assign(s.plans[3],{price:199,price_type:'reservation'});
   await p.reload();
   await p.getByRole('button',{name:/^Approved/}).click();
   await p.getByRole('button',{name:/View request for Test Guest/}).click();
   await expect(reminder).toHaveCount(0);
   await expect(p.getByText('WhatsApp drafts are available once the guest has a confirmed pass.')).toBeVisible();

   Object.assign(s.seats[0],{paid_at:new Date().toISOString(),phone:'+9198765432109'});
   await p.reload();
   await p.getByRole('button',{name:/^Approved/}).click();
   await p.getByRole('button',{name:/View request for Test Guest/}).click();
   await expect(approval).toHaveCount(0);
   await expect(p.getByText('No valid WhatsApp number on this booking.')).toBeVisible();
   await close(f);
 });
 await check('admin retains waitlist without approval when group does not fit',async()=>{
   const f=await fixture(),{page:p,state:s}=f;
   Object.assign(s.seats[0],{status:'waitlisted',party_size:2});s.availableSeats=1;
   await p.reload();
   await p.getByRole('button',{name:/^Waitlist/}).click();
   await p.getByRole('button',{name:/Review request for Test Guest/}).click();
   await expect(p.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);
   await p.getByRole('button',{name:'Keep on waitlist',exact:true}).click();
   await expect(p.getByText(/Kept on the waiting list/)).toBeVisible();
   expect(s.seats[0].status).toBe('waitlisted');await close(f);
 });
 await check('a guest cancellation or party size change wins over a stale approval',async()=>{
   for(const change of [{status:'cancelled'},{party_size:3}]){
     const f=await fixture(),{page:p,state:s}=f;Object.assign(s.plans[3],{host_id:17,host_name:'Riya',verified:true});await p.reload();
     await expect(p.locator('.rq-id')).toContainText('Test Guest');
     await p.getByRole('button',{name:/Review request for Test Guest/}).click();
     Object.assign(s.seats[0],change);
     await p.getByRole('button',{name:'Approve',exact:true}).click();
     await expect(p.getByText(/Request changed. Review the refreshed list/).filter({visible:true}).first()).toBeVisible();
     expect(s.seats[0].status).toBe(change.status??'pending');
     expect(s.seats[0].party_size).toBe(change.party_size??1);
     expect(s.updates).toHaveLength(1);
     await close(f);
   }
 });
 await check('confirmed dashboard shortcut shows matching bookings and counts all their seats',async()=>{
   const f=await fixture(),{page:p,state:s}=f;
   Object.assign(s.seats[0],{status:'attended',party_size:3});
   s.seats.push({...s.seats[0],request_id:92,city_slug:'delhi'},{...s.seats[0],request_id:93,status:'pending'});
   await p.route('**/rpc/admin_dashboard_range',r=>r.fulfill({json:{events:{live:0,upcoming:0,completed:0,no_host:0},requests:{total:2,confirmed:3,pending:1,waitlisted:0},per_day:[],next:[],hosts:[]}}));
   await p.getByRole('navigation',{name:'Admin sections'}).getByRole('button',{name:/Dashboard/}).click();
   await p.getByRole('combobox',{name:'City'}).selectOption('jaipur');
   await p.getByRole('button',{name:/Confirmed seats/}).click();
   await expect(p.locator('.sr-sum')).toHaveText('1 request · 3 seats');
   await expect(p.locator('.rq-id')).toHaveText(/Test Guest.*3 seats/);
   await p.getByRole('button',{name:'Clear dashboard filters'}).click();
   await expect(p.locator('.rq-id')).toHaveCount(1);
   await p.getByRole('group',{name:'Request status'}).getByRole('button',{name:/^All/}).click();
   await expect(p.locator('.rq-id')).toHaveCount(3);
   await close(f);
 });
 await check('admin unassigned event review is accessible from default view',async()=>{
   const f=await fixture(),{page:p,state:s}=f;
   s.adminEvents=[{...s.adminEvents[0],status:'approved',display_status:'active',title:'Unassigned meetup',host_id:null},{...s.adminEvents[0],id:900,title:'Assigned meetup',status:'approved',display_status:'active',host_id:17,host_name:'Riya'}];
   await p.goto(base+'/admin/?tab=events');
   await p.getByRole('button',{name:'Review unassigned events'}).click();
   await expect(p.getByRole('table')).toContainText('Unassigned meetup');
   await expect(p.getByRole('table')).not.toContainText('Assigned meetup');
   await p.getByRole('button',{name:'Back to event library'}).click();
   await expect(p.getByRole('button',{name:'Review unassigned events'})).toBeVisible();
   await close(f);
 });
 await check('event fetch failure is actionable in default card view',async()=>{const f=await fixture(),{page:p,state:s}=f;s.eventsFail=true;await p.goto(base+'/admin/?tab=events');await expect(p.getByRole('alert').filter({hasText:'Couldn’t load events'})).toBeVisible();s.eventsFail=false;await p.getByRole('button',{name:'Retry',exact:true}).click();await p.getByRole('tab',{name:/Drafts/}).click();await expect(p.getByText('Future meetup',{exact:true}).first()).toBeVisible();await close(f)});
 await check('BollyTech rollout: event draft saves its invite-only mode',async()=>{
   const f=await fixture({initial:null}),{page:p,state:s}=f;
   try{
     await p.route('**/rpc/event_signup_settings',r=>r.fulfill({json:{join_mode:'instant',invite_emails:[]}}));
     await p.goto(base+'/admin/?tab=events');
     await p.getByRole('tab',{name:/Drafts/}).click();
     await p.getByLabel('More for Future meetup',{exact:true}).click();
     await p.getByRole('menuitem',{name:/Edit draft/}).click();
     const dialog=p.getByRole('dialog',{name:'Edit draft',exact:true});
     await expect(dialog.getByLabel('How guests join')).toHaveValue('instant');
     await dialog.getByLabel('How guests join').selectOption('invite');
     await dialog.getByLabel('Invited email addresses').fill('Guest@example.test\n guest@example.test');
     await dialog.getByRole('button',{name:'Save draft',exact:true}).click();
     await expect.poll(()=>s.saves[0]?.p_payload.join_mode).toBe('invite');
     expect(s.saves[0].p_payload.invite_emails).toEqual(['guest@example.test']);
   }finally{await close(f)}
 });
 await check('event editor refuses incomplete details then preserves private location and optional host',async()=>{const f=await fixture(),{page:p,state:s}=f;await p.goto(base+'/admin/?tab=events');await p.getByRole('tab',{name:/Drafts/}).click();s.extraFail=true;await p.getByLabel('More for Future meetup',{exact:true}).click();await p.getByRole('menuitem',{name:'✏️ Edit draft',exact:true}).click();await expect(p.getByText('Couldn’t load full event details. Please retry editing; nothing was changed.',{exact:true})).toBeVisible();await expect(p.getByRole('dialog',{name:'Edit draft',exact:true})).toHaveCount(0);s.extraFail=false;await p.getByLabel('More for Future meetup',{exact:true}).click();await p.getByRole('menuitem',{name:'✏️ Edit draft',exact:true}).click();const d=p.getByRole('dialog',{name:'Edit draft',exact:true});await expect(d).toBeVisible();await d.getByRole('button',{name:'Save draft',exact:true}).dblclick();await expect.poll(()=>s.saves.length).toBe(1);expect(s.saves[0].p_payload.address).toBe('Saved private address');expect(s.saves[0].p_payload.host_id).toBe(null);await close(f)});
 await check('every admin template offers its own two covers when adding a date', async () => {
   const f = await fixture();
   const { page, state } = f;
   await page.goto(base + '/admin/?tab=events');
   await page.getByRole('tab', { name: /Templates/ }).click();
   const cards = page.locator('.lib-card');
   const manifest = require('../../src/lib/image-manifest.json');
   await page.getByLabel('Events per page').selectOption('20');
   const summary = page.getByText(/Showing \d+–\d+ of \d+ templates/);
   await expect(summary).toBeVisible();
   const total = Number((await summary.textContent()).match(/of (\d+) templates/)[1]);
   let checked = 0;
   for (let offset = 0; offset < total; offset += 20) {
     await expect(page.getByText('Showing ' + (offset + 1) + '–' + Math.min(offset + 20,total) + ' of ' + total + ' templates', {exact:false})).toBeVisible();
     await expect(cards).toHaveCount(Math.min(20, total - offset));
     for (const card of await cards.all()) {
       await card.getByRole('button', { name: /Add date/ }).click();
       const dialog = page.getByRole('dialog', { name: /Add a date/ });
       const type = await dialog.getByLabel('Event type', { exact: true }).inputValue();
       const slug = type === 'Run Club' ? 'run-and-coffee' : type.toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
       const images = dialog.getByRole('group', { name: 'Cover picture' }).locator('img');
       const sources = await images.evaluateAll(nodes => nodes.map(node => node.getAttribute('src')));
       const templateSources = sources.filter(src => src.includes('/images/template-covers/'));
       if (manifest.templateCovers[slug] && templateSources.length) {
         expect(new Set(templateSources), type).toEqual(new Set([1,2].map(n => prefix + '/images/template-covers/' + slug + '/' + n + '.webp')));
         checked++;
       }
       for (const src of sources) {
         expect(src).not.toMatch(/\/template-covers\/[^/]+\/[345]\.webp$/);
         const relative = prefix && src.startsWith(prefix + '/') ? src.slice(prefix.length) : src;
         expect(fs.existsSync(path.join(root, 'out', decodeURIComponent(relative))), type + ': ' + src).toBe(true);
       }
       await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
       await expect(dialog).toHaveCount(0);
     }
     if (offset + 20 < total) await page.getByRole('navigation', {name:'Event pages (top)'}).getByRole('button', {name:'Next page'}).click();
   }
   expect(checked).toBeGreaterThan(0);
   await page.getByLabel('Search events', {exact:true}).fill('Candle Making');
   await page.locator('.lib-card').filter({hasText:'Candle Making'}).first().getByRole('button', {name:/Add date/}).click();
   const dialog = page.getByRole('dialog', {name:/Add a date/});
       const cover = dialog.getByRole('radio', { name: 'Candle Making · Illustration 1' });
       await cover.check();
       await dialog.getByLabel('Area *', { exact: true }).fill('Test workshop');
       await dialog.getByLabel('Date *', { exact: true }).fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
       await dialog.getByLabel('Starts *', { exact: true }).fill('16:00');
       await dialog.getByLabel('Ends *', { exact: true }).fill('18:00');
       await dialog.getByLabel('Exact venue address', { exact: true }).fill('Mock workshop venue, Test Road');
       await dialog.getByRole('button', { name: 'Add, live now' }).click();
       await expect.poll(() => state.saves.at(-1)?.p_payload.image_url).toBe('/images/template-covers/candle-making/1.webp');
       await expect.poll(() => state.submits.at(-1)?.p_action).toBe('create');
   await expect(dialog).toHaveCount(0);
   await close(f);
 });
 await check('event cover picker offers two curated illustrations and saves a chosen cover', async()=>{
   const f=await fixture(),{page:p,state:s}=f;
   await p.goto(base+'/admin/?tab=events');
   await p.getByRole('tab',{name:/Drafts/}).click();
   await p.getByLabel('More for Future meetup',{exact:true}).click();
   await p.getByRole('menuitem',{name:/Edit draft/}).click();
   const dialog=p.getByRole('dialog',{name:'Edit draft',exact:true});
   const covers=dialog.getByRole('group',{name:'Cover picture'});
   await expect(covers.locator(`img[src^="${prefix}/images/template-covers/boards-and-chai/"]`)).toHaveCount(2);
   await covers.getByRole('radio',{name:'Boards & Chai · Illustration 1',exact:true}).check();
   await dialog.getByRole('button',{name:'Save draft',exact:true}).click();
   await expect.poll(()=>s.saves[0]?.p_payload.image_url).toBe('/images/template-covers/boards-and-chai/1.webp');
   await close(f);
 });
 await check('event cover picker compresses custom uploads without creating past meetup photos on mobile and desktop',async()=>{
   for(const width of [390,1280]){
     const f=await fixture({width}),{page:p,state:s}=f;let uploaded=null,legacyWrites=0;
     try{
       await p.route('**/storage/v1/object/event-media/covers/**',r=>{
         if(r.request().method()!=='POST')return r.fallback();
         uploaded={url:r.request().url(),bytes:r.request().postDataBuffer()?.length||0};
         return r.fulfill({json:{Key:'event-media/test-cover'}});
       });
       await p.route('**/rpc/add_event_image',r=>{legacyWrites++;return r.fulfill({json:true})});
       await p.goto(base+'/admin/?tab=events');await p.getByRole('tab',{name:/Drafts/}).click();
       await p.getByLabel('More for Future meetup',{exact:true}).click();await p.getByRole('menuitem',{name:/Edit draft/}).click();
       const dialog=p.getByRole('dialog',{name:'Edit draft',exact:true});
       const image=await p.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=900;const ctx=canvas.getContext('2d');const im=ctx.createImageData(1600,900);let value=125;for(let i=0;i<im.data.length;i+=4){value=(value*1664525+1013904223)>>>0;im.data[i]=value>>>24;im.data[i+1]=value>>>16&255;im.data[i+2]=value>>>8&255;im.data[i+3]=255}ctx.putImageData(im,0,0);return canvas.toDataURL('image/png').split(',')[1]});
       const original=Buffer.from(image,'base64');
       await dialog.getByLabel('Upload cover image',{exact:true}).setInputFiles({name:'synthetic-cover.png',mimeType:'image/png',buffer:original});
       await expect(dialog.getByText('Custom cover selected',{exact:true})).toBeVisible({timeout:20000});
       expect(uploaded).not.toBeNull();expect(uploaded.bytes).toBeGreaterThan(0);expect(uploaded.bytes).toBeLessThan(original.length);expect(legacyWrites).toBe(0);
       await dialog.getByRole('button',{name:'Save draft',exact:true}).click();
       await expect.poll(()=>s.saves[0]?.p_payload.image_url).toMatch(/\/storage\/v1\/object\/public\/event-media\/covers\/[a-z0-9-]+\.(webp|jpg)$/i);
       expect(legacyWrites).toBe(0);
     }finally{await close(f)}
   }
 });
 await check('admin host reminder is sent once and cooldown is explained', async () => {
   const f=await fixture({width:390}),p=f.page;let reminders=0;
   await p.route('**/rpc/admin_remind_seat_host',r=>{expect(r.request().postDataJSON()).toEqual({p_ref:'memory-804'});return r.fulfill({json:++reminders===1?'sent':'cooldown'});});
   await p.getByRole('button',{name:/Review request for Test Guest/}).click();
   const dialog=p.getByRole('dialog',{name:'Request details'});
   await dialog.getByRole('button',{name:'Notify host',exact:true}).click();
   await expect(dialog.getByText('Host notified ✓')).toBeVisible();
   await dialog.getByRole('button',{name:'Notify host',exact:true}).click();
   await expect(dialog.getByText('A reminder was already sent in the last 30 minutes.')).toBeVisible();
   expect(reminders).toBe(2);await close(f);
 });
 await check('Email status appears in the Seat Requests row and details without implying Inbox delivery', async () => {
   const f=await fixture({width:390,initial:'/admin/?tab=requests'}), {page,state}=f;
   state.bookingEmails=[{request_id:91,kind:'requested',state:'sent',state_changed_at:null}];
   await page.reload();
   const booking=page.getByRole('button',{name:/Review request for Test Guest.*email Sent/});
   await expect(booking).toBeVisible();
   await expect(booking).toContainText('Email · Sent');
   await booking.click();
   const details=page.getByRole('dialog',{name:'Request details'});
   await expect(details.getByText('Sent · Request received')).toBeVisible();
   await expect(details.getByText('Status time wasn’t recorded.')).toBeVisible();
   await expect(details.getByText('Gmail accepted the email. Inbox placement is unknown.')).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
   await close(f);
 });
 await check('event cover picker: preview photos follow a custom reference and stay separate from completed photos',async()=>{
   for(const width of [390,1280]){
     const f=await fixture({width,logged:false,initial:'/'}),p=f.page;
     try {
       const reads=[];
       await p.route('**/rpc/event_preview_photos',r=>{
         reads.push(r.request().postDataJSON().p_ref);
         return r.fulfill({json:[{id:1,url:'/qa-images/preview.svg'}]});
       });
       await p.goto(base+'/event/?id=memory-804');
       await expect(p.locator('#preview-photos:visible')).toContainText('Event preview photos');
       expect(reads.length).toBeGreaterThan(0);
       expect(reads.every(ref=>ref==='memory-804')).toBe(true);
       await expect(p.locator('#photos:visible')).toHaveCount(0);
       const count=reads.length;
       await p.goto(base+'/event/?id=memory-801');
       await expect(p.locator('#photos:visible')).toBeVisible();
       await expect(p.locator('#preview-photos')).toHaveCount(0);
       expect(reads.length).toBe(count);
     }finally{await close(f)}
   }
 });
 await check('host-less draft publishes and cancellation includes a reason',async()=>{const f=await fixture(),{page:p,state:s}=f;s.adminEvents[0].steps=['Meet at the venue','Play together'];await p.goto(base+'/admin/?tab=events');await p.getByRole('tab',{name:/Drafts/}).click();await p.getByText('Future meetup',{exact:true}).click();await p.getByRole('dialog',{name:'Future meetup',exact:true}).getByRole('button',{name:'Publish',exact:true}).click();const pub=p.getByRole('dialog',{name:'Publish',exact:true});
   // Illustrations are curated. Their position in the picker is not the file number.
   const cover=pub.getByRole('radio',{name:'Boards & Chai · Illustration 1',exact:true});
   await expect(cover).not.toBeChecked();
   await cover.check();
   await expect(cover).toBeChecked();
   await pub.getByRole('button',{name:'Publish',exact:true}).click();await expect.poll(()=>s.submits.length).toBe(1);expect(s.submits[0].p_action).toBe('create');await expect.poll(()=>s.saves[0]?.p_payload.image_url).toBe('/images/template-covers/boards-and-chai/1.webp');await expect(p.getByRole('dialog',{name:'Event is live'}).getByRole('button',{name:'Copy event link'})).toBeVisible();s.adminEvents[0].status='approved';s.adminEvents[0].display_status='active';await p.reload();await p.getByText('Future meetup',{exact:true}).click();await p.getByRole('dialog',{name:'Future meetup',exact:true}).getByRole('button',{name:'✕ Cancel event',exact:true}).click();const cancel=p.getByRole('dialog',{name:'Cancel "Future meetup"?',exact:true});await cancel.getByRole('textbox').fill('Venue unavailable');await cancel.getByRole('button',{name:'Cancel event',exact:true}).click();await expect.poll(()=>s.submits.length).toBe(2);expect(s.submits[1].p_action).toBe('cancel');expect(s.submits[1].p_payload.reason).toBe('Venue unavailable');await close(f)});
 await check('verified host can open and copy a live event link', async () => {
   const f = await fixture({role:'member',width:390,initial:'/host/'});
   const {page,state} = f;
   const host = {id:74,name:'Test Host',city_slug:'jaipur',status:'active',reviews:3,avg_rating:4.8,bio:'Test'};
   const event = {...state.plans[3],host_id:74,title:'Host board games',display_status:'active',confirmed:0,attended:0,pending:0};
   await page.route('**/rpc/my_host',route=>route.fulfill({json:host}));
   await page.route('**/rpc/host_my_events',route=>route.fulfill({json:[event]}));
   await page.route('**/rpc/event_extras',route=>route.fulfill({json:[{id:event.id,is_active:true}]}));
   await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.testHostCopy=value;}}}));
   await page.reload();
   await page.getByRole('navigation',{name:'Host workspace'}).getByRole('button',{name:/My events/}).click();
   const card = page.locator('.hd-ev').filter({hasText:event.title});
   await expect(card).toBeVisible();
   await card.getByText('More actions',{exact:true}).click();
   await expect(card.getByRole('link',{name:'View live page'})).toBeVisible();
   await card.getByRole('button',{name:'Copy event link'}).click();
   await expect(card.getByRole('status')).toContainText('Link copied');
   expect(await page.evaluate(()=>window.testHostCopy)).toContain('/event/?id=memory-804');
   await close(f);
 });
 await check('completed event recap uses recorded check-in and review totals', async () => {
   const f = await fixture();
   const {page,state} = f;
   Object.assign(state.adminEvents[0], {status:'approved',display_status:'completed',starts_at:new Date(Date.now()-2*86400000).toISOString(),ends_at:new Date(Date.now()-86400000).toISOString()});
   state.seats[0].status = 'attended';
   state.seats[0].party_size = 2;
   await page.goto(base+'/admin/?tab=events&event='+state.adminEvents[0].id);
   const recap = page.getByRole('dialog',{name:'Future meetup',exact:true});
   await expect(recap.locator('p').filter({hasText:'Event recap'})).toContainText('2 checked in');
   await expect(recap.locator('p').filter({hasText:'Event recap'})).toContainText('55 reviews received');
   await close(f);
 });
 await check('profile load failure recovers admin access instead of spinning forever',async()=>{const f=await fixture({meFail:true}),{page:p,state:s}=f;await expect(p.getByRole('alert').filter({hasText:'Couldn’t load your admin access'})).toBeVisible();s.meFail=false;await p.getByRole('button',{name:'Retry access',exact:true}).click();await expect(p.locator('.rq-id')).toContainText('Test Guest');await close(f)});
 await check('member denied admin; city admin sees only permitted tabs',async()=>{const m=await fixture({role:'member'});await expect(m.page.getByText(/This page is for the .* team only/)).toBeVisible();await expect(m.page.locator('.adm-tabs')).toHaveCount(0);await close(m);const f=await fixture({role:'city'});await expect(f.page.locator('.adm-tabs button')).toHaveCount(4);await expect(f.page.locator('.adm-tabs').getByText('Events',{exact:true})).toHaveCount(0);await close(f)});
 await check('mobile and desktop admin seat requests remain inside viewport',async()=>{for(const width of[320,390,1366]){const f=await fixture({width}),p=f.page;await expect(p.locator('.rq-id')).toContainText('Test Guest');expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);await close(f)}});
 await check('dashboard event shortcuts preserve the city and week and let admins clear the view',async()=>{
   const f=await fixture(),p=f.page, seed=f.state.adminEvents[0];
   const event=(id,title,days,overrides={})=>({...seed,id,title,status:'approved',display_status:'active',
     starts_at:new Date(Date.now()+days*864e5).toISOString(),ends_at:new Date(Date.now()+days*864e5+7200000).toISOString(),...overrides});
   f.state.adminEvents=[event(911,'Needs a host',1),event(912,'Already hosted',2,{host_id:17}),event(913,'Other city',1,{city_slug:'delhi'}),event(914,'Later week',10),event(915,'Finished meetup',0,{display_status:'completed'})];
   await p.route('**/rpc/admin_dashboard_range',r=>r.fulfill({json:{events:{live:2,upcoming:2,completed:1,no_host:1},requests:{total:0,confirmed:0,pending:0,waitlisted:0},per_day:[],next:[],hosts:[]}}));
   for(const [label,titles] of [[/event has no host/,['Needs a host']],[/Live events/,['Needs a host','Already hosted']],[/Upcoming/,['Needs a host','Already hosted']],[/Completed/,['Finished meetup']]]){
     await p.getByRole('navigation',{name:'Admin sections'}).getByRole('button',{name:/Dashboard/}).click();
     await p.getByRole('combobox',{name:'City'}).selectOption('jaipur');
     await p.locator('.dash').getByRole('button',{name:label}).click();
     await expect(p.locator('.ev-focus')).toContainText(titles.length+' shown');
     for(const e of f.state.adminEvents)await expect(p.locator('.ev-day').getByText(e.title,{exact:true})).toHaveCount(titles.includes(e.title)?1:0);
     await p.getByRole('button',{name:'Show all events'}).click();
     await expect(p.locator('.ev-day').getByText('Later week',{exact:true})).toBeVisible();
   }
   await close(f);
 });
 await check('admin UX audit: IST, dashboard shortcuts, pending-first approvals and single-screen creation',async()=>{
   for(const width of [1280,390]){
     const f=await fixture({width,initial:'/admin/?tab=dashboard'}),p=f.page;
     const summary={events:{live:1,upcoming:1,completed:0,hidden:0,no_host:1,seats:12,booked:3},requests:{total:2,confirmed:3,pending:1,waitlisted:0,declined:0,expired:0,cancelled:0},per_day:[],next:[{id:804,title:'Future meetup',city:'jaipur',starts_at:'2026-12-08T23:15:00Z',seats:12,booked:3,host:null}],hosts:[]};
     await p.route('**/rpc/admin_dashboard_range',r=>r.fulfill({json:summary}));
     await p.route('**/rpc/admin_payments_summary',r=>r.fulfill({json:{collected:1000,successful:1,failed:0,refunded:0,refunds_done:0,pending_refunds:1,pending_amount:500,net:1000}}));
     await p.reload();
     await expect(p.locator('.dash-occ')).toContainText(/9 Dec, 4:45 am/i);
     await expect(p.locator('.dash-keys')).toContainText('Other requests (including confirmed)');
     await expect(p.getByText('Quick actions',{exact:true})).toBeVisible();
     await expect(p.locator('.dash-alerts')).toContainText('pending refunds');
     await p.screenshot({path:'test-results/admin-ux-dashboard-'+(process.env.HOST_WEBKIT?'webkit-':'chromium-')+width+'.png',fullPage:true});
     await p.getByRole('button',{name:'Manage events'}).click();
     await p.getByRole('button',{name:/New event/}).click();
     await p.getByRole('button',{name:/Create from scratch/}).click();
     const d=p.getByRole('dialog',{name:'New event (draft)'});
     await expect(d).toBeVisible();
     await expect(d.getByRole('textbox',{name:'Title *'})).toBeVisible();
     await d.getByRole('textbox',{name:'Title *'}).fill('Example review');
     await expect(d.getByRole('textbox',{name:'Area *'})).toBeVisible();
     await expect(d.getByRole('spinbutton',{name:'Seats *'})).toBeVisible();
     await expect(d.getByRole('textbox',{name:'Title *'})).toHaveValue('Example review');
     await expect(d.getByRole('button',{name:'Save draft',exact:true})).toBeVisible();
     await expect(d.getByRole('button',{name:'Save & publish',exact:true})).toBeVisible();
     await expect(d.getByRole('button',{name:/Upload cover image/})).toBeVisible();
     if(width===390) await expect(p.locator('.admin-v2-nav')).toBeHidden();
     await p.screenshot({path:'test-results/admin-ux-create-'+(process.env.HOST_WEBKIT?'webkit-':'chromium-')+width+'.png',fullPage:true});
     await d.getByRole('button',{name:'Close',exact:true}).last().click();
     await p.goto(base+'/admin/?tab=approvals');
     await expect(p.getByRole('tab',{name:/^Waiting(?: [0-9…]+)?$/})).toHaveAttribute('aria-selected','true');
     await close(f);
   }
 });
 await check('admin UX audit: Studio V6 direct create, edit, host shortcuts and responsive visual layout',async()=>{
   for(const width of [390,1280]){
     const f=await fixture({width,initial:'/admin/?tab=dashboard'}),p=f.page;
     await expect(p.locator('.admin-v6-welcome')).toBeVisible();
     await p.getByRole('button',{name:/Create event/}).click();
     const d=p.getByRole('dialog',{name:'New event (draft)'});
     await expect(d.locator('.event-editor-intro')).toBeVisible();
     await d.getByRole('textbox',{name:'Title *'}).fill('Staging V6 preview');
     await expect(d.locator('.event-editor-intro h2')).toHaveText('Staging V6 preview');
     await d.getByRole('button',{name:'Venue',exact:true}).click();
     await expect(d.getByRole('textbox',{name:'Area *'})).toBeInViewport();
     expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
     await d.getByRole('button',{name:'Basics & cover',exact:true}).click();
     await p.screenshot({path:'test-results/studio-v6-create-'+width+'.png'});
     await d.getByRole('button',{name:'Close',exact:true}).last().click();
     await p.goto(base+'/admin/?tab=dashboard');
     await p.screenshot({path:'test-results/studio-v6-dashboard-'+width+'.png',fullPage:true});
     await p.getByRole('button',{name:/Assign hosts/}).click();
     await expect(p.getByRole('button',{name:'Back to event library'})).toBeVisible();
     await p.getByRole('button',{name:'Back to event library'}).click();
     await p.getByRole('tab',{name:/Drafts/}).click();
     await p.getByLabel('More for Future meetup',{exact:true}).click();
     await p.getByRole('menuitem',{name:'✏️ Edit draft',exact:true}).click();
     const e=p.getByRole('dialog',{name:'Edit draft',exact:true});
     await expect(e.locator('.event-editor-intro h2')).toHaveText('Future meetup');
     await expect(e.getByRole('button',{name:'Seats & price',exact:true})).toBeVisible();
     await p.screenshot({path:'test-results/studio-v6-edit-'+width+'.png'});
     await close(f);
   }
 });
 await check('admin UX audit: V7 event workspace host save and scoped bookings and payments',async()=>{
  for(const width of [390,1280]){
    const f=await fixture({width}),p=f.page,st=f.state,e=st.adminEvents[0];
    Object.assign(e,{status:'approved',display_status:'active',host_id:null,host_name:null});
    await p.route('**/rpc/admin_hosts',r=>r.fulfill({json:[{id:17,name:'Riya',city_slug:'jaipur',status:'active'},{id:18,name:'Other city',city_slug:'delhi',status:'active'}]}));
    await p.goto(base+'/admin/?tab=events&event='+e.id);
    const d=p.getByRole('dialog',{name:'Future meetup',exact:true});
    await expect(d.locator('.event-manage-metrics')).toContainText('Pending requests');
    await expect(d.locator('.event-manage-stage')).toContainText('Host and venue must be confirmed');
    await expect(d.getByRole('combobox',{name:'Choose event host'})).toBeVisible();
    await expect(d.getByRole('option',{name:'Other city'})).toHaveCount(0);
    await d.getByRole('combobox',{name:'Choose event host'}).selectOption('17');
    await d.getByRole('button',{name:'Save host'}).dblclick();
    await expect.poll(()=>st.submits.length).toBe(1);
    expect(st.submits[0]).toMatchObject({p_action:'update',p_target:e.id,p_payload:{host_id:17}});
    await expect(d.getByRole('button',{name:'Saved',exact:true})).toBeDisabled();
    expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await p.screenshot({path:'test-results/event-v7-manage-'+width+'.png'});
    await d.getByRole('button',{name:/Seat requests \(/}).click();
    await expect(p.getByRole('button',{name:/Back to event/})).toBeVisible();
    await expect(p).toHaveURL(/plan=memory-804/);
    await p.getByRole('button',{name:'Reset filters'}).click();
    await expect(p).toHaveURL(/plan=memory-804/);
    await p.getByRole('button',{name:/Back to event/}).click();
    await expect(d).toBeVisible();
    let transactionsOffline=true;
    await p.route('**/rpc/admin_payments',r=>r.fulfill(transactionsOffline?{status:400,json:{message:'Unavailable'}}:{json:[]}));
    await p.route('**/rpc/admin_refunds',r=>r.fulfill({json:[]}));
    await d.getByRole('button',{name:/^Payments/}).click();
    await expect(p.getByText('Payments and refunds for this event only. Global totals are available under View all.')).toBeVisible();
    await expect(p.locator('.v3-payment-summary')).toHaveCount(0);
    await p.getByRole('button',{name:/Refund management/}).click();
    const error=p.getByRole('alert').filter({hasText:'transactions'});
    await expect(error).toBeVisible();
    transactionsOffline=false;
    await error.getByRole('button',{name:'Retry'}).click();
    await expect(error).toHaveCount(0);
    await p.getByRole('button',{name:/Back to event/}).click();
    await expect(d).toBeVisible();
    await d.getByRole('button',{name:'Edit cover image',exact:true}).click();
    await expect(p.getByRole('dialog',{name:'Edit live event: Future meetup'}).getByRole('button',{name:/Upload cover image/})).toBeVisible();
    await close(f);
  }
 });
 await check('admin UX audit: seat capacity and payment filters use isolated server facts',async()=>{
   const f=await fixture({width:1280}),p=f.page;
   f.state.availableSeats=7; // seat_review_availability is the review drawer's authoritative fixture.
   await p.getByRole('button',{name:/Review request for Test Guest/}).click();
   await expect(p.locator('.seat-capacity')).toContainText('12 seats');
   await expect(p.locator('.seat-capacity')).toContainText('7 available');
   await p.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
   const payment={id:1,created_at:'2026-12-08T23:15:00Z',paid_at:'2026-12-08T23:15:00Z',amount:1000,refunded_amount:0,refundable:1000,status:'paid',plan_ref:'x804-jaipur-20261209',plan_title:'Jaipur meetup',customer_name:'Fixture guest',rzp_payment_id:'mock-pay',rzp_order_id:'mock-order'};
   await p.route('**/rpc/admin_payments',r=>r.fulfill({json:[payment]}));
   await p.route('**/rpc/admin_refunds',r=>r.fulfill({json:[]}));
   await p.goto(base+'/admin/?tab=payments');
   await expect(p.getByText('Fixture guest',{exact:true})).toBeVisible();
   await p.getByLabel('From (IST)').fill('2026-12-09');
   await expect(p.getByText('Fixture guest',{exact:true})).toBeVisible();
   await p.getByLabel('City',{exact:true}).selectOption('bhilwara');
   await expect(p.getByText('No matching transactions.',{exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Clear filters'}).click();
   await expect(p.getByText('Fixture guest',{exact:true})).toBeVisible();
   await close(f);
 });
 await check('all admin sections open, failed reads recover and landing guide is reachable',async()=>{
 const f=await fixture({width:1280}),p=f.page;
 const summary={events:{live:2,upcoming:2,completed:0,hidden:0,no_host:0,seats:24,booked:4},requests:{total:4,confirmed:4,pending:0,waitlisted:0,declined:0,expired:0,cancelled:0},per_day:[],next:[],hosts:[]};
 const sums={collected:0,successful:0,failed:0,refunded:0,refunds_done:0,pending_refunds:0,pending_amount:0,net:0};
 const values={admin_dashboard_range:summary,admin_payments_summary:sums};
 const failures={dashboard:['admin_dashboard_range','dashboard totals'],payments:['admin_payments','transactions'],hosts:['admin_hosts','hosts'],interest:['admin_interest_summary','interest counts'],brands:['admin_partner_leads','brand enquiries'],team:['admin_team','sub-admins'],activity:['admin_activity','activity']};
 const labels={dashboard:'Dashboard',approvals:'Approvals',payments:'Payments',events:'Events',hosts:'Hosts',requests:'Seat requests',door:'Door check-in',interest:'Interest',brands:'Brand enquiries',team:'Team',activity:'Activity',cities:'Cities',chat:'Chat reports'};
 let fail='',reads=0;
 await p.route('**/rpc/**',async route=>{
   const op=new URL(route.request().url()).pathname.split('/').pop();
   if(op===fail){reads++;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'Test service unavailable'})});}
   if(op in values)return route.fulfill({contentType:'application/json',body:JSON.stringify(values[op])});
   return route.fallback();
 });
 for(const [tab,label] of Object.entries(labels)){
   const check=failures[tab];fail=check?.[0]||'';reads=0;
   const control=p.getByRole('navigation',{name:'Admin sections'}).getByRole('button',{name:new RegExp(label)});
   await control.click();await expect(control).toHaveAttribute('aria-current','page');await expect(p).toHaveURL(new RegExp('tab='+tab));
   if(check){const alert=p.getByRole('alert').filter({hasText:'Couldn’t load '+check[1]});await expect(alert).toBeVisible();expect(reads).toBeGreaterThan(0);fail='';await alert.getByRole('button',{name:'Retry'}).click();await expect(alert).toHaveCount(0);}
   await expect(p.locator('.adm-root')).toBeVisible();expect(errors).toEqual([]);
   console.log('PASS section',tab,check?'including failed load and retry':'navigation');
 }
 await p.goto(base+'/');const how=p.getByRole('link',{name:'How it works',exact:false}).first();await how.click();await expect(p).toHaveURL(/#how$/);await expect(p.locator('#how')).toBeInViewport();console.log('PASS home how-it-works journey');
 await close(f);
 });
 await check('My Minglos Journey private profile history, album gating, retry and responsive layout',async()=>{
   for(const width of [320,1366]){
     const f=await fixture({width,role:'member',initial:'/'}),p=f.page;
     const now=Date.now();
     const fixtures=Array.from({length:5},(_,i)=>({...f.state.plans[0],plan_ref:'journey-'+i,id:900+i,title:'Memory '+i,category:i<3?'games':'chai',city_slug:i===4?'bhilwara':'jaipur',price:0,price_type:'free',starts_at:new Date(now-(i+1)*86400000).toISOString(),ends_at:new Date(now-(i+1)*86400000+3600000).toISOString()}));
     fixtures.push({...fixtures[0],id:999,plan_ref:'journey-test',title:'QA TEST ONLY'});
     const bookings=fixtures.map((e,i)=>({id:i+1,plan_ref:e.plan_ref,status:'attended',paid_at:null,refund_status:null}));
     let fail=false,albumFail=false,scoped=0;
     await p.route('**/rest/v1/plan_requests**',r=>{
       const u=new URL(r.request().url());
       if(u.searchParams.get('status')!=='eq.attended')return r.fallback();
       expect(u.searchParams.get('user_id')).toBe('eq.'+uid[0]);scoped++;
       return r.fulfill({status:fail?503:200,json:fail?{message:'Offline'}:bookings});
     });
     await p.route('**/rest/v1/custom_plans**',r=>{
       const u=new URL(r.request().url());if(!u.searchParams.get('select')?.startsWith('plan_ref,title,city_slug,category,category_other'))return r.fallback();
       return r.fulfill({json:fixtures});
     });
     await p.route('**/rpc/my_event_photo_albums',r=>r.fulfill({status:albumFail?503:200,json:albumFail?{message:'Unavailable'}:[{plan_ref:'journey-0',title:'Memory 0',updated_at:new Date().toISOString()},{plan_ref:'unrelated',title:'Not my memory'}]}));
     await p.goto(base+'/profile/');
     const journey=p.locator('#my-minglos-journey');
     await expect(journey.getByRole('heading',{name:'My Minglos Journey'})).toBeVisible();
     await expect(journey.locator('.mj-stats dd')).toHaveText(['5','2','1']);
     await expect(journey.locator('.mj-timeline li')).toHaveCount(4);
     await expect(journey.getByRole('link',{name:/View private photos/})).toHaveAttribute('href',prefix+'/event-photos/?id=journey-0');
     await expect(journey.getByText('QA TEST ONLY')).toHaveCount(0);
     await journey.getByRole('button',{name:/Load more memories/}).click();
     await expect(journey.locator('.mj-timeline li')).toHaveCount(5);
     expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
     expect(scoped).toBeGreaterThan(0);
     fail=true;await p.reload();
     await expect(journey.getByRole('alert')).toContainText('Couldn’t load your journey',{timeout:20000});
     fail=false;await journey.getByRole('button',{name:'Retry'}).click();
     await expect(journey.locator('.mj-stats dd')).toHaveText(['5','2','1']);
     fail=false;albumFail=true;await p.reload();
     await expect(journey.getByRole('alert')).toContainText('Couldn’t check photo albums',{timeout:20000});
     await expect(journey.getByRole('link',{name:/View private photos/})).toHaveCount(0);
     albumFail=false;await journey.getByRole('button',{name:'Retry'}).click();
     await expect(journey.getByRole('link',{name:/View private photos/})).toHaveCount(1);
     await close(f);
   }
 });
 console.log(`${passed} admin browser checks passed, ${failed.length} failed with isolated data; no live requests changed`);await browser.close();server.close();if(failed.length)throw Error(`Failed checks: ${failed.join("; ")}`);expect(errors).toEqual([]);
})().catch(e=>{console.error(e);process.exit(1)});


