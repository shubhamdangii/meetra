// Browser regression against a production build. HTTP and WebSocket backends are isolated mocks.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),ts=require('typescript');
const {chromium,webkit,expect,devices}=require('@playwright/test');
const port=Number(process.env.BOOKING_TEST_PORT ?? 3132),base='http://127.0.0.1:'+port,root=path.resolve(__dirname,'../..');
const configModule={exports:{}};
new Function('exports',ts.transpileModule(fs.readFileSync(path.join(root,'src/lib/config.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(configModule.exports);
const authKey='sb-'+new URL(configModule.exports.CONFIG.supabaseUrl).hostname.split('.')[0]+'-auth-token';
const bollyRef='x1139-bhilwara-20261226',bollyPrices={1:99900,2:499900,4:999900};
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const uid=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
function session(i=0){const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:ids[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'isolated-test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:ids[i],aud:'authenticated',role:'authenticated',email:`test${i}@example.invalid`,user_metadata:{},app_metadata:{provider:'email'},created_at:new Date().toISOString()}}}
const user=i=>({id:uid[i],display_name:i?'New Account':'Asha',avatar_url:null,bio:'I like meeting new people and playing games.',city_slug:'jaipur',occupation:'Developer',three_words:[],prompt_q:null,prompt_a:null});
const pri=i=>({user_id:uid[i],full_name:i?'Other person':'Asha Test',date_of_birth:'1998-02-15',gender:'woman',phone:i?'+919123456789':'+919876543210',email:`test${i}@example.invalid`,instagram_url:null,linkedin_url:null,heard_from:null,accepted_rules_at:null});
let passed=0;const failures=[];
(async()=>{
 // The isolated static server uses HTTP. Keep the rest of the exported CSP.
 const server=http.createServer((req,res)=>{let name=new URL(req.url,base).pathname;const prefix=process.env.BOOKING_BASE_PATH||'';if(prefix&&name.startsWith(prefix+'/'))name=name.slice(prefix.length);if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'out','.'+decodeURIComponent(name));if(!file.startsWith(path.join(root,'out')+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Missing':path.extname(file)==='.html' ? d.toString().replaceAll('; upgrade-insecure-requests', '') : d)})});await new Promise(r=>server.listen(port,'127.0.0.1',r));
 const c=process.env.CHROMIUM_MODULE ? (await import(process.env.CHROMIUM_MODULE)).default : null;
 const browser=process.env.EXPLORE_WEBKIT ? await webkit.launch(process.env.WEBKIT_EXECUTABLE ? {executablePath:process.env.WEBKIT_EXECUTABLE} : {}) : await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH || await c?.executablePath(),args:c?.args});const errors=[];let activeScenario='fixture setup';
 async function check(name,fn){
  if(process.env.PROFILE_FILTER&&!new RegExp(process.env.PROFILE_FILTER).test(name))return;
  activeScenario=name;
  const before=new Set(browser.contexts());
  try{await fn();passed++;console.log('PASS',name);}
  catch(error){failures.push(name);console.error('FAIL',name,String(error.stack||error).split('\n').slice(0,24).join('\n'));}
  finally{for(const ctx of browser.contexts())if(!before.has(ctx))await ctx.close().catch(()=>{});}
 }
 async function fixture({logged=true,verified=false,emailVerified=true,width=390,loadFail=false,meFail=false,touch=false,skipInitial=false}={}){
  const state={users:[user(0),user(1)],private:[pri(0),pri(1)],saves:[],saveFail:false,delay:0,logoutFail:false,loadFail,meFail,photoFail:false,photoLinkedFail:false,uploads:0,removes:0,questFail:false,loginFail:false,passwordFail:false,memoryFail:false,reviewFail:false,ownReviewFail:false,reviewWrites:[],ownReview:null,permissionReads:0,canEdit:false};
  state.tribes=[[],[]];state.watch=[];state.savedAlerts=true;state.rooms=[];state.bookingsFail=false;state.bookings=[];state.writes=[];state.count=0;state.zeroCancel=false;state.requestFail=false;state.checkoutMode='success';state.orders=0;state.verifies=0;
  const now=Date.now();
  const plan=(id,offset,host=null)=>({id,plan_ref:`memory-${id}`,title:'Boards & Chai',city_slug:'jaipur',category:'other',status:'approved',is_active:true,deleted_at:null,created_by:uid[1],host_id:host,starts_on:new Date(now+offset).toISOString().slice(0,10),starts_at:new Date(now+offset).toISOString(),ends_at:new Date(now+offset+7200000).toISOString(),time_label:'5 PM',end_label:'7 PM',booking_closes_at:new Date(now+offset-3600000).toISOString(),price:199,price_type:'reservation',seats:12,area:'City café',blurb:'A friendly meetup for people coming solo.',steps:['Meet','Play'],tags:['Hosted'],image_url:`/qa-images/photo-${id}.svg`,event_type:'Boards & Chai'});
  state.plans=[plan(801,-2*86400000),plan(802,-3*86400000,17),{...plan(803,-4*86400000),status:'declined'},plan(804,3*86400000),{...plan(805,-2*86400000),image_url:'/images/events/Boards/cover.webp'}];
  state.photos=[{id:1,plan_ref:'memory-801',url:'/qa-images/p1.svg',taken_at:new Date(now-2*86400000).toISOString(),caption:'First hello'},{id:2,plan_ref:'memory-801',url:'/qa-images/p2.svg',taken_at:new Date(now-2*86400000+600000).toISOString(),caption:'Games together'}];
  state.notes=[{rating:'5',comment:'A lovely evening',first_name:'Asha'},{rating:4,comment:'Good company',first_name:'Bilal'},{rating:99,comment:'Invalid rating',first_name:'Invalid'}];
  state.summary={avg_rating:4.2,rating_count:55,review_count:55};
  state.plans[3].price=0;state.plans[3].price_type='free';
  const ctx=await browser.newContext({...(touch ? devices[process.env.EXPLORE_WEBKIT ? 'iPhone 13' : 'Pixel 5'] : {}),viewport:{width,height:844},hasTouch:touch,isMobile:touch,...(process.env.WEEKEND_VIDEO && touch ? {recordVideo:{dir:process.env.WEEKEND_VIDEO,size:{width,height:844}}} : {}),reducedMotion:touch?'no-preference':'reduce',serviceWorkers:'block'});await ctx.routeWebSocket('**/*',s=>s.close());
  await ctx.addInitScript(()=>{window.Razorpay=class{constructor(o){this.o=o}on(){}open(){setTimeout(()=>{if(window.checkoutDismiss)this.o.modal.ondismiss();else this.o.handler({razorpay_order_id:'order_isolated',razorpay_payment_id:'pay_isolated',razorpay_signature:'isolated'})},350)}}});
  if(logged)await ctx.addInitScript(({key,s})=>{if(!sessionStorage.getItem('profile-test-seeded')){localStorage.setItem(key,JSON.stringify(s));sessionStorage.setItem('profile-test-seeded','1')}},{key:authKey,s:session()});
  await ctx.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));
  await ctx.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());if(req.url().startsWith(base))return r.continue();
   const cors={'access-control-allow-origin':base,'access-control-allow-methods':'GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS','access-control-allow-headers':req.headers()['access-control-request-headers'] || '*'};
   if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
   let i=0;try{i=ids.indexOf(JSON.parse(Buffer.from((req.headers().authorization||'').split('.')[1],'base64url').toString()).sub);if(i<0)i=0}catch{}
   const op=url.pathname.split('/').pop();let body={};try{body=req.postDataJSON()||{}}catch{}
   let data=[],status=200;
   if(url.pathname.endsWith('/token')){if(state.loginFail){status=400;data={error_code:'invalid_credentials',message:'Invalid login credentials'}}else data={...session(),user:session().user};}
   else if(url.pathname.endsWith('/user')&&req.method()==='PUT'){status=state.passwordFail?500:200;data=state.passwordFail?{message:'Unavailable'}:{user:session().user};}
   else if(url.pathname.endsWith('/logout')){status=state.logoutFail?500:204;data={message:'Try again'};}
   else if(op==='me'){if(state.meFail){status=500;data={message:'Unavailable'}}else data={...state.users[i],profile_score:40,profile_complete:true,is_host:false,role:'member',phone_verified:verified,email_verified:emailVerified};}
   else if(op==='user'&&req.method()==='GET')data=session().user;
   else if(op==='plan_counts')data=[{approved_seats:state.count,waitlisted:0,interested:0}];
   else if(op==='my_waitlist_position')data=2;
   else if(op==='my_door_token')data=state.bolly ? ((['approved','attended'].includes(state.bookings[0]?.status)&&!state.bookings[0]?.refund_status&&!state.bookings[0]?.bollytech_tier_closed&&(state.bookings[0]?.paid_at||state.bookings[0]?.is_complimentary))?'isolated-door-pass-for-browser-tests':null) : 'isolated-door-pass-for-browser-tests';
   else if(op==='event_signup_mode')data=body.p_ref===bollyRef?'instant':'review';
   else if(op==='bollytech_refund_policy_offer'){
    if(state.policyOffline){status=503;data={message:'Unavailable'};}
    else if(state.policyMissing){status=404;data={code:'PGRST202',message:'Could not find function public.bollytech_refund_policy_offer'};}
    else data=state.tierOffer??null;
   }
   else if(op==='my_bollytech_closed_attempts'){
    if(state.closedOffline){status=503;data={message:'Closure status unavailable'};}
    else if(state.policyMissing){status=404;data={code:'PGRST202',message:'Could not find function public.my_bollytech_closed_attempts'};}
    else data=state.bookings.filter(b=>b.bollytech_refund_policy_version&&(b.status==='cancelled'||b.bollytech_tier_closed)).map(b=>b.id);
   }
   else if(op==='bollytech_cancellation_quote')data=state.tierQuote;
   else if(op==='bollytech_cancel_with_quote'){
    state.tierCancels??=[];state.tierCancels.push(body);
    if(state.changedQuote){state.tierQuote=state.changedQuote;state.changedQuote=null;data={cancelled:false,quote_changed:true,quote:state.tierQuote};}
    else if(body.p_token!==state.tierQuote?.token){status=400;data={message:'Quote changed'};}
    else {const booking=state.bookings.find(b=>b.id===body.p_id);booking.status='cancelled';booking.cancellation_reason=body.p_reason;data={cancelled:true,quote:state.tierQuote};}
   }

   else if(op==='submit_seat_proof'&&state.bolly){
    state.proofs??=[];state.proofs.push(body);
    state.manualReported=true;
    data={onsite:true,state:'reported',paise:bollyPrices[state.bookings[0].party_size],available:true,prepared:true,qr_ready:true,reported_at:new Date().toISOString()};
   }
   else if(op==='bollytech_replacement_qr'&&state.bolly){
    if(state.proofRejected)data={image:state.bollyQr,paise:bollyPrices[state.bookings[0].party_size],rejection_token:'fixture-rejected-image-token'};
    else{status=400;data={message:'Replacement unavailable'};}
   }
   else if(op==='bollytech_resubmit_seat_proof'&&state.bolly){
    if(!state.proofRejected||body.p_token!=='fixture-rejected-image-token'){status=400;data={message:'Replacement unavailable'};}
    else{state.proofs.push(body);state.proofRejected=false;state.manualReported=true;
      data={onsite:true,state:'reported',paise:bollyPrices[state.bookings[0].party_size],available:true,prepared:true,qr_ready:true,reported_at:new Date().toISOString()};}
   }
   else if(op==='event_meeting_info')data=state.meetingInfo ?? [];
   else if(op==='my_event_location'){
     const allowed=state.bookings.some(b=>b.plan_ref===body.p_plan_ref && b.status==='approved');
     data=allowed ? {allowed,address:'Private rehearsal address',maps_url:'https://maps.google.com/maps?q=rehearsal'} : {allowed};
   }
   else if(op==='bollytech_invitation_status')data={valid:body.p_token===state.invitationToken,remaining:state.invitationRemaining??1};
   else if(op==='claim_bollytech_invitation'){state.claims??=[];state.claims.push(body);state.bookings=[{id:93,plan_ref:bollyRef,status:'pending',party_size:1,is_complimentary:true,paid_at:null,paid_amount:null,created_at:new Date().toISOString()}];data=93;}
   else if(op==='manual_seat_payment'&&state.staff){
     if(body.p_action==='read_admin')data=state.staffSnapshot;
     else {status=400;data={message:'Tier requires actual bank review'};}
   }
   else if(op==='manual_seat_payment'){
    state.manualActions??=[];state.manualActions.push(body);
    const booking=state.bookings.find(b=>b.id===body.p_id);
    if(!booking || state.manualFailure){status=400;data={message:'Payment unavailable'};}
    else if(state.bolly){
      if(booking.bollytech_refund_policy_version&&(booking.status==='cancelled'||booking.bollytech_tier_closed))data={onsite:true,tier:booking.bollytech_refund_policy_version,state:state.tierQuote.state==='review_required'?'refund_review':state.tierQuote.state==='no_credit_expected'?'no_payment':'refund_due',cancelled_at:new Date().toISOString(),paise:bollyPrices[booking.party_size],available:false,verified_paise:state.tierQuote.verified_paise,refund_paise:state.tierQuote.refund_paise,deduction_paise:state.tierQuote.deduction_paise,deduction_percent:state.tierQuote.deduction_percent};
      else if(body.p_action==='open_qr')data={image:state.bollyQr,paise:bollyPrices[booking.party_size]};
      else data={onsite:true,tier:booking.bollytech_refund_policy_version??null,state:booking.paid_at?'confirmed':state.proofRejected?'proof_rejected':state.manualReported?'reported':'ready',replacement_available:!!state.proofRejected,paise:bollyPrices[booking.party_size],available:!booking.paid_at,prepared:true,qr_ready:true,reported_at:state.manualReported?new Date().toISOString():null};
    }
    else {if(body.p_action==='report')state.manualReported=true;
      data={state:booking.paid_at?'confirmed':state.manualReported?'reported':'instructions_shared',paise:state.manualPaise??19900,available:!booking.paid_at&&state.plans[3].verificationPending!==true,prepared:true,sent_at:new Date().toISOString(),reported_at:state.manualReported?new Date().toISOString():null,warning:state.plans[3].verificationPending?'Payment is not available. Contact Minglos.':null};}
   }
   else if(op==='payments'){
    if(body.action==='order'){state.orders++;state.orderIcebreaker=body.icebreaker;data={order_id:'order_isolated',key_id:'test',amount:state.orderAmount ?? 19900,currency:'INR'};}
    else if(body.action==='verify'){state.verifies++;state.bookings=[{id:91,plan_ref:'memory-804',status:'approved',party_size:1,paid_at:new Date().toISOString(),created_at:new Date().toISOString()}];data={payment_status:'paid',request:state.bookings[0]};}
    else data=state.bookings[0]?.paid_at?{payment_status:'paid',request:state.bookings[0]}:{payment_status:'created'};
   }
   else if(op==='community_rooms')data=state.rooms;
   else if(op==='my_team_access')data={is_super:!!state.staff,cities:[]};
   else if(op==='admin_security_status'&&state.staff)data={eligible:true,unlocked:true,enforced:true,expires_at:new Date(Date.now()+1800000).toISOString(),recent:true};
   else if(op==='admin_mobile_inbox'&&state.staff)data={unlocked:true,seats:{count:1,oldest_at:null},hosts:{count:0,oldest_at:null},approvals:{count:0,oldest_at:null},members:{count:0,oldest_at:null}};
   else if(op==='admin_dashboard'&&state.staff)data={approvals:{waiting_for_me:0}};
   else if(op==='admin_seat_requests_page'&&state.staff){
     const row=state.adminBooking;
     const shown=(!body.p_status||body.p_status===row.status||body.p_status==='payment_due'&&row.needs_manual_payment||body.p_status==='bollytech_refunds'&&row.bollytech_refund_review);
     data={items:shown?[row]:[],total:shown?1:0,expired_items:[],expired_total:0,requested_seats:shown?row.party_size:0,confirmed_seats:row.paid_at&&!row.bollytech_tier_closed?row.party_size:0,counts:{[row.status]:1,payment_due:row.needs_manual_payment?1:0,bollytech_refunds:row.bollytech_refund_review?1:0},all_count:1,events:[]};
   }
   else if(op==='seat_review_availability'&&state.staff)data=[{capacity:150,available_seats:149,review_open:true}];
   else if(op==='review_seat_proof'&&state.staff)data=state.staffSnapshot.proof_token?{photo:state.staffProof,token:state.staffSnapshot.proof_token,submitted:'2026-12-26T00:00:00Z'}:null;
   else if(op==='bollytech_reject_seat_proof'&&state.staff){
     state.staffActions.push(body);if(body.p_token!==state.staffSnapshot.proof_token){status=400;data={message:'Screenshot changed'};}
     else{state.staffSnapshot={...state.staffSnapshot,state:'proof_rejected',proof_token:null,reported_at:null};data=state.staffSnapshot;}
   }
   else if(op==='bollytech_staff_reconcile'&&state.staff){
     state.staffActions.push(body);
     const q=state.staffSnapshot;
     if(['confirm_active','confirm_closed','close_no_credit'].includes(body.p_action)&&body.p_proof_token!==q.proof_token){status=400;data={message:'Screenshot changed'};}
     else if(body.p_action==='confirm_active'){state.adminBooking.paid_at=new Date().toISOString();state.adminBooking.paid_amount=body.p_paise;state.adminBooking.needs_manual_payment=false;state.staffSnapshot={...q,state:'confirmed',available:false};data=state.staffSnapshot;}
     else if(body.p_action==='close_no_credit'){state.staffSnapshot={...q,state:'no_payment',no_credit_reviewed:true,refund_paise:0};state.adminBooking.bollytech_refund_review=false;data=state.staffSnapshot;}
     else if(body.p_action==='confirm_closed'){const refund=body.p_paise===q.paise?Math.round(body.p_paise/4):body.p_paise;state.staffSnapshot={...q,state:'refund_due',verified_paise:body.p_paise,refund_paise:refund,deduction_paise:body.p_paise-refund,deduction_percent:refund===body.p_paise?0:75,refund_basis:refund===body.p_paise?'exception_full_return':'tier'};state.adminBooking.bollytech_refund_review=true;data=state.staffSnapshot;}
     else if(body.p_action==='record_refund'&&body.p_paise===q.refund_paise){state.staffSnapshot={...q,state:'refunded'};state.adminBooking.bollytech_refund_review=false;data=state.staffSnapshot;}
     else if(body.p_action==='close_no_refund'&&q.refund_paise===0){state.staffSnapshot={...q,state:'no_refund'};state.adminBooking.bollytech_refund_review=false;data=state.staffSnapshot;}
     else {status=400;data={message:'Invalid settlement'};}
   }
   else if(op==='save_my_profile'){
    state.saves.push(body);if(state.delay)await new Promise(r=>setTimeout(r,state.delay));
    if(state.saveFail){status=400;data={message:'Save unavailable',code:'P0001'}}else{Object.assign(state.users[i],body.p_public);Object.assign(state.private[i],body.p_private);data=null}
   }
   else if(url.pathname.includes('/storage/v1/object/avatars/')){if(req.method()==='DELETE'){state.removes++;data={}}else if(req.method()==='POST'){state.uploads++;status=state.photoFail?500:200;data=state.photoFail?{message:'Upload failed'}:{Key:'test-avatar'}}else return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8ioAAAAASUVORK5CYII=','base64')});}
   else if(url.pathname.endsWith('/storage/v1/object/avatars')&&req.method()==='DELETE'){state.removes++;data=[];}
   else if(op==='cities')data=state.cities ?? [{slug:'jaipur',name:'Jaipur',is_live:true},{slug:'bhilwara',name:'Bhilwara',is_live:true}];
   else if(op==='custom_plans'){
     const ref=url.searchParams.get('plan_ref')?.replace(/^eq\./,'');data=ref?state.plans.filter(p=>p.plan_ref===ref):state.plans;
     if(state.memoryFail){status=500;data={message:'Memory unavailable'}}
   }
   else if(op==='event_catalog_verification')data=state.plans.map(p=>({plan_ref:p.plan_ref,ready:p.status==='approved'&&p.is_active!==false&&p.verificationPending!==true,completed:p.host_id!=null&&Date.parse(p.ends_at)<Date.now()}));
   else if(op==='photo_diaries')data=state.plans.map(p=>({...p,photos:p.plan_ref==='memory-801'?2:0,cover:p.image_url,first_at:p.starts_at,last_at:p.ends_at}));
   else if(op==='event_photos')data=state.photos.filter(p=>p.plan_ref===url.searchParams.get('plan_ref')?.replace(/^eq\./,''));
   else if(op==='plan_reviews')data=state.notes;
   else if(op==='plan_review_summary')data=state.summary;
   else if(op==='public_host')data=state.hostProfile ?? null;
   else if(op==='host_profiles')data=[{id:17,name:'Riya',bio:'Your friendly host',photo_url:state.hostPhoto ?? null}];
   else if(op==='plan_reconfirmed'){state.permissionReads++;status=state.canEdit?200:403;data=state.canEdit?[]:{message:'Team or host only'};}
   else if(op==='plan_requests'){
    if(req.method()==='POST'&&state.tierOffer){
     state.writes.push(body);
     if(body.bollytech_refund_policy_version!==state.tierOffer.version){status=400;data={message:'Accept the refund policy'};}
     else{const row={...body,id:91+state.bookings.length,status:'approved',paid_at:null,created_at:new Date().toISOString()};state.bookings.unshift(row);data=[row];}
    }
    else if(req.method()==='POST'){state.writes.push(body);await new Promise(r=>setTimeout(r,200));if(state.requestFail){status=500;data={message:'Request unavailable'}}else{state.bookings=[{...body,id:91,created_at:new Date().toISOString(),paid_at:null,...(state.bolly?{status:'approved'}:{})}];data=state.bolly?[{...state.bookings[0],status:'pending'}]:state.bookings;}}
    else if(req.method()==='PATCH'){state.writes.push(body);if(state.zeroCancel)data=[];else{Object.assign(state.bookings[0],body);data=[{id:91,status:state.bookings[0].status,party_size:state.bookings[0].party_size}]}}
    else if(url.searchParams.get('select')==='bollytech_refund_policy_version'){
     if(state.policyMissing){status=400;data={code:'42703',message:'column plan_requests.bollytech_refund_policy_version does not exist'};}
     else {const id=Number(url.searchParams.get('id')?.replace(/^eq\./,''));data=state.bookings.filter(b=>b.id===id).map(b=>({bollytech_refund_policy_version:b.bollytech_refund_policy_version??null}));}
    }
    else{const ref=url.searchParams.get('plan_ref')?.replace(/^eq\./,'');status=state.bookingsFail?500:200;data=state.bookingsFail?{message:'Bookings unavailable'}:state.bookings.filter(b=>!ref||b.plan_ref===ref);}
   }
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
   else if(op==='user_private'){if(req.method()==='PATCH')Object.assign(state.private[i],body);data=[state.private[i]];}
   else if(op==='my_waitlist_offer')data=state.offer??null;
   else if(op==='accept_waitlist_offer'){state.offer.accepted_at=new Date().toISOString();data=true;}
   else if(op==='my_tribes')data=state.tribes[i];
   else if(op==='save_my_tribes'){state.tribes[i]=body.p_tribes;data=state.tribes[i];}
   else if(op==='my_saved_event_watches')data=state.watch;
   else if(op==='set_saved_event_watch'){state.watch=body.p_enabled?[...new Set([...state.watch,body.p_ref])]:state.watch.filter(x=>x!==body.p_ref);data=body.p_enabled;}
   else if(op==='my_saved_alert_preference')data=state.savedAlerts;
   else if(op==='set_saved_alert_preference'){state.savedAlerts=body.p_enabled;data=state.savedAlerts;}
   else if(op==='my_invites')data={code:'TEST00',joined:0,came:0};
   const accept=req.headers().accept||'';if(accept.includes('vnd.pgrst.object')&&Array.isArray(data))data=data[0]||null;
   return r.fulfill({status,headers:cors,contentType:'application/json',body:status===204?'':JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push({scenario:activeScenario,path:new URL(page.url()).pathname,stack:e.stack||e.message}));await page.route('**/qa-images/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#a8c7a0"/></svg>'}));if(!skipInitial){await page.goto(base+'/event/?id=memory-804');await expect(page.locator('#book')).toBeVisible();
  if(process.env.EXPLORE_WEBKIT) await page.waitForLoadState('networkidle');}
  return{ctx,page,state};
 }
 async function close(f){if(process.env.EXPLORE_WEBKIT) await f.page.waitForLoadState('networkidle');f.page.removeAllListeners('dialog');f.page.on('dialog',d=>d.accept());await f.ctx.close()}

 // For the named scenarios where CI recorded the visible notification
 // prompt intercepting the intended control, follow the real user's Not now
 // path. Never disable the prompt globally or change notification tests.
 const dismissBookingNotification=p=>p.addLocatorHandler(p.locator(".notify-opt-bg"),async()=>{
   await p.locator(".notify-opt-bg").getByRole("button",{name:"Not now",exact:true}).click();
 });
 const request=p=>p.locator('#book button[type=submit]');
 await check("Community discovery: solo event excludes companions and filters actual events",async()=>{
   const f=await fixture({width:390}),{page:p,state:s}=f;
   s.plans[3].tags=["Hosted","Come Alone Club"];s.plans[3].title="Solo Board Games";
   await p.reload();await expect(p.locator("#book input[type=checkbox]")).toBeDisabled();
   await expect(p.getByText("Come Alone Club · one seat per booking")).toBeVisible();
   await p.goto(base+"/events/?solo=1&booking=open");await expect(p.getByRole("heading",{name:"Solo Board Games"})).toBeVisible();
   await expect(p.getByRole("button",{name:"Come Alone Club",exact:true})).toHaveAttribute("aria-pressed","true");
   await close(f);
 });
 await check("Community discovery: profile preferences save, reload and filter Explore",async()=>{
   const f=await fixture(),{page:p,state:s}=f;s.plans[3].category="food";s.plans[3].title="Foodie Dinner";
   // If the real notification opt-in appears, dismiss it through its own control.
   await p.addLocatorHandler(p.locator(".notify-opt-bg"),async()=>{await p.locator(".notify-opt-bg").getByRole("button",{name:"Not now",exact:true}).click();});
   await p.goto(base+"/profile/");await p.getByRole("button",{name:"Foodies",exact:true}).click();
   await p.getByRole("button",{name:"Save my interests"}).click();await expect.poll(()=>s.tribes[0]).toEqual(["foodies"]);
   await p.reload();await expect(p.getByRole("button",{name:"Foodies",exact:true})).toHaveAttribute("aria-pressed","true");
   await p.locator("details.pf-preferences > summary").click();
   await p.getByRole("button",{name:"On · Turn off"}).click();await expect.poll(()=>s.savedAlerts).toBe(false);
   await p.getByRole("link",{name:"Explore my tribe →"}).click();await expect(p.getByRole("heading",{name:"Foodie Dinner"})).toBeVisible();
   await close(f);
 });
 await check("Community discovery: full event seat alerts can be toggled",async()=>{
   const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);s.count=12;await p.reload();
   await p.getByRole("button",{name:"🔔 Notify when a seat opens"}).click();await expect.poll(()=>s.watch).toEqual(["memory-804"]);
   await p.reload();await p.getByRole("button",{name:"🔔 Stop seat alerts"}).click();await expect.poll(()=>s.watch).toEqual([]);
   await close(f);
 });
 await check("Community discovery: waitlist invite confirms interest without booking approval",async()=>{
   const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);s.bookings=[{id:91,plan_ref:"memory-804",status:"pending",party_size:1}];
   s.offer={expires_at:new Date(Date.now()+3600000).toISOString(),accepted_at:null,expired_at:null};
   await p.reload();await p.getByRole("button",{name:"I'm still interested"}).click();await expect(p.getByText("Interest confirmed · awaiting host/team approval.")).toBeVisible();
   expect(s.bookings[0].status).toBe("pending");await close(f);
 });
 await check("Community discovery: cancellation sends selected reason atomically",async()=>{
   const f=await fixture(),{page:p,state:s}=f;s.bookings=[{id:91,plan_ref:"memory-804",status:"pending",party_size:1}];
   // If the real notification opt-in appears, dismiss it through its own control.
   await p.addLocatorHandler(p.locator(".notify-opt-bg"),async()=>{await p.locator(".notify-opt-bg").getByRole("button",{name:"Not now",exact:true}).click();});
   await p.reload();await p.getByRole("button",{name:"Cancel my request"}).click();
   await p.getByLabel("Reason (optional)").selectOption("schedule");await p.getByRole("button",{name:"Yes, cancel"}).click();
   await expect(p.getByRole("heading",{name:"Are you sure about this?"})).toBeVisible();
   expect(s.bookings[0].status).toBe("pending");
   // Actual CancelBooking guard prevents an immediate second tap.
   await p.waitForTimeout(500);await p.getByRole("button",{name:"Confirm cancellation"}).click();
   await expect.poll(()=>s.bookings[0].status).toBe("cancelled");expect(s.bookings[0].cancellation_reason).toBe("schedule");
   await close(f);
 });

 for (const width of [320, 390, 600, 601, 820, 900, 1366]) {
   await check(`swap hero shows the city, event link and hanging cards at ${width}px`, async () => {
     const f = await fixture({ width, touch: width <= 600 });
     const { page, state } = f;
     const plan = state.plans[3];
     state.plans = ['Run Club', 'Cake Painting', 'Introverts’ Dinner'].map((title, i) => ({
       ...plan, id: 920 + i, plan_ref: `hero-${i}`, title, category: ['sports', 'art', 'food'][i],
       image_url: `/images/recaps/gouransh-live-bhilwara/${i + 1}.webp`
     }));
     const closed = new Date(Date.now() + 1200000);
     state.plans.unshift({ ...plan, id: 919, plan_ref: 'closed-hero', title: 'Closed tonight', category: 'night',
       starts_at: closed.toISOString(), starts_on: closed.toISOString().slice(0, 10), image_url: null, event_type: null });
     await page.goto(base + '/');
     const hero = page.locator('.swap-hero');
     await expect(hero.getByRole('heading', { level: 1 })).toBeVisible();
     await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
     await expect(hero.locator('.tag')).toContainText('Jaipur');
     await expect(hero.getByRole('heading',{level:1})).toHaveText('Come solo. Meet your people.');
     await expect(hero.locator('.swap-h1 .swap-to')).toHaveCSS('clip-path','none');
     await expect(hero.getByRole('link',{name:'Find Cake Painting'})).toHaveAttribute('href', /id=hero-1/);
     await expect(hero.locator('.swap-art figure img')).toHaveCount(4);
     for (const photo of await hero.locator('.swap-art figure img').all()) {
       await expect.poll(() => photo.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
     }
     if(width>600){
       await expect(hero.locator('.pol-quip').first()).toBeHidden();
       await page.evaluate(()=>document.fonts.ready);
       const diamond=await hero.locator('.swap-art figure').evaluateAll(cards=>{
         const [top,left,right,bottom]=cards.map(card=>({x:card.offsetLeft+card.offsetWidth/2,y:card.offsetTop}));
         return top.y<left.y && left.y===right.y && right.y<bottom.y
           && left.x<top.x && top.x<right.x && top.x===bottom.x
           && cards.every(card=>parseFloat(getComputedStyle(card,'::before').height)>=20);
       });
       expect(diamond).toBe(true);
       const santa=hero.getByRole('button',{name:'Open Santa’s Christmas card'});
       await expect(santa).toBeVisible();
       expect(await santa.evaluate(el=>el.offsetWidth)).toBeGreaterThanOrEqual(width>=1366 ? 115 : 78);
       expect(await santa.evaluate(el=>{
         const hanger=el.parentElement;
         const rope=getComputedStyle(hanger,'::before');
         return hanger.getBoundingClientRect().bottom-parseFloat(rope.bottom)-parseFloat(rope.height)
           < el.closest('.swap-hero').getBoundingClientRect().top;
       })).toBe(true);
       await hero.locator('.swap-art').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
       const fit=await hero.locator('figcaption').evaluateAll(labels=>labels.every(el=>{
         const range=document.createRange();
         range.selectNodeContents(el);
         const text=range.getBoundingClientRect();
         return el.scrollWidth<=el.clientWidth && getComputedStyle(el).whiteSpace==='nowrap'
           && [.05,.5,.95].every(probe=>el.parentElement.contains(
             document.elementFromPoint(text.x+text.width*probe,text.y+text.height*.75)
           ));
       }));
       expect(fit).toBe(true);
       const cta=hero.getByRole('link',{name:'Explore meetups'});
       expect(await cta.evaluate(el=>{
         el.scrollIntoView({block:'center',behavior:'instant'});
         const box=el.getBoundingClientRect();
         return el.contains(document.elementFromPoint(box.x+box.width/2,box.bottom-3));
       })).toBe(true);
     }
     await expect(hero.getByRole('link', { name: 'Explore meetups' })).toHaveAttribute('href', '/events/');
     expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
     if (width <= 600) {
       expect(await page.locator('#ps-q').evaluate(el => el.getBoundingClientRect().top + scrollY)).toBeLessThan(835);
     }
     await close(f);
   });
 }
 for (const width of [390,1366]) {
   await check(`Santa falls on the third tap and returns after five minutes at ${width}px`,async()=>{
     const touch=width===390;
     const f=await fixture({width,touch}),{page}=f;
     await page.emulateMedia({reducedMotion:'no-preference'});
     await page.clock.install();
     await page.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
     await page.goto(base+'/');
     const santa=page.getByRole('button',{name:'Open Santa’s Christmas card'});
     const hanger=page.locator('[data-santa-state]');
     const tap=()=>touch ? santa.tap() : santa.click();
     await expect(santa).toBeVisible();
     const rope=await hanger.evaluate(el=>{
       const hero=el.closest('.swap-hero').getBoundingClientRect();
       const style=getComputedStyle(el,'::before');
       const end=el.getBoundingClientRect().bottom-parseFloat(style.bottom);
       return {startsAtHero:end-parseFloat(style.height)<=hero.top,visibleLength:end-hero.top};
     });
     expect(rope.startsAtHero).toBe(true);
     expect(rope.visibleLength).toBeGreaterThanOrEqual(touch?105:145);
     await tap();
     const card=page.getByRole('dialog').filter({hasText:'Santa’s surprise'});
     const again=card.getByRole('button',{name:'Tap Santa again'});
     await expect(card.getByText('Merry Christmas')).toBeVisible();
     await expect(card).not.toContainText('One more tap and I’ll fall');
     if (touch) {
       await again.tap();
     } else {
       await card.getByRole('button',{name:'Close card'}).click();
       await expect(santa).toBeFocused();
       await tap();
     }
     await expect(card.getByRole('heading')).toContainText('One more tap and I’ll fall');
     await expect(hanger).toHaveAttribute('data-santa-state','hanging');
     await again.click();
     await expect(card).toHaveCount(0);
     await expect(page.getByRole('link',{name:'Explore meetups',exact:true}).first()).toBeFocused();
     await expect(hanger).toHaveAttribute('data-santa-state','falling');
     await expect(page.getByText('I’m off for a break. See you in five minutes!')).toBeVisible();
     await expect(hanger).toHaveAttribute('data-santa-state','hidden');
     await expect(santa).toBeHidden();
     await page.reload();
     await expect(hanger).toHaveAttribute('data-santa-state','hidden');
     await page.clock.fastForward(4*60*1000);
     await expect(santa).toBeHidden();
     await page.clock.fastForward(60*1000);
     await expect(santa).toBeVisible();
     await tap();
     await expect(card.getByText('Merry Christmas')).toBeVisible();
     await expect(card).not.toContainText('One more tap and I’ll fall');
     await close(f);
   });
 }
 await check('desktop landing circular carousel focuses side cards and follows search and date filters', async () => {
   const f = await fixture({width:1366});
   const {page,state} = f;
   const plan=state.plans[3];
   state.plans = [
     {...plan,id:910,plan_ref:'desktop-910',title:'Run Club',category:'sports'},
     {...plan,id:911,plan_ref:'desktop-911',title:'Boards & Chai',category:'games'},
     {...plan,id:912,plan_ref:'desktop-912',title:'Introverts Dinner',category:'food'},
     {...plan,id:913,plan_ref:'desktop-913',title:'Pottery & Chai',category:'art'},
   ];
   await page.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
   await page.goto(base+'/');
   const discovery=page.locator('.laptop-discovery');
   const ring=discovery.getByRole('region',{name:'Upcoming plans'});
   const current=discovery.locator('.laptop-event-body h3');
   await expect(ring).toHaveAttribute('data-ready','');
   await expect(ring.getByRole('group')).toHaveCount(4);
   await expect(ring).toHaveCSS('height','404px');
   await expect(ring.locator('[data-cc-index="0"] .circular-carousel__tile')).toHaveCSS('width','280px');
   await expect(discovery.getByText('Venue expenses may apply')).toBeVisible();
   await expect(page.locator('.swap-hero .swap-art figure')).toHaveCount(4);
   await expect(page.locator('.laptop-final')).toBeVisible();
   await expect(page.locator('.deck-fan')).toHaveCount(0);

   const clickCard=async (index, centered=false)=>{
     await ring.scrollIntoViewIfNeeded();
     const card=ring.locator(`[data-cc-index="${index}"] .circular-carousel__tile`);
     await expect.poll(()=>card.evaluate(el=>{
       const r=el.getBoundingClientRect();
       return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('[data-cc-index]')?.getAttribute('data-cc-index');
     })).toBe(String(index));
     if (centered) await expect.poll(()=>card.evaluate(el=>{
       const r=el.getBoundingClientRect();
       const stage=el.closest('.circular-carousel').getBoundingClientRect();
       return Math.abs(r.x+r.width/2-stage.x-stage.width/2);
     })).toBeLessThan(2);
     const rect=await card.boundingBox();
     await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
   };
   await clickCard(1);
   await expect(current).toHaveText('Boards & Chai');
   await expect(page).toHaveURL(base+'/');
   await discovery.getByRole('button',{name:'Next plan'}).click();
   await expect(current).toHaveText('Introverts Dinner');
   await ring.press('ArrowLeft');
   await expect(current).toHaveText('Boards & Chai');
   await expect(discovery.getByRole('link',{name:'View details'})).toHaveAttribute('href','/event/?id=desktop-911');
   await clickCard(1,true);
   await expect(page).toHaveURL(/event.*id=desktop-911/);
   await page.goto(base+'/');

   await expect(ring).toHaveAttribute('data-ready','');
   await ring.evaluate(el=>window.scrollBy({top:el.getBoundingClientRect().bottom+18,behavior:'instant'}));
   await expect.poll(()=>ring.evaluate(el=>el.getBoundingClientRect().bottom)).toBeLessThan(0);
   await discovery.getByRole('button',{name:'Next plan'}).click();
   await expect(current).toHaveText('Boards & Chai');
   await discovery.getByRole('button',{name:'Sports',exact:true}).click();
   await expect(ring).toHaveCount(0);
   await expect(discovery.locator('.laptop-event-image')).toHaveAttribute('href','/event/?id=desktop-910');
   await discovery.getByRole('searchbox',{name:'Search meetups'}).fill('not a real meetup');
   await expect(discovery.getByText('No upcoming meetups match your filters.')).toBeVisible();
   await discovery.getByRole('button',{name:'Clear filters'}).click();
   await expect(ring.getByRole('group')).toHaveCount(4);
   await discovery.getByRole('combobox',{name:'Select date'}).selectOption('today');
   await expect(ring).toHaveCount(0);
   await discovery.getByRole('button',{name:'Clear filters'}).click();
   for (const width of [1024, 1280, 1440, 1920]) {
     await page.setViewportSize({width,height:850});
     await expect(ring).toBeVisible();
     expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
   }
   for (const width of [1023,768,390]) {
     await page.setViewportSize({width,height:850});
     await expect(page.locator('#ps-q')).toBeVisible();
     await expect(page.locator('#deck .circular-carousel')).toBeVisible();
     await expect(discovery).toHaveCount(0);
     await expect(page.locator('.laptop-final')).toBeHidden();
   }
   await page.setViewportSize({width:1366,height:850});
   await expect(ring.getByRole('group')).toHaveCount(4);
   await discovery.getByRole('searchbox',{name:'Search meetups'}).fill('Run Club');
   await expect(current).toHaveText('Run Club');
   await discovery.getByRole('button',{name:'Search',exact:true}).click();
   await expect(page).toHaveURL(/events.*q=Run\+Club/);
   await close(f);
 });
 await check('landing carousel follows horizontal wheel gestures without a click', async () => {
   const f = await fixture({ width: 900 });
   const { page, state } = f;
   for (const [id, title] of [[901, 'Second plan'], [902, 'Third plan']]) {
     state.plans.push({ ...state.plans[3], id, plan_ref: `memory-${id}`, title });
   }
   await page.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
   await page.goto(base + '/');
   const carousel = page.getByRole('region', { name: 'Upcoming plans' });
   await carousel.hover();
   const current = page.locator('#deck .deck-info h3');
   await expect(current).toHaveText('Boards & Chai');
   await expect(page.locator('#deck').getByRole('button', {name:/sound on|sound off/i})).toHaveCount(0);
   await page.mouse.wheel(35, 3);
   await expect(current).not.toHaveText('Boards & Chai');
   await carousel.press('Home');
   await expect(current).toHaveText('Boards & Chai');
   await carousel.hover();
   const scroll = await page.evaluate(() => scrollY);
   await page.mouse.wheel(0, 150);
   await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(scroll);
   await expect(current).toHaveText('Boards & Chai');
   await expect(page).toHaveURL(base + '/');
   await close(f);
 });
 await check('landing carousel settles a small trackpad gesture during a stationary press', async () => {
   const f = await fixture({width:900,touch:true});
   const {page,state} = f;
   state.plans.push({...state.plans[3],id:901,plan_ref:'memory-901',title:'Second plan'});
   await page.emulateMedia({ reducedMotion:'no-preference' });
   await page.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
   await page.goto(base+'/');
   await page.getByRole('button',{name:'Pause plan carousel'}).click();
   const fan = page.getByRole('region',{name:'Upcoming plans'});
   await fan.hover({position:{x:10,y:10}});
   const shift = () => fan.evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
   await page.mouse.wheel(20,0);
   await expect.poll(shift,{intervals:[10]}).toBeLessThan(-2);
   await page.mouse.down();
   await expect.poll(shift).toBe(0);
   await page.mouse.up();
   await expect(fan.locator('.front .deck-hit')).toHaveAttribute('href',/memory-804$/);
   await close(f);
 });
 await check('landing carousel touch drag snaps, scrolls vertically and opens the centered plan', async()=>{
   const f=await fixture({width:390,touch:true}),{page,state}=f;
   await page.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
   const coverFiles=['boards-and-chai','cake-painting','book-swap','pottery-and-chai','book-swap','pottery-and-chai'];
   state.plans[3].image_url='/images/landing/boards-and-chai.webp';
   for(const id of [901,902,903,904,905]) state.plans.push({...state.plans[3],id,plan_ref:'memory-'+id,title:'Plan '+id,
     image_url:'/images/landing/'+coverFiles[id-900]+'.webp'});
   await page.goto(base+'/');
   const deck=page.locator('#deck');
   const carousel=deck.getByRole('region',{name:'Upcoming plans'});
   await expect(carousel).toHaveAttribute('data-ready','');
   await expect(carousel.getByRole('group')).toHaveCount(6);
   await carousel.scrollIntoViewIfNeeded();
   if(process.env.DEAL_RING_CAPTURE) await carousel.screenshot({path:process.env.DEAL_RING_CAPTURE,animations:'disabled'});
   const position=async()=>{
     const rect=await carousel.boundingBox();
     return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
   };
   const cdp=await page.context().newCDPSession(page);
   const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
   const point=await position();
   await touch('touchStart',[point]);
   for(let dx=20;dx<=140;dx+=20){
     await touch('touchMove',[{x:point.x-dx,y:point.y}]);
     await page.waitForTimeout(25);
   }
   await touch('touchEnd',[]);
   const matrix=()=>carousel.locator('.circular-carousel__ring').evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m31);
   await expect(deck.locator('.deck-info h3')).not.toHaveText('Boards & Chai');
   await expect.poll(async()=>{const v=await matrix();return Math.min(...[0,-Math.sqrt(3)/2,Math.sqrt(3)/2].map(target=>Math.abs(v-target)));}).toBeLessThan(0.01);
   const active=await deck.getByRole('link',{name:'Request a seat'}).getAttribute('href');
   expect(active).not.toContain('memory-804');
   const scrollY=await page.evaluate(()=>window.scrollY);
   const vertical=await position();
   await touch('touchStart',[vertical]);
   for(const dy of [15,40,65,90]) await touch('touchMove',[{x:vertical.x,y:vertical.y-dy}]);
   await touch('touchEnd',[]);
   await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(scrollY);
   await expect(page).toHaveURL(base+'/');
   await carousel.scrollIntoViewIfNeeded();
   const center=await position();
   await page.touchscreen.tap(center.x,center.y);
   await expect(page).toHaveURL(new URL(active,base).href);
   await close(f);
 });
 await check('landing carousel four-plan date filter keeps side cards reachable',async()=>{
   const f=await fixture({width:390,touch:true}),{page,state}=f;
   await page.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
   await page.clock.setFixedTime(new Date('2026-12-09T12:00:00Z'));
   Object.assign(state.plans[3],{starts_on:'2026-12-10',starts_at:'2026-12-10T13:00:00Z',ends_at:'2026-12-10T15:00:00Z'});
   for(const id of [901,902,903]) state.plans.push({...state.plans[3],id,plan_ref:'memory-'+id,title:'Plan '+id});
   await page.goto(base+'/');
   const deck=page.locator('#deck');
   const carousel=deck.getByRole('region',{name:'Upcoming plans'});
   await expect(carousel).toHaveAttribute('data-ready','');
   await expect(carousel.getByRole('group')).toHaveCount(4);
   await carousel.scrollIntoViewIfNeeded();
   const side=await carousel.locator('[data-cc-index="1"] .circular-carousel__tile').evaluate(el=>{
     const r=el.getBoundingClientRect();
     const x=r.left+r.width/2,y=r.top+r.height/2;
     return {x,y,index:document.elementFromPoint(x,y)?.closest('[data-cc-index]')?.getAttribute('data-cc-index')};
   });
   expect(side.index).toBe('1');
   await page.touchscreen.tap(side.x,side.y);
   await expect(deck.locator('.deck-info h3')).toHaveText('Plan 901');
   await expect(page).toHaveURL(base+'/');
   await deck.getByRole('button',{name:'Next plan'}).tap();
   await expect(deck.locator('.deck-info h3')).toHaveText('Plan 902');
   await deck.getByRole('button',{name:'Previous plan'}).tap();
   await expect(deck.locator('.deck-info h3')).toHaveText('Plan 901');
   await deck.getByRole('tab',{name:'Tomorrow',exact:true}).tap();
   await expect(carousel.getByRole('group')).toHaveCount(4);
   await expect(deck.locator('.deck-info h3')).toHaveText('Boards & Chai');
   await expect(carousel.locator('.circular-carousel__live')).toHaveText('Boards & Chai, 1 of 4');
   await close(f);
 });
 const booking=()=>({id:91,plan_ref:'memory-804',status:'pending',party_size:1,paid_at:null,created_at:new Date().toISOString()});
 await check('free event explains the actual request and venue states',async()=>{
   const f=await fixture(),p=f.page;
   await expect(p.locator('#book')).toContainText('Check Your plans for confirmation');
   await expect(p.locator('#book')).not.toContainText('Your request is saved');
   await expect(p.locator('#where')).toContainText('after confirmation');
   await expect(p.locator('#where')).not.toContainText('and payment');
   await close(f);
 });
 await check('changing group size updates the total before payment',async()=>{
   const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);
   Object.assign(s.plans[3],{price:199,price_type:'reservation'});
   await p.reload();
   const book=p.locator('#book');
   await expect(book.locator('.amt')).toHaveText('₹199');
   await expect(book).toContainText('per person');
   await expect(book).toContainText('₹0 due now');
   await expect(request(p)).toHaveText('Request · ₹0 now');
   await p.getByRole('checkbox',{name:/I’m bringing a friend/}).check();
   await expect(book.getByText('Total for 2 seats',{exact:true})).toBeVisible();
   await expect(book.getByText('₹398',{exact:true})).toBeVisible();
   await expect(book).toContainText('₹0 due now');
   await expect(request(p)).toHaveText('Request · ₹0 now');
   await p.getByRole('checkbox',{name:/I’m bringing a friend/}).uncheck();
   await expect(book.getByText('Total for 2 seats',{exact:true})).toHaveCount(0);
   await expect(book.locator('.amt')).toHaveText('₹199');
   expect(s.orders).toBe(0);expect(s.verifies).toBe(0);expect(s.writes).toHaveLength(0);
   await close(f);
 });
 await check('Explore preserves search when date filters return zero results',async()=>{
   const f=await fixture(),p=f.page;await dismissBookingNotification(p);
   await p.goto(base+'/events/?q=chai%20boards&when=today');
   await expect(p.getByRole('heading',{name:'No meetups match these filters.',exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Browse all dates'}).click();
   await expect(p.getByRole('searchbox',{name:'Search plans'})).toHaveValue('chai boards');
   await expect(p.getByRole('link',{name:'Boards & Chai, free booking',exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Save',exact:true}).click();
   await expect(p.getByRole('button',{name:'Remove from saved',exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Remove from saved',exact:true}).click();
   await p.getByRole('button',{name:'Close card'}).click();
   await expect(p.getByRole('button',{name:'Save',exact:true})).toBeVisible();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 for(const width of [320,390,1366]) await check('Explore date selector fits and clears at '+width,async()=>{
   const f=await fixture({width,logged:false,touch:width<600 && !process.env.EXPLORE_WEBKIT}),{page:p}=f;
   await p.goto(base+'/events/');
   await p.getByRole('button',{name:'Filters',exact:true}).click();
   const panel=p.getByRole('dialog',{name:'Filters'}),dates=panel.getByRole('combobox',{name:'Choose a specific date'});
   await expect(dates.locator('option')).toHaveCount(29);
   await expect.poll(()=>panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
   const last = await dates.locator('option').last().getAttribute('value');
   await dates.selectOption(last);
   await expect(dates).toHaveValue(last);
   await expect(p).toHaveURL(/date=/);
   await expect(panel.getByRole('button',{name:'Clear all',exact:true})).toBeInViewport();
   await expect(panel.getByRole('button',{name:/Show .* dates?/})).toBeInViewport();
   await panel.getByRole('button',{name:'Clear all',exact:true}).click();
   await expect(p).not.toHaveURL(/date=/);
   await expect(dates).toHaveValue('');
   await dates.selectOption({index:1});
   await expect(p).toHaveURL(/date=/);
   await panel.getByRole('button',{name:/Show .* dates?/}).click();
   await expect(panel).toHaveCount(0);
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 for (const width of [320,390,1366]) await check('Explore premium responsive filters and card navigation at '+width,async()=>{
   const f=await fixture({width,logged:false,touch:width<600}),{page:p,state:s}=f;
   s.plans[3].category='food';
   await p.goto(base+'/events/');
   await expect(p.getByRole('heading',{name:'Explore meetups.'})).toBeVisible();
   await expect(p.getByRole('group',{name:'Quick date filters'}).getByRole('button',{name:'All dates',exact:true})).toHaveAttribute('aria-pressed','true');
   await expect(p.getByRole('combobox',{name:'Choose a specific date'})).toHaveCount(0);
   await expect(p.getByRole('link',{name:'Boards & Chai, free booking',exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Filters',exact:true}).click();
   const panel=p.getByRole('dialog',{name:'Filters'});
   await expect(panel.getByText('Category',{exact:true})).toBeVisible();
   await panel.getByRole('button',{name:'Food & cafés',exact:true}).click();
   await expect(panel.getByRole('button',{name:'Food & cafés',exact:true})).toHaveAttribute('aria-pressed','true');
   const dateSelector=panel.getByRole('combobox',{name:'Choose a specific date'});
   await expect(dateSelector.locator('option')).toHaveCount(29);
   const oneDate=await dateSelector.locator('option').filter({hasText:/ · 1 meetup$/}).first().getAttribute('value');
   await dateSelector.selectOption(oneDate);
   await expect(panel.getByRole('button',{name:'Show 1 date',exact:true})).toBeVisible();
   await panel.getByRole('button',{name:'Show 1 date',exact:true}).click();
   await expect(panel).toHaveCount(0);
   await expect(p.getByRole('group',{name:'Quick date filters'}).getByRole('button',{name:'All dates',exact:true})).toHaveAttribute('aria-pressed','false');
   await p.getByRole('group',{name:'Quick date filters'}).getByRole('button',{name:'All dates',exact:true}).click();
   await expect(p.getByRole('group',{name:'Quick date filters'}).getByRole('button',{name:'All dates',exact:true})).toHaveAttribute('aria-pressed','true');
   await p.getByRole('tab',{name:'Map view'}).click();
   await expect(p.getByRole('tab',{name:'Map view'})).toHaveAttribute('aria-selected','true');
   await p.getByRole('tab',{name:'List view'}).click();
   await expect(p.getByRole('link',{name:'Boards & Chai, free booking',exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Save',exact:true}).click();
   await expect(p.getByRole('button',{name:'Remove from saved',exact:true})).toBeVisible();
   await p.getByRole('button',{name:'Remove from saved',exact:true}).click();
   await p.getByRole('button',{name:'Close card'}).click();
   await expect(p.getByRole('button',{name:'Save',exact:true})).toBeVisible();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await expect(p.locator('.x-filter-btn')).toHaveCSS('font-size','14px');
   await expect(p.getByRole('group',{name:'Quick date filters'})).toHaveCSS('display','grid');
   await expect(p.locator('.x-grid .card').first()).toHaveCSS('display','grid');
   await p.waitForTimeout(850);
   if(process.env.EXPLORE_SHOTS) await p.screenshot({path:path.join(process.env.EXPLORE_SHOTS,`explore-v2-${process.env.EXPLORE_WEBKIT?'webkit':'chromium'}-${width}.png`)});
   await p.getByRole('link',{name:'Boards & Chai, free booking',exact:true}).click();
   await expect(p).toHaveURL(/id=memory-804/);
   await expect(p.locator('#book')).toBeVisible();
   await close(f);
 });
 for(const width of [320,390,1366]) await check(`customer discovery UX at ${width}px`,async()=>{
   const f=await fixture({width,touch:width<600}),{page:p,state:s}=f;await dismissBookingNotification(p);
   s.plans.push({...s.plans[3],id:999,plan_ref:'qa-hidden',title:'QA TEST ONLY · push notification'});
   await p.goto(base+'/events/');
   await expect(p.getByRole('link',{name:'Boards & Chai, free booking',exact:true})).toBeVisible();
   await expect(p.getByText('QA TEST ONLY · push notification')).toHaveCount(0);
   await expect(p.getByRole('group',{name:'Quick category filters'})).toBeVisible();
   await p.getByRole('searchbox',{name:'Search plans'}).fill('no-match-xyz');
   await expect(p.getByRole('heading',{name:'No meetups match these filters.',exact:true})).toBeVisible();
   await p.getByRole('region',{name:'No meetups match these filters.',exact:true}).getByRole('button',{name:'Clear search',exact:true}).click();
   await expect(p.getByRole('searchbox',{name:'Search plans'})).toHaveValue('');
   await expect(p.locator('.x-card-action').first()).toBeVisible();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await p.getByRole('link',{name:'Boards & Chai, free booking',exact:true}).click();
   await expect(p).toHaveURL(/id=memory-804/);
   await expect(p.locator('#book')).toContainText('Venue expenses may apply');
   await expect(p.locator('#booking-form')).toBeVisible();
   expect(s.writes).toHaveLength(0);
   await close(f);
 });
 for(const width of [320,390,768,1366]) await check(`compact city, cards and event page at ${width}px`,async()=>{
   const f=await fixture({width,touch:width<600,logged:width!==320}),{page:p,state:s}=f;
   if(width>=768) await dismissBookingNotification(p);
   const title='An Extremely Long Board Games & Chai Night With Friends';
   const place='Corner Café by the Long Named Shopping Centre in Sargasan';
   s.cities=[{slug:'ahmedabad',name:'Ahmedabad/Gandhinagar',is_live:true},{slug:'jaipur',name:'Jaipur',is_live:true}];
   const description='Chai and board games in a small group. Meet people and try the games your host will bring. Bonus round: keep the conversation going over another cup.';
   Object.assign(s.plans[3],{title,area:place,city_slug:'ahmedabad',tags:['Board Games'],blurb:description});
   s.users[0].city_slug='ahmedabad';
   await p.evaluate(()=>localStorage.setItem('mt-browsing-city',JSON.stringify('jaipur')));
   await p.goto(base+'/events/');
   const cityButton=p.getByRole('button',{name:'Jaipur',exact:true});
   await expect(cityButton).toBeVisible();
   await expect(p.getByRole('link',{name:title+', free booking',exact:true})).toHaveCount(0);
   await cityButton.click();
   const picker=p.getByRole('dialog',{name:'Choose your city'});
   await picker.getByRole('button',{name:/Ahmedabad \/ Gandhinagar/}).click();
   const city=p.getByRole('button',{name:'Ahmedabad / Gandhinagar',exact:true});
   await expect(city).toBeVisible();
   await expect(city.locator('.city-label')).toHaveCount(1);
   await expect(city.locator('.city-part')).toHaveCount(2);
   await expect(city.locator('.city-part').first()).toHaveText('Ahmedabad');
   await expect(city.locator('.city-part').last()).toHaveText(/Gandhinagar$/);
   expect(await city.evaluate(el=>{const r=el.getBoundingClientRect(), last=el.parentElement.parentElement.lastElementChild.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&last.right<=innerWidth;})).toBe(true);
   const card=p.locator('article.card').filter({has:p.getByRole('link',{name:title+', free booking',exact:true})});
   const cardTitle=card.getByRole('heading',{name:title,exact:true});
   const cardPlace=card.getByText(place,{exact:true});
   for(const line of [cardTitle,cardPlace]){
     await expect(line).toBeVisible();
     expect(await line.evaluate(el=>{const css=getComputedStyle(el);return el.clientWidth<=el.parentElement.clientWidth && (css.webkitLineClamp==='2' || css.textOverflow==='ellipsis');})).toBe(true);
   }
   await expect(card.getByText('Board Games',{exact:true})).toHaveCount(0);
   await expect(card.getByText(/Everyone|18\+/)).toHaveCount(0);
   await expect(card.locator('.event-card-heading > .when')).toHaveText('5 PM');
   await expect(card.locator('.event-card-heading > h3')).toHaveText(title);
   const badge=await card.locator('.dbadge').boundingBox();
   const save=await card.locator('.save-btn').boundingBox();
   expect(save.y).toBeGreaterThanOrEqual(badge.y+badge.height);
   if(process.env.COMPACT_CAPTURE) await p.getByText('Showing Ahmedabad/Gandhinagar',{exact:false}).waitFor({state:'hidden'});
   if(process.env.COMPACT_CAPTURE) await p.screenshot({path:`${process.env.COMPACT_CAPTURE}-cards-${width}.png`,animations:'disabled'});
   await card.getByRole('link',{name:title+', free booking',exact:true}).click();
   await expect(p.getByRole('heading',{level:1,name:title,exact:true})).toBeVisible();
   await expect(p.getByText('Host not confirmed yet',{exact:false})).toHaveCount(1);
   await expect(p.locator('#book')).toContainText('Venue expenses may apply');
   await expect(p.locator('#book')).not.toContainText(place);
   await expect(p.getByText('The public location label is shown above.',{exact:false})).toBeVisible();
   expect((await p.locator('#event-intro').textContent()).length).toBeLessThanOrEqual(96);
   await p.getByRole('button',{name:'Read more',exact:true}).click();
   await expect(p.locator('#event-intro')).toHaveText(description);
   await expect(p.locator('#book .priority')).toHaveCount(0);
   await expect(p.locator('#book')).not.toContainText(/Everyone|18\+/);
   await expect(p.getByText('Apni entry choose karo',{exact:true})).toHaveCount(0);
   await expect(p.getByRole('button',{name:width===320?'Log in to request a free seat':'Request a free seat',exact:true})).toBeVisible();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   if(process.env.COMPACT_CAPTURE) await p.screenshot({path:`${process.env.COMPACT_CAPTURE}-detail-${width}.png`,animations:'disabled'});
   expect(s.writes).toHaveLength(0);
   await close(f);
 });
 for(const width of [390,1366]) await check(`ended meetup stays out of booking recommendations at ${width}px`,async()=>{
   const f=await fixture({width,touch:width<600}),{page:p,state:s}=f;
   await dismissBookingNotification(p);
   await p.clock.setFixedTime(new Date('2026-12-09T12:00:00Z'));
   const ended={
     ...s.plans[3],id:951,plan_ref:'x951-jaipur-20261209',title:'Morning Sketch Meetup',
     starts_on:'2026-12-09',starts_at:'2026-12-09T02:00:00Z',ends_at:'2026-12-09T04:00:00Z',host_id:17,
     booking_closes_at:'2026-12-09T01:00:00Z',price:200,price_type:'reservation',
   };
   const later={starts_on:'2026-12-13',starts_at:'2026-12-13T14:00:00Z',ends_at:'2026-12-13T16:00:00Z',booking_closes_at:'2026-12-13T13:00:00Z'};
   Object.assign(s.plans[3],later);
   const upcoming={...s.plans[3],id:952,plan_ref:'x952-jaipur-20261213',title:'Lakeside Sketch Meetup'};
   s.plans.push(ended,upcoming);
   await p.reload();
   const recommendations=p.getByRole('heading',{name:'More plans to try'}).locator('..').locator('..');
   await expect(recommendations.getByRole('link',{name:'Lakeside Sketch Meetup, free booking',exact:true})).toHaveCount(1);
   await expect(recommendations.getByRole('link',{name:'Morning Sketch Meetup',exact:true})).toHaveCount(0);
   s.hostProfile={id:17,name:'Riya',city:'jaipur',bio:'',gallery:[],reviews:[],events:[]};
   if(process.env.EXPLORE_WEBKIT) await p.waitForLoadState('networkidle');
   await p.goto(base+'/host-profile/?id=17');
   const endedCard=p.locator('article.card').filter({has:p.getByRole('link',{name:ended.title,exact:true})});
   await expect(endedCard.getByText('Ended',{exact:true})).toBeVisible();
   await expect(endedCard.getByText(ended.area,{exact:true})).toBeVisible();
   await expect(endedCard.getByRole('button',{name:'Save',exact:true})).toHaveCount(0);
   await expect(endedCard.locator('.card-foot')).toHaveCount(0);
   if(process.env.EXPLORE_WEBKIT) await p.waitForLoadState('networkidle');
   await endedCard.getByRole('link',{name:ended.title,exact:true}).click();
   await expect(p.getByRole('heading',{name:ended.title,exact:true})).toBeVisible();
   await expect(p.locator('#book .book-top')).toHaveCount(0);
   await expect(p.locator('.mobile-book')).toHaveCount(0);
   await expect(p.locator('#book button[type=submit]')).toHaveCount(0);
   await expect(p.getByRole('link',{name:/See what.s on/})).toBeVisible();
   s.bookings=[{id:99,plan_ref:ended.plan_ref,status:'approved',party_size:1,paid_at:'2026-12-08T12:00:00Z',paid_amount:20000}];
   s.rooms=[{plan_ref:ended.plan_ref,title:ended.title,can_send:true,unread:0}];
   await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect(p.locator('#book')).toContainText('Booking history');
   await expect(p.locator('#book')).toContainText('Paid');
   await expect(p.locator('#book a[href*="/ticket/"]')).toHaveCount(0);
   await expect(p.locator('#book').getByRole('link',{name:/Community chat/})).toBeVisible();
   expect(s.writes).toHaveLength(0);
   await close(f);
 });
 await check('next date advances when booking closes while the page stays open',async()=>{
   const f=await fixture({width:1366}),{page:p,state:s}=f;
   await p.clock.install({time:new Date('2026-12-09T12:00:00Z')});
   const dates=[
     ['x961-jaipur-20261208','2026-12-08','2026-12-08T14:00:00Z','2026-12-08T16:00:00Z'],
     ['x962-jaipur-20261209','2026-12-09','2026-12-09T13:02:00Z','2026-12-09T15:00:00Z'],
     ['x963-jaipur-20261210','2026-12-10','2026-12-10T14:00:00Z','2026-12-10T16:00:00Z'],
   ];
   s.plans=dates.map(([plan_ref,starts_on,starts_at,ends_at],i)=>({...s.plans[3],id:961+i,plan_ref,starts_on,starts_at,ends_at,booking_closes_at:new Date(Date.parse(starts_at)-3600000).toISOString()}));
   await p.goto(base+'/event/?id='+dates[0][0]);
   const next=p.locator('#book').getByRole('link',{name:/Next date:/});
   await expect(next).toHaveAttribute('href','/event/?id='+dates[1][0]);
   await p.clock.fastForward(130000);
   await expect(next).toHaveAttribute('href','/event/?id='+dates[2][0]);
   await close(f);
 });
 await check('event location refreshes after approval and cancellation',async()=>{
   const f=await fixture(),{page:p,state:s}=f;
   s.plans[3].plan_ref='x804-jaipur-20261212';
   s.meetingInfo=[{landmark:'Public venue landmark',meeting_point:null,has_pin:true}];
   s.bookings=[{id:91,plan_ref:s.plans[3].plan_ref,status:'pending',party_size:1}];
   await p.goto(base+'/event/?id='+s.plans[3].plan_ref);
   const location=p.locator('#where');
   await expect(location.getByText('Public venue landmark',{exact:false})).toBeVisible();
   await expect(location.getByText('Private rehearsal address',{exact:true})).toHaveCount(0);
   s.bookings[0].status='approved';
   await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
   // Approval alone must not reveal venue details before the release window.
   await expect(location.getByText(/Exact details are scheduled/)).toBeVisible();
   await expect(location.getByText('Private rehearsal address',{exact:true})).toHaveCount(0);
   await p.clock.setFixedTime(new Date(new Date(s.plans[3].starts_at).getTime()-90*60*1000));
   await p.reload();
   await expect(location.getByText('Private rehearsal address',{exact:true})).toBeVisible();
   await expect(location.getByText(/View the public location in Google Maps/)).toHaveCount(0);
   s.bookings[0].status='cancelled';
   await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await expect(location.getByText('Private rehearsal address',{exact:true})).toHaveCount(0);
   await expect(location.getByText('Public venue landmark',{exact:false})).toBeVisible();
   await close(f);
 });
 await check('desktop login keeps the note and all sign-in controls in the first viewport', async()=>{
   const f=await fixture({logged:false,width:1024}),p=f.page;
   await p.emulateMedia({reducedMotion:'no-preference'});
   const note=p.locator('.login-typing-note');
   const card=p.locator('.auth-card');
   const submit=p.getByRole('button',{name:'Log in →',exact:true});
   for (const viewport of [{width:1024,height:600},{width:1366,height:600},{width:1366,height:768},{width:1920,height:900}]) {
     await p.setViewportSize(viewport);
     await p.goto(base+'/login/');
     await expect(submit).toBeVisible();
     await expect(card).toHaveCSS('transform','none');
     await p.evaluate(()=>document.fonts.ready);
     await expect(note).toHaveCount(1);
     await expect(note).toBeVisible();
     for (const control of [submit,card,p.getByRole('button',{name:'Forgot password?'}),card.getByRole('link',{name:'house rules'})]) {
       const rect=await control.boundingBox();
       expect(rect.y).toBeGreaterThanOrEqual(0);
       expect(rect.y+rect.height).toBeLessThanOrEqual(viewport.height);
     }
     const n=await note.boundingBox(),c=await card.boundingBox();
     expect(n.x+n.width).toBeLessThan(c.x);
     expect(await note.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(24);
     expect(await p.evaluate(()=>scrollY)).toBe(0);
   }
   await p.getByRole('tab',{name:'Sign up'}).click();
   await expect(p.getByRole('button',{name:/Create account/})).toBeVisible();
   await p.getByRole('tab',{name:'Log in'}).click();
   await p.getByRole('button',{name:'Forgot password?'}).click();
   await expect(p.getByRole('button',{name:/Send reset link/})).toBeVisible();
   await p.getByRole('button',{name:/Back to log in/}).click();
   await expect(submit).toBeVisible();
   await close(f);
 });
 await check('login note is immediately readable and silent, including reduced motion',async()=>{
   const f=await fixture({logged:false,width:390,touch:true}),p=f.page;
   await p.addInitScript(()=>{
     window.loginClicks=0;
     const create=AudioContext.prototype.createBufferSource;
     AudioContext.prototype.createBufferSource=function(){
       window.loginClicks++;
       return create.call(this);
     };
   });
   await p.goto(base+'/login/');
   const note=p.locator('.login-typing-note');
   await expect(note).toHaveText(/Log in to find/);
   await p.getByLabel('Email',{exact:true}).tap();
   await note.scrollIntoViewIfNeeded();
   expect(await p.evaluate(()=>window.loginClicks)).toBe(0);
   await expect(note.locator('.login-typing-pending')).toHaveCount(0);
   await p.getByRole('button',{name:'Forgot password?'}).tap();
   await expect(note).toHaveCount(0);
   await expect(p.getByRole('button',{name:'Send reset link',exact:false})).toBeVisible();
   await p.emulateMedia({reducedMotion:'reduce'});
   await p.goto(base+'/login/');
   await note.scrollIntoViewIfNeeded();
   await expect(note.locator('.login-typing-pending')).toHaveCount(0);
   await p.getByLabel('Email',{exact:true}).tap();
   expect(await p.evaluate(()=>window.loginClicks)).toBe(0);
   await close(f);
 });
 await check('customer mobile login and profile checklist',async()=>{
   const guest=await fixture({logged:false,width:390,touch:true});
   await guest.page.goto(base+'/events/');
   await expect(guest.page.getByRole('navigation',{name:'Main (mobile)'}).getByRole('link',{name:'Log in'})).toBeVisible();
   await close(guest);
   const f=await fixture({width:390,touch:true});
   await f.page.goto(base+'/profile/');
   await expect(f.page.locator('.pf-score')).toHaveAttribute('open','');
   await expect(f.page.locator('.ps-checks')).toBeVisible();
   await close(f);
 });
 await check('Explore series count matches the event page and all alternative dates open',async()=>{
   const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);
   const first=s.plans[3];
   for(let i=1;i<=6;i++){
     const shift=value=>new Date(Date.parse(value)+i*864e5).toISOString();
     s.plans.push({...first,id:810+i,plan_ref:`memory-${810+i}`,starts_on:shift(first.starts_at).slice(0,10),
       starts_at:shift(first.starts_at),ends_at:shift(first.ends_at),booking_closes_at:shift(first.booking_closes_at)});
   }
   await p.goto(base+'/events/?q=chai%20boards');
   await expect(p.getByText("6 more dates",{exact:true})).toBeVisible();
   await p.getByRole('link',{name:'Boards & Chai, free booking',exact:true}).click();
   const alternatives=p.getByRole('region',{name:'Choose another date',exact:true});
   await expect(alternatives.getByRole('link')).toHaveCount(4);
   await alternatives.getByText('Show 2 more dates').click();
   await expect(alternatives.locator('details a')).toHaveCount(2);
   await alternatives.locator('details a').last().click();
   await expect(p).toHaveURL(/id=memory-816/);
   await close(f);
 });
 for(const width of [320,390,1366]) await check('Booking journey tracker state and no overflow at '+width,async()=>{
   const f=await fixture({width}),{page:p,state:s}=f;
   const free=s.plans[3];
   s.plans.push({...free,id:901,plan_ref:'memory-901',title:'Paid pottery',price:499,price_type:'reservation'});
   s.plans.push({...free,id:902,plan_ref:'memory-902',title:'Pending coffee'});
   s.bookings=[{...booking(),status:'approved'},{...booking(),id:92,plan_ref:'memory-901',status:'approved'},{...booking(),id:93,plan_ref:'memory-902',status:'pending'}];
   await p.goto(base+'/saved/');
   const upcoming=p.getByRole('region',{name:'Upcoming plans'});
   const freeRow=upcoming.locator('.plan-row').filter({hasText:'Boards & Chai'}), paidRow=upcoming.locator('.plan-row').filter({hasText:'Paid pottery'}), pendingRow=upcoming.locator('.plan-row').filter({hasText:'Pending coffee'});
   const tracker=row=>row.getByRole('region',{name:'Booking journey'});
   await expect(tracker(freeRow).locator('li')).toHaveCount(3);
   await expect(tracker(freeRow).getByText('Your pass is ready')).toBeVisible();
   await expect(tracker(paidRow).locator('li')).toHaveCount(4);
   await expect(tracker(paidRow).locator('li').last()).toHaveAttribute('data-state','locked');
   await expect(paidRow.getByRole('link',{name:/View pass/})).toHaveCount(0);
   await expect(tracker(pendingRow).getByText('Awaiting team approval')).toBeVisible();
   await expect(tracker(pendingRow).locator('li').last()).toHaveAttribute('data-state','locked');
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 for(const width of [320,390,1366]) await check('Your Plans premium tabs, booking actions, chat access, review and saved removal at '+width,async()=>{
   const f=await fixture({width}),{page:p,state:s}=f;await dismissBookingNotification(p);
   const next=s.plans[3], shift=(v,n)=>new Date(Date.parse(v)+n*86400000).toISOString();
   s.plans.push({...next,id:901,plan_ref:'memory-901',title:'Pottery & Chai',image_url:'/images/events/Pottery & Chai/cover.webp',price:499,price_type:'reservation',starts_at:shift(next.starts_at,1),ends_at:shift(next.ends_at,1),starts_on:shift(next.starts_at,1).slice(0,10),booking_closes_at:shift(next.booking_closes_at,1)});
   s.plans.push({...next,id:902,plan_ref:'memory-902',title:'Coffee Rave',image_url:'/images/events/Coffee Rave/cover.webp',starts_at:shift(next.starts_at,2),ends_at:shift(next.ends_at,2),starts_on:shift(next.starts_at,2).slice(0,10),booking_closes_at:shift(next.booking_closes_at,2)});
   next.image_url='/images/events/Boards & Chai/cover.webp';s.manualPaise=99800;
   s.plans[0].title='Mafia Night';s.plans[0].image_url='/images/events/Mafia Night/cover.webp';
   s.bookings=[{...booking(),status:'approved'},{...booking(),id:92,plan_ref:'memory-901',status:'approved',party_size:2},{...booking(),id:93,plan_ref:'memory-902'},{...booking(),id:94,plan_ref:'memory-801',status:'approved',paid_at:new Date().toISOString()}];
   s.rooms=[{plan_ref:'memory-804',title:'Boards & Chai',can_send:true,unread:2},{plan_ref:'memory-801',title:'Mafia Night',can_send:false,unread:0}];
   await p.goto(base+'/events/');
   await p.locator('.card').filter({has:p.getByRole('link',{name:'Coffee Rave, free booking',exact:true})}).getByRole('button',{name:'Save',exact:true}).click();
   await p.goto(base+'/saved/');
   const nav=p.getByRole('navigation',{name:'Your plans sections'}), upcoming=p.getByRole('region',{name:'Upcoming plans'});
   await expect(nav.getByRole('button',{name:'Upcoming 3'})).toHaveAttribute('aria-pressed','true');
   await expect(upcoming.getByRole('heading',{name:'Action needed'})).toBeVisible();
   const priority=upcoming.locator('.plan-row').first();await expect(priority).toContainText('Pottery & Chai');
   const payment=priority.getByRole('region',{name:'Payment and confirmation'});
   await expect(payment).toBeVisible();
   await expect(payment).toContainText('Payment total');
   await expect(payment.getByText('₹998.00',{exact:true})).toBeVisible();
   await expect(payment).toContainText('payment instructions as shared');
   await expect(payment.getByRole('button',{name:"I've paid (optional)"})).toBeVisible();
   await expect(priority.getByRole('button',{name:/Pay .* to confirm|Pay & confirm|Test Cashfree/})).toHaveCount(0);
   expect(s.orders).toBe(0);expect(s.verifies).toBe(0);
   // The legal policy link says "Pass delivery", but is not an entry pass.
   await expect(priority.getByRole('link',{name:'Pass delivery',exact:true})).toHaveAttribute('href','/delivery/');
   await expect(priority.getByRole('link',{name:/pass|chat/i}).filter({hasNotText:/^Pass delivery$/})).toHaveCount(0);
   await expect(priority.locator('a[href^="/ticket/"], a[href^="/chat/"]')).toHaveCount(0);
   const confirmed=upcoming.locator('.plan-row').filter({hasText:'Boards & Chai'});
   await expect(confirmed.getByRole('link',{name:'View pass →'})).toBeVisible();
   await expect(confirmed.getByRole('link',{name:/Community chat.*2 unread/})).toBeVisible();
   const pending=upcoming.locator('.plan-row').filter({hasText:'Coffee Rave'});await expect(pending).toContainText('Awaiting approval');await expect(pending.getByRole('link',{name:/pass|chat/i})).toHaveCount(0);
   await expect(confirmed.getByText('Booking details',{exact:true})).toBeVisible();
   await confirmed.getByText('Booking details',{exact:true}).click();await expect(confirmed.locator('.drop')).toBeVisible();await confirmed.getByText('Booking details',{exact:true}).click();
   expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   if(process.env.PLANS_SHOTS){const nudge=p.getByRole('button',{name:'Hide this reminder'});if(await nudge.isVisible())await nudge.click();await p.setViewportSize({width,height:width<600?1100:1000});await p.evaluate(()=>{document.activeElement?.blur();scrollTo(0,0)});await p.waitForTimeout(2200);await p.screenshot({path:path.join(process.env.PLANS_SHOTS,'upcoming-'+width+'.png'),fullPage:false});}
   await nav.getByRole('button',{name:'History 1'}).click();
   const past=p.getByRole('region',{name:'Past and cancelled bookings'});
   await expect(past.getByText('Event ended',{exact:true})).toBeVisible();await expect(past.locator('a[href*="/ticket/"]')).toHaveCount(0);
   await expect(past.getByRole('link',{name:/Community chat.*Read-only/})).toBeVisible();
   await expect(past.getByRole('radio',{name:'5 stars',exact:true})).toBeVisible();
   if(process.env.PLANS_SHOTS){const nudge=p.getByRole('button',{name:'Hide this reminder'});if(await nudge.isVisible())await nudge.click();await p.setViewportSize({width,height:width<600?1100:1000});await p.evaluate(()=>{document.activeElement?.blur();scrollTo(0,0)});await p.waitForTimeout(2200);await p.screenshot({path:path.join(process.env.PLANS_SHOTS,'past-'+width+'.png'),fullPage:false});}
   await nav.getByRole('button',{name:'Saved 1'}).click();
   const saved=p.getByRole('region',{name:'Saved events'});await expect(saved.getByRole('link',{name:'View event →'})).toBeVisible();
   if(process.env.PLANS_SHOTS){const nudge=p.getByRole('button',{name:'Hide this reminder'});if(await nudge.isVisible())await nudge.click();await p.setViewportSize({width,height:width<600?1100:1000});await p.evaluate(()=>{document.activeElement?.blur();scrollTo(0,0)});await p.waitForTimeout(2200);await p.screenshot({path:path.join(process.env.PLANS_SHOTS,'saved-'+width+'.png'),fullPage:false});}
   await saved.getByRole('button',{name:'Remove Coffee Rave from saved'}).click();
   const emptyCard=p.getByRole('dialog',{name:'Cleared your saved plans?'});
   await expect(emptyCard).toBeVisible();
   await expect(emptyCard.getByRole('button',{name:'Close card'})).toBeFocused();
   await expect(p.locator('.toast')).toHaveCount(0);
   const cardBox=await emptyCard.boundingBox();
   expect(cardBox.width).toBeGreaterThanOrEqual(Math.min(300,width-24));
   expect(cardBox.height).toBeGreaterThan(230);
   if(process.env.REACTION_SHOTS && width===390) await emptyCard.screenshot({path:path.join(process.env.REACTION_SHOTS,'saved-card.png'),animations:'disabled'});
   await emptyCard.getByRole('button',{name:'Undo',exact:true}).click();
   await expect(saved.getByRole('button',{name:'Remove Coffee Rave from saved'})).toBeVisible();
   await expect(nav.getByRole('button',{name:'Saved 1'})).toBeVisible();
   await nav.getByRole('button',{name:'Upcoming 3'}).click();await expect(confirmed.getByRole('link',{name:'View pass →'})).toBeVisible();
   await close(f);
 });
 await check('Your Plans premium guest and booking error recovery',async()=>{
   const guest=await fixture({logged:false,width:320});await guest.page.goto(base+'/saved/');
   await expect(guest.page.getByRole('region',{name:'Upcoming plans'}).getByRole('button',{name:'Log in',exact:true})).toBeVisible();
   await guest.page.getByRole('navigation',{name:'Your plans sections'}).getByRole('button',{name:'Saved 0'}).click();
   await expect(guest.page.getByText('Nothing saved yet')).toBeVisible();await close(guest);
   const f=await fixture();await dismissBookingNotification(f.page);f.state.bookingsFail=true;await f.page.goto(base+'/saved/');
   await expect(f.page.getByRole('alert').filter({hasText:'Couldn’t load your bookings'})).toBeVisible();
   await expect(f.page.getByRole('region',{name:'Upcoming plans'}).locator('.skeleton')).toHaveCount(0);
   f.state.bookingsFail=false;await f.page.getByRole('button',{name:'Retry',exact:true}).click();
   await expect(f.page.getByText('No upcoming plans')).toBeVisible();await close(f);
 });
 await check('desktop event uses available width and keeps the poster and booking action above the fold',async()=>{
   const f=await fixture({width:1366,verified:true});
   try {
     const {page:p,state:s}=f;
     s.plans[3]={...s.plans[3],plan_ref:'x1125-bhilwara-20261213',title:'Yeh Shaam Mastani · Sunday Jamming Session',city_slug:'bhilwara',host_id:17,host_name:'Riya'};
     s.hostPhoto='/qa-images/host-17.svg';s.users[0].city_slug='bhilwara';
     await p.goto(base+'/event/?id=x1125-bhilwara-20261213');
     const poster=p.getByRole('img',{name:'Cover for Yeh Shaam Mastani · Sunday Jamming Session',exact:true});
     const card=p.locator('#book');
     await expect(poster).toBeVisible();
     await expect(p.locator('#ice')).toBeVisible();
     const hostAvatar=p.locator('.ev-head img[alt="Riya"]');
     await expect(hostAvatar).toHaveAttribute('src',s.hostPhoto);
     await expect.poll(()=>hostAvatar.evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
     const avatarSize=()=>hostAvatar.evaluate(image=>[image.offsetWidth,image.offsetHeight,image.parentElement.offsetWidth,image.parentElement.offsetHeight]);
     for(const width of [1366,1800]){
       await p.setViewportSize({width,height:768});
       const layout=await p.evaluate(()=>{
         const poster=document.querySelector('.ev-hero').getBoundingClientRect();
         const card=document.querySelector('#book');
         const column=card.parentElement.getBoundingClientRect();
         const submit=card.querySelector('button[type="submit"]').getBoundingClientRect();
         return {left:poster.left,right:innerWidth-column.right,aligned:poster.top===column.top,
           widerBooking:column.width>poster.width,aboveFold:Math.max(poster.bottom,submit.bottom)<=innerHeight};
       });
       expect(layout).toMatchObject({aligned:true,widerBooking:true,aboveFold:true});
       expect(layout.left).toBeLessThanOrEqual(width===1366?48:175);
       expect(Math.abs(layout.left-layout.right)).toBeLessThanOrEqual(1);
       await expect.poll(avatarSize).toEqual([24,24,28,28]);
     }
     await p.getByRole('checkbox',{name:/bringing a friend/}).check();
     await expect(p.getByRole('textbox',{name:'Full name'})).toBeVisible();
     await expect(p.getByRole('textbox',{name:'Mobile number'})).toBeVisible();
     await p.setViewportSize({width:390,height:844});
     await expect.poll(()=>card.evaluate(el=>el.getBoundingClientRect().top-document.querySelector('.ev-hero').getBoundingClientRect().top)).toBeLessThan(0);
     await expect.poll(avatarSize).toEqual([24,24,28,28]);
   } finally { await close(f); }
 });

 await check('seat icebreaker stays stable and saves the matching question and requires an answer',async()=>{
   const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);
   const question=p.locator('label[for="ice"]');
   await expect(question).toHaveText(/^(Which board game always gets your group laughing\?|What board game have you been wanting to try\?)\s*\(required\)$/);
   const prompt=(await question.textContent()).trim().replace(/\s*\(required\)$/, '');
   await p.reload();
   await expect(question).toContainText(prompt);
   await request(p).click();
   expect(s.writes).toHaveLength(0);
   await p.locator('#ice').fill('The dice get one dramatic encore.');
   await request(p).click();
   await expect.poll(()=>s.writes[0]?.icebreaker).toBe('Q: '+prompt+'\nA: The dice get one dramatic encore.');
   await close(f);
 });
 await check('paid seat request records icebreaker and blocks checkout until approval',async()=>{
   const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);
   s.plans[3].price=199;s.plans[3].price_type='reservation';
   await p.reload();
   await expect(request(p)).toHaveText('Request · ₹0 now');
   await expect(p.locator('#book')).toContainText('₹0 due now');
   const question=p.locator('label[for="ice"]');
   const prompt=(await question.textContent()).trim().replace(/\s*\(required\)$/, '');
   await p.locator('#ice').fill('Nobody can flip the board.');
   await request(p).click();
   await expect.poll(()=>s.writes[0]?.icebreaker).toBe('Q: '+prompt+'\nA: Nobody can flip the board.');
   expect(s.orders).toBe(0);expect(s.verifies).toBe(0);
   await expect.poll(()=>s.bookings[0]?.status).toBe('pending');
   await expect(p.locator('#book .status-card')).toContainText('Awaiting team approval');
   const panel=p.getByRole('region',{name:'Payment and confirmation'});
   await expect(panel).toHaveCount(0);
   await expect(p.getByRole('button',{name:/Pay & confirm|Test Cashfree/})).toHaveCount(0);
   expect(s.manualActions??[]).toHaveLength(0);
   s.bookings[0].status='approved'; await p.reload();
   await expect(panel).toBeVisible();
   await expect(panel).toContainText('199');
   await expect(panel).toContainText('payment instructions as shared');
   await expect(p.getByRole('button',{name:/Pay & confirm|Test Cashfree/})).toHaveCount(0);
   await expect(panel.locator('input')).toHaveCount(0);
   await panel.getByRole('button',{name:"I've paid (optional)"}).click();
   await expect(panel).toContainText('Payment reported');
   expect(s.manualActions.filter(x=>x.p_action==='report')).toHaveLength(1);
   expect(s.manualActions.find(x=>x.p_action==='report').p_reference).toBeUndefined();
   expect(s.bookings[0].paid_at).toBeNull();
   expect(s.orders).toBe(0);expect(s.verifies).toBe(0);
   await p.goto(base+'/ticket/?id=memory-804');
   await expect(p.getByRole('heading',{name:'No pass here yet.'})).toBeVisible();
   // Simulate a separate authorized bank-credit confirmation, not the guest report.
   s.bookings[0].paid_at=new Date().toISOString();s.bookings[0].paid_amount=19900;
   await p.goto(base+'/ticket/?id=memory-804&verified=1');
   await expect(p.getByRole('img',{name:/Door pass for/})).toBeVisible();
   expect(s.orders).toBe(0);expect(s.verifies).toBe(0);
   await close(f);
 });
 await check('plus one requires name and a valid mobile before sending', async()=>{
   const f=await fixture({width:390}),{page:p,state:s}=f;await dismissBookingNotification(p);
   await p.locator('#ice').fill('I would sing a classic.');
   await p.getByRole('checkbox',{name:/bringing a friend/}).check();
   await expect(p.getByLabel('Full name',{exact:true})).toHaveAttribute('required','');
   await p.getByLabel('Full name',{exact:true}).fill('Test Friend');
   await expect(p.getByLabel('Mobile number',{exact:true})).toHaveAttribute('required','');
   await p.getByLabel('Mobile number',{exact:true}).fill('123');
   await request(p).click();
   await expect(p.getByRole('alert').filter({hasText:/valid mobile/})).toBeVisible();
   expect(s.writes).toHaveLength(0);
   await p.getByLabel('Mobile number',{exact:true}).fill('98765 43210');
   await request(p).click();
   await expect.poll(()=>s.writes.length).toBe(1);
   expect(s.writes[0]).toMatchObject({party_size:2,companion_name:'Test Friend',companion_phone:'+919876543210'});
   await close(f);
 });
 await check('booking status stays compact after joining on desktop and mobile',async()=>{
   const f=await fixture({width:1366}),{page:p,state:s}=f;await dismissBookingNotification(p);
   try {
     await p.locator('#ice').fill('I’m looking forward to meeting everyone.');
     await request(p).click();
     const card=p.locator('#book .status-card');
     const cancel=card.getByRole('button',{name:'Cancel my request',exact:true});
     await expect(card).toContainText('Awaiting team approval');
     await expect(cancel).toBeVisible();
     const metrics=()=>card.evaluate(element=>({height:element.offsetHeight, cancelBottom:element.querySelector('button').getBoundingClientRect().bottom}));
     const desktop=await metrics();
     expect(desktop.height).toBeLessThanOrEqual(155);
     expect(desktop.cancelBottom).toBeLessThan(768);
     s.bookings[0].status='waitlisted';
     s.count=12;
     await p.setViewportSize({width:390,height:844});
     await p.reload();
     await expect(card).toContainText('Waitlist position 2');
     await expect(cancel).toBeVisible();
     expect((await metrics()).height).toBeLessThanOrEqual(175);
   } finally { await close(f); }
 });
 await check('booking requires valid WhatsApp and verified email, then resumes original plan',async()=>{
   const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);
   try {
     s.private[0].phone=null;
     await p.locator('#ice').fill('Looking forward to meeting everyone.');
     await request(p).click();
     await expect(p).toHaveURL(/profile\/\?contact=1&booking=1/);
     expect(s.writes.length).toBe(0);
     const phone=p.getByLabel(/WhatsApp number/);
     await phone.fill('1234');
     await p.getByRole('button',{name:'Save and continue'}).click();
     await expect(p.locator('.welcome-err')).toContainText('valid 10-digit');
     await phone.fill('9876543210');
     await p.getByRole('button',{name:'Save and continue'}).click();
     await expect(p).toHaveURL(/event\//);
     expect(s.private[0].phone).toBe('+919876543210');
     await p.locator('#ice').fill('Looking forward to meeting everyone.');
     await request(p).click();
     await expect.poll(()=>s.writes.length).toBe(1);
   } finally { await close(f); }
 });
 await check('unverified email blocks booking and contact completion',async()=>{
   const f=await fixture({emailVerified:false}),{page:p,state:s}=f;await dismissBookingNotification(p);
   try { await p.locator('#ice').fill('Looking forward to meeting everyone.');await request(p).click();
     await expect(p).toHaveURL(/profile\/\?contact=1&booking=1/);
     await p.getByRole('button',{name:'Save and continue'}).click();
     await expect(p.locator('.welcome-err')).toContainText('Verify your email');
     expect(s.writes.length).toBe(0);
   } finally {await close(f);}
 });
 await check('login sends members with missing contact details to focused form',async()=>{
   const f=await fixture(),{page:p,state:s}=f;
   try {
     s.private[0].phone=null;
     await p.goto(base+'/login/');
     await expect(p).toHaveURL(/profile\/\?contact=1/);
     await expect(p.getByRole('heading',{name:'Contact details'})).toBeVisible();
     await expect(p.getByRole('button',{name:'Skip for now'})).toHaveCount(0);
   }finally{await close(f);}
 });
 await check('verified request double-click saves once and survives reload/My Plans',async()=>{const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);await p.locator('#ice').fill('I’m looking forward to meeting everyone.');await request(p).dblclick();await expect.poll(()=>s.writes.length).toBe(1);await p.reload();await expect(p.getByRole('button',{name:'Cancel my request',exact:true})).toBeVisible();await p.goto(base+'/saved/');await expect(p.locator('.plan-row')).toContainText('Awaiting approval');await close(f)});
 await check('hostless event accepts free requests but blocks payment until verified',async()=>{const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);s.plans[3].verificationPending=true;await p.reload();await expect(p.locator('#book')).toContainText('No payment to submit a request');await expect(request(p)).toHaveText('Request a free seat');await expect(request(p)).toBeVisible();await p.locator('#ice').fill('I’m looking forward to meeting everyone.');await request(p).click();await expect.poll(()=>s.writes.length).toBe(1);await expect(p.getByRole('button',{name:'Cancel my request',exact:true})).toBeVisible();s.plans[3].price=199;s.plans[3].price_type='reservation';s.bookings=[{...booking(),status:'approved'}];await p.reload();const panel=p.getByRole('region',{name:'Payment and confirmation'});await expect(panel).toBeVisible();await expect(panel).toContainText('Payment is not available. Contact Minglos.');await expect(panel.getByRole('button',{name:"I've paid (optional)"})).toHaveCount(0);await expect(p.getByRole('button',{name:/Pay & confirm|Test Cashfree/})).toHaveCount(0);await expect(p.getByRole('link',{name:/My door pass/})).toHaveCount(0);expect(s.orders).toBe(0);expect(s.verifies).toBe(0);expect((s.manualActions??[]).filter(x=>x.p_action==='report')).toHaveLength(0);await close(f)});
 await check('hostless live events discoverable on desktop; QA and inactive excluded',async()=>{const f=await fixture({width:1440}),{page:p,state:s}=f;s.plans[3].verificationPending=true;s.plans.push({...s.plans[3],id:900,plan_ref:'qa-900',title:'QA TEST ONLY fake'},{...s.plans[3],id:901,plan_ref:'inactive-901',title:'Inactive meetup',is_active:false});await p.goto(base+'/events/');await expect(p.getByText('Boards & Chai',{exact:true}).first()).toBeVisible();await expect(p.getByText('QA TEST ONLY fake',{exact:true})).toHaveCount(0);await expect(p.getByText('Inactive meetup',{exact:true})).toHaveCount(0);await p.goto(base+'/event/?id=qa-900');await expect(request(p)).toHaveCount(0);await close(f)});
 await check('request failure unlocks retry; full event joins waitlist without payment',async()=>{const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);s.requestFail=true;await p.locator('#ice').fill('I’m looking forward to meeting everyone.');await request(p).click();await expect(p.getByText("Couldn't send your request: Request unavailable",{exact:true})).toBeVisible();s.requestFail=false;s.count=12;await p.reload();await expect(request(p)).toContainText('Join the waiting list');await p.locator('#ice').fill('I’m looking forward to meeting everyone.');await request(p).click();await expect.poll(()=>s.bookings[0]?.status).toBe('waitlisted');expect(s.orders).toBe(0);expect(s.writes.at(-1)?.icebreaker).toContain('I’m looking forward to meeting everyone.');await close(f)});
 await check('cancelled guest booking remains in History with no pass or payment actions', async () => {
   const f = await fixture({width:320});
   const {page, state} = f;
   state.bookings = [{...booking(), status:'approved'}];
   await page.addLocatorHandler(page.locator(".notify-opt-bg"),async()=>{await page.locator(".notify-opt-bg").getByRole("button",{name:"Not now",exact:true}).click();});
   await page.goto(base + '/saved/');
   await page.getByRole('button', {name:"I can't make it"}).click();
   await page.getByRole('button', {name:'Yes, cancel'}).click();
   await expect(page.getByRole('heading',{name:'Are you sure about this?'})).toBeVisible();
   expect(state.bookings[0].status).toBe('approved');
   await page.waitForTimeout(500);await page.getByRole('button',{name:'Confirm cancellation',exact:true}).click();
   const cancellationCard = page.getByRole('dialog',{name:/Maybe next time/});
   await expect(cancellationCard).toBeVisible();
   await expect(cancellationCard).toContainText('Booking cancelled');
   if(process.env.REACTION_SHOTS) await cancellationCard.screenshot({path:path.join(process.env.REACTION_SHOTS,'cancel-card.png'),animations:'disabled'});
   await cancellationCard.getByRole('button',{name:'Got it'}).click();
   const cancelled = page.getByRole('region', {name:'Closed bookings', exact:true});
   await expect(cancelled).toContainText('Boards & Chai');
   await expect(cancelled).toContainText('This booking no longer holds a seat.');
   await expect(cancelled.getByRole('link', {name:/pass|chat/i})).toHaveCount(0);
   await page.reload();
   await expect(cancelled).toBeVisible();
   await expect(page.getByRole('button', {name:'Upcoming 0'})).toBeVisible();
   expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
   await close(f);
 });
 await check('cancellation with no updated row is never reported as success on event or saved page',async()=>{for(const path of['/event/?id=memory-804','/saved/']){const f=await fixture(),{page:p,state:s}=f;await p.addLocatorHandler(p.locator(".notify-opt-bg"),async()=>{await p.locator(".notify-opt-bg").getByRole("button",{name:"Not now",exact:true}).click();});s.bookings=[booking()];s.zeroCancel=true;await p.goto(base+path);await p.getByRole('button',{name:path.startsWith('/event')?'Cancel my request':'Cancel my spot',exact:true}).click();await p.getByRole('button',{name:'Yes, cancel',exact:true}).click();await expect(p.getByRole('heading',{name:'Are you sure about this?'})).toBeVisible();expect(s.bookings[0].status).toBe('pending');await p.waitForTimeout(500);await p.getByRole('button',{name:'Confirm cancellation',exact:true}).click();await expect(p.locator('.toast[data-tone=red]').getByText('Your booking changed. Status refreshed; cancellation was not confirmed.',{exact:true})).toBeVisible();expect(s.bookings[0].status).toBe('pending');await expect(p.getByText(/Maybe next time/)).toHaveCount(0);await close(f)}});
 await check('isolated cancellation and rebooking reuse the original request',async()=>{const f=await fixture(),{page:p,state:s}=f;await p.addLocatorHandler(p.locator(".notify-opt-bg"),async()=>{await p.locator(".notify-opt-bg").getByRole("button",{name:"Not now",exact:true}).click();});try{s.bookings=[booking()];await p.reload();await p.getByRole('button',{name:'Cancel my request',exact:true}).click();await p.getByRole('button',{name:'Yes, cancel',exact:true}).click();await expect(p.getByRole('heading',{name:'Are you sure about this?'})).toBeVisible();expect(s.bookings[0].status).toBe('pending');await p.waitForTimeout(500);await p.getByRole('button',{name:'Confirm cancellation',exact:true}).click();await expect.poll(()=>s.bookings[0].status).toBe('cancelled');await p.reload();await p.locator('#ice').fill('I am looking forward to meeting everyone.');await request(p).click();await expect.poll(()=>s.bookings[0].status).toBe('pending');expect(s.bookings).toHaveLength(1);expect(s.bookings[0].id).toBe(91);await p.goto(base+'/saved/');await expect(p.locator('.plan-row')).toContainText('Awaiting approval');}finally{await close(f)}});
 await check('successful cancellation persists after refresh',async()=>{const f=await fixture(),{page:p,state:s}=f;await p.addLocatorHandler(p.locator(".notify-opt-bg"),async()=>{await p.locator(".notify-opt-bg").getByRole("button",{name:"Not now",exact:true}).click();});s.bookings=[booking()];await p.reload();await p.getByRole('button',{name:'Cancel my request',exact:true}).click();await p.getByRole('button',{name:'Yes, cancel',exact:true}).click();await expect(p.getByRole('heading',{name:'Are you sure about this?'})).toBeVisible();expect(s.bookings[0].status).toBe('pending');await p.waitForTimeout(500);await p.getByRole('button',{name:'Confirm cancellation',exact:true}).click();await expect.poll(()=>s.bookings[0].status).toBe('cancelled');await expect(p.getByText(/Maybe next time/)).toBeVisible();await p.reload();await expect(request(p)).toBeVisible();await close(f)});
 for (const width of [390,1366]) await check('manual UPI booking no member UTR '+width,async()=>{
   const f=await fixture({width}),{page:p,state:s}=f;await dismissBookingNotification(p);
   try{
    s.plans[3].price=199;s.plans[3].price_type='reservation';s.plans[3].payment_mode='whatsapp';
    s.bookings=[{...booking(),status:'approved'}];
    await p.goto(base+'/ticket/?id=memory-804');await expect(p.getByRole('heading',{name:'No pass here yet.'})).toBeVisible();
    await p.goto(base+'/saved/');
    const panel=p.getByRole('region',{name:'Payment and confirmation'});
    await expect(panel).toBeVisible();await expect(panel).toContainText(/199/);
    await expect(panel.locator('input')).toHaveCount(0);
    await expect(p.getByRole('button',{name:/Pay & confirm|Test Cashfree/})).toHaveCount(0);
    await panel.getByRole('button',{name:"I've paid (optional)"}).click();
    await expect(panel).toContainText('Payment reported');
    expect(s.manualActions.filter(x=>x.p_action==='report')).toHaveLength(1);
    expect(s.manualActions.find(x=>x.p_action==='report').p_reference).toBeUndefined();
    expect(s.orders).toBe(0);expect(s.verifies).toBe(0);
    await p.goto(base+'/ticket/?id=memory-804&unverified=1');await expect(p.getByRole('heading',{name:'No pass here yet.'})).toBeVisible();
    // Simulate the independently verified admin bank-credit write.
    s.bookings[0].paid_at=new Date().toISOString();s.bookings[0].paid_amount=19900;
    await p.goto(base+'/ticket/?id=memory-804&verified=1');await expect(p.locator('.pass')).toBeVisible();
    expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   }finally{await close(f)}
 });
 await check('last seat prevents a friend booking and closed deadline prevents a request',async()=>{const f=await fixture({width:320}),{page:p,state:s}=f;s.count=11;await p.reload();await expect(p.locator('#book input[type=checkbox]')).toBeDisabled();expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);s.plans[3].starts_at=new Date(Date.now()+1800000).toISOString();s.plans[3].booking_closes_at=new Date(Date.now()-1800000).toISOString();await p.reload();await expect(p.locator('#book')).toContainText('Registration closed');await expect(request(p)).toHaveCount(0);expect(s.writes).toHaveLength(0);await close(f)});
 await check('door pass uses desktop space and keeps the mobile reading order',async()=>{
   const f=await fixture({width:1366}),{page:p,state:s}=f;
   try {
     s.bookings=[{...booking(),status:'approved',party_size:2}];
     await p.setViewportSize({width:1366,height:768});
     await p.goto(base+'/ticket/?id=memory-804');
     await expect(p.getByRole('region',{name:'Seat approved'})).toBeVisible();
     await expect(p.getByRole('img',{name:/Door pass for/})).toBeVisible();
     await expect(p.locator('.pass-name')).toContainText('+1');
     const layout=()=>p.evaluate(()=>{
       const box=selector=>document.querySelector(selector).getBoundingClientRect();
       const pass=box('.pass'), facts=box('.ticket-facts'), invite=box('.invite');
       const leftColumn=document.querySelector('.pass').parentElement.getBoundingClientRect();
       return {width:box('.ticket-wrap').width, sideBySide:box('.ticket-facts').left>box('.pass').right,
         stacked:box('.ticket-facts').top>box('.pass').bottom, qrWidth:box('.pass .qr').width,
         qrHeight:box('.pass .qr').height, fits:document.documentElement.scrollWidth===innerWidth,
         aligned:Math.abs(pass.width-facts.width)<1 && Math.abs(pass.width-invite.width)<1 &&
           Math.abs(leftColumn.top-facts.top)<1 && Math.abs(pass.bottom-invite.bottom)<1};
     });
     await expect.poll(layout).toMatchObject({width:1120,sideBySide:true,stacked:false,qrWidth:260,qrHeight:260,fits:true,aligned:true});
     await expect(p.getByRole('link',{name:'Plan details',exact:true})).toBeVisible();
     await expect(p.getByRole('button',{name:/Invite friends/})).toBeVisible();
     await p.reload();
     await expect(p.getByRole('img',{name:/Door pass for/})).toBeVisible();
     await expect(p.getByRole('region',{name:'Seat approved'})).toHaveCount(0);
     await expect.poll(layout).toMatchObject({sideBySide:true,aligned:true});
     await p.setViewportSize({width:960,height:768});
     await expect.poll(layout).toMatchObject({sideBySide:true,aligned:true,fits:true});
     await p.setViewportSize({width:390,height:844});
     await expect.poll(layout).toMatchObject({width:390,sideBySide:false,stacked:true,qrWidth:260,qrHeight:260,fits:true});
   } finally { await close(f); }
 });
 await check('pending, cancelled and refunded bookings never expose a door pass',async()=>{const f=await fixture(),{page:p,state:s}=f;for(const v of[{status:'pending',paid_at:'2026-12-01'},{status:'cancelled',paid_at:'2026-12-01'},{status:'approved',paid_at:'2026-12-01',refund_status:'refunded'}]){s.bookings=[{...booking(),...v}];await p.goto(base+'/ticket/?id=memory-804&case='+v.status+(v.refund_status||''));await expect(p.getByRole('heading',{name:'No pass here yet.'})).toBeVisible();await expect(p.locator('.pass')).toHaveCount(0)}await close(f)});
 await check('manual UPI booking retry when payment status unavailable',async()=>{
   const f=await fixture(),{page:p,state:s}=f;await dismissBookingNotification(p);try{
    s.plans[3].price=199;s.plans[3].price_type='reservation';s.bookings=[{...booking(),status:'approved'}];
    s.manualFailure=true;await p.goto(base+'/event/?id=memory-804');
    const panel=p.getByRole('region',{name:'Payment and confirmation'});
    await expect(panel.getByRole('alert')).toContainText('Payment details could not be loaded');
    s.manualFailure=false;await panel.getByRole('button',{name:'Refresh payment status'}).click();
    await expect(panel.getByRole('button',{name:"I've paid (optional)"})).toBeVisible();
    expect(s.orders).toBe(0);
   }finally{await close(f)}
 });
 for (const width of [320,390]) await check(`Weekend preview mobile at ${width}`, async () => {
   const f = await fixture({width, touch:true});
   const {page, state} = f;
   const shots = process.env.WEEKEND_SHOTS;
   const pauseForDemo = () => process.env.WEEKEND_VIDEO ? page.waitForTimeout(1400) : Promise.resolve();
   const additions = ['Coffee Rave','Book Swap','Pottery & Chai'].map((title, index) => {
     const start = new Date(Date.now() + (5 + index) * 86400000);
     return {...state.plans[3], id:810 + index, plan_ref:'memory-' + (810 + index), title, event_type:title,
       starts_on:start.toISOString().slice(0,10), starts_at:start.toISOString(), ends_at:new Date(+start+7200000).toISOString(),
       booking_closes_at:new Date(+start-3600000).toISOString()};
   });
   state.plans.push(...additions, {...additions[0],id:819,plan_ref:'closed-next',booking_closes_at:new Date(Date.now()-60000).toISOString()});
   state.bookings = [{...booking(),status:'approved'}];
   await page.evaluate(() => localStorage.setItem('mt-city',JSON.stringify('jaipur')));
   await page.goto(base+'/');
   const slip = page.getByRole('dialog').filter({has:page.getByRole('button',{name:'Dismiss plan suggestions'})});
   await expect(slip).toHaveCount(0);
   await expect(page.getByRole('heading',{name:'First meetup?'})).toHaveCount(0);
   await expect(page.locator('#faq')).toHaveCount(0);
   await page.evaluate(simulateNoActivation=>{
     if(simulateNoActivation) Object.defineProperty(navigator,'userActivation',{configurable:true,value:{hasBeenActive:false}});
     Math.random=()=>simulateNoActivation ? 0 : .99;
     window.sundaySoundCalls=0;
     const start=AudioBufferSourceNode.prototype.start;
     AudioBufferSourceNode.prototype.start=function(...args){
       window.sundaySoundCalls++;
       return start.apply(this,args);
     };
     HTMLMediaElement.prototype.play=function(){window.sundaySoundCalls++;return Promise.resolve();};
   },width===320);
   if(width===390) await page.touchscreen.tap(4,180);
   const started=Date.now();
   await expect.poll(async()=>{await page.evaluate(()=>window.scrollTo(0,innerHeight*3 + (scrollY === innerHeight*3 ? 10 : 0)));return slip.isVisible()},{timeout:10000}).toBe(true);
   expect(Date.now()-started).toBeGreaterThanOrEqual(width===320 ? 2100 : 4200);
   const expectedSlogan = width === 320 ? "Life’s scrolling by. Ready to step out?" : "Skip the algorithm. Find your people.";
   await expect(slip.getByRole('heading',{name:expectedSlogan})).toBeVisible();
   const fits = await slip.evaluate(el => {
     const title = el.querySelector('h2').getBoundingClientRect();
     const action = el.querySelector('button:last-child').getBoundingClientRect();
     const bounds = el.getBoundingClientRect();
     return title.bottom <= action.top && action.top - title.bottom <= 20 && action.bottom <= bounds.bottom && bounds.bottom - action.bottom <= 20 && el.scrollHeight <= el.clientHeight + 1;
   });
   expect(fits).toBe(true);
   await expect(slip).toHaveCSS("background-color", "rgb(243, 255, 37)");
   await expect(slip).toHaveCSS("animation-name", /unroll/);
   await expect(slip.getByRole("button",{name:/sound/i})).toHaveCount(0);
   const frame=await slip.boundingBox();
   expect(frame.height).toBeLessThanOrEqual(frame.width + 12);
   expect(await slip.locator("h2").evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(26);
   expect(frame.width).toBeLessThan(270);
   const closePopup=slip.getByRole('button',{name:'Dismiss plan suggestions'});
   await expect(slip.getByRole('heading',{name:expectedSlogan})).toBeFocused();
   await expect(closePopup).toHaveCSS('outline-style','none');
   await page.keyboard.press('Shift+Tab');
   await expect(closePopup).toBeFocused();
   await expect(closePopup).toHaveCSS('outline-style','solid');
   await slip.getByRole('heading',{name:expectedSlogan}).focus();
   const closeBox=await closePopup.boundingBox();
   expect(Math.abs(frame.x+frame.width/2-width/2)).toBeLessThan(3);
   expect(Math.abs(frame.y+frame.height/2-844/2)).toBeLessThan(3);
   expect(closeBox.x).toBeGreaterThan(frame.x+frame.width/2);
   expect(closeBox.y-frame.y).toBeLessThan(16);
   if(width===390) await expect.poll(()=>page.evaluate(()=>window.sundaySoundCalls)).toBe(1);
   else await expect.poll(()=>page.evaluate(()=>window.sundaySoundCalls)).toBe(0);
   if(shots) await page.screenshot({path:path.join(shots,`01-scroll-${width}.png`), animations:'disabled'});
   await pauseForDemo();
   await slip.getByRole('button',{name:/Show me 3 plans/}).tap();
   await expect(slip.getByRole('link')).toHaveCount(3);
   const planFrame=await slip.boundingBox();
   expect(planFrame.height).toBeLessThan(360);
   await expect(slip.getByRole('link',{name:/Boards & Chai/})).toHaveAttribute('href','/event/?id=memory-804');
   await expect(slip.getByRole('link',{name:/Coffee Rave/})).toHaveAttribute('href','/event/?id=memory-810');
   if(shots) await page.screenshot({path:path.join(shots,`01b-plans-${width}.png`),animations:'disabled'});
   await slip.getByRole('button',{name:'Dismiss plan suggestions'}).tap();
   await page.reload();
   await page.evaluate(()=>window.scrollTo(0,innerHeight*4));
   await expect(slip).toHaveCount(0);

   await page.goto(base+'/safety/#faq');
   await page.getByText('Is this a meetup or speed dating?',{exact:true}).tap();
   await expect(page.getByText(/It’s a meetup/)).toBeVisible();
   if(shots) await page.screenshot({path:path.join(shots,`02-faq-${width}.png`), animations:'disabled'});
   await pauseForDemo();

   await page.goto(base+'/saved/');
   await page.getByRole('link',{name:'View pass →'}).tap();
   const approval = page.getByRole('region',{name:'Seat approved'});
   await expect(approval).toBeVisible();
   await expect(approval).toContainText('Your seat is approved.');
   await expect(page.getByRole('img',{name:'Door pass for Asha'})).toBeVisible();
   if(shots) await page.screenshot({path:path.join(shots,`03-approval-${width}.png`), animations:'disabled'});
   await pauseForDemo();
   await page.reload();
   await expect(page.getByRole('img',{name:'Door pass for Asha'})).toBeVisible();
   await expect(approval).toHaveCount(0);

   await page.goto(base+'/saved/');
   await page.getByRole('button',{name:"I can't make it"}).tap();
   await page.getByRole('button',{name:'Yes, cancel',exact:true}).tap();
   await expect(page.getByRole('heading',{name:'Are you sure about this?'})).toBeVisible();
   expect(state.bookings[0].status).toBe('approved');
   await page.waitForTimeout(500);
   await page.getByRole('button',{name:'Confirm cancellation',exact:true}).tap();
   await expect.poll(()=>state.bookings[0].status).toBe('cancelled');
   const cancelledCard = page.getByRole('dialog',{name:/Maybe next time/});
   await expect(cancelledCard).toContainText('Booking cancelled');
   const next = cancelledCard.getByRole('link',{name:'See next plan'});
   await expect(next).toHaveAttribute('href','/event/?id=memory-810');
   if(shots) await page.screenshot({path:path.join(shots,`04-cancel-${width}.png`), animations:'disabled'});
   await pauseForDemo();
   await next.tap();
   await expect(page.getByRole('heading',{name:'Coffee Rave',exact:true})).toBeVisible();

   await page.goto(base+'/past/');
   await page.locator('a[href="/past/?diary=memory-801"]').tap();
   await expect(page.getByRole('heading',{name:'Boards & Chai',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:/^Open photo \d+ of 2(?:: .+)?$/})).toHaveCount(2);
   await expect(page.getByRole('button',{name:'Open photo 1 of 2: First hello',exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Open photo 2 of 2: Games together',exact:true})).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   if(shots) await page.screenshot({path:path.join(shots,`05-diary-${width}.png`), animations:'disabled'});
   await pauseForDemo();
   await close(f);
 });
 for (const width of [320,390,960,1366]) await check(`Paid plan prompt timing and UI at ${width}`, async () => {
   const f = await fixture({width,touch:width<=980,logged:width>=390});
   const {page,state} = f;
   state.plans[3].price = 249;
   state.plans[3].price_type = 'reservation';
   await page.reload({waitUntil:'domcontentloaded'});
   const prompt = page.getByRole('complementary',{name:/You might just find your crowd/});
   await expect(prompt).toHaveCount(0);
   await expect(prompt).toBeVisible({timeout:7000});
   const elapsed = await page.evaluate(()=>performance.now()-performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd);
   expect(elapsed).toBeGreaterThanOrEqual(2800);
   await expect(prompt).toContainText('₹249');
   await expect(prompt).toContainText('Requesting a seat is free. Pay only after approval.');
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   const bounds = await prompt.boundingBox();
   expect(bounds.x).toBeGreaterThanOrEqual(0);
   expect(bounds.x+bounds.width).toBeLessThanOrEqual(width);
   const sticky = await page.locator('.mobile-book').boundingBox();
   if (sticky) expect(bounds.y+bounds.height).toBeLessThanOrEqual(sticky.y);
   expect(state.orders).toBe(0);
   if(process.env.WEEKEND_SHOTS) await page.screenshot({path:path.join(process.env.WEEKEND_SHOTS,`06-paid-${width}.png`),animations:'disabled'});
   if(process.env.WEEKEND_VIDEO) await page.waitForTimeout(1800);
   if (width === 390) {
     await prompt.getByRole('link',{name:'See price & request'}).tap();
     await expect(page).toHaveURL(/#book$/);
     await expect(page.locator('#book')).toBeFocused();
     await expect(page.getByRole('button',{name:/Request a seat/})).toBeVisible();
   } else {
     await prompt.getByRole('button',{name:'Not now'}).click();
   }
   await expect(prompt).toHaveCount(0);
   expect(state.orders).toBe(0);
   await page.reload();
   await expect(page.locator('#book')).toBeVisible();
   await page.waitForTimeout(3200);
   await expect(prompt).toHaveCount(0);
   await close(f);
 });
 await check('Paid plan prompt stays quiet for free, full, closed, booked or in-progress visits', async () => {
   for (const reason of ['free','full','closed','booked','in-progress']) {
     const f = await fixture({width:390,touch:true});
     const {page,state} = f;
     if (reason !== 'free') Object.assign(state.plans[3],{price:249,price_type:'reservation'});
     if (reason === 'full') state.count = 12;
     if (reason === 'closed') state.plans[3].starts_at = new Date(Date.now()+30*60000).toISOString();
     if (reason === 'booked') state.bookings = [{...booking(),status:'approved',paid_at:new Date().toISOString()}];
     await page.reload();
     await expect(page.locator('#book')).toBeVisible();
     if (reason === 'in-progress') {
       await expect(page.getByText(/Booking as Asha/)).toHaveCount(0);
       await page.locator('#ice').tap();
       await page.locator('#ice').fill('Already looking at booking.');
     }
     await page.waitForTimeout(3200);
     await expect(page.getByRole('complementary',{name:/You might just find your crowd/}), 'Suppress the paid prompt for '+reason).toHaveCount(0);
     expect(state.orders).toBe(0);
     await close(f);
   }
 });
 for (const width of [320,390,430]) await check(`phone home keeps photos, spacing, carousel and charm tidy at ${width}px`,async()=>{
   const f=await fixture({width,touch:true}),{page:p,state:s}=f;
   await p.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
   await p.clock.setFixedTime(new Date('2026-12-09T12:00:00Z'));
   const dates={starts_on:'2026-12-12',starts_at:'2026-12-12T13:00:00Z',ends_at:'2026-12-12T15:00:00Z'};
   Object.assign(s.plans[3],dates,{category:'games'});
   const secondDate=width===390?{starts_on:'2026-12-10',starts_at:'2026-12-10T13:00:00Z',ends_at:'2026-12-10T15:00:00Z'}:{};
   s.plans.push({...s.plans[3],...secondDate,id:902,plan_ref:'memory-902',title:'Garden Walk',category:width===430?'trips':'outing'});
   await p.route('**/rpc/featured_reviews',r=>r.fulfill({json:[
     {first_name:'Asha',comment:'I felt welcome even though I came solo.',rating:5,plan_ref:'memory-804',event_title:'Boards & Chai',created_at:'2026-12-08T12:00:00Z'}
   ]}));
   await p.goto(base+'/');
   if(process.env.EXPLORE_WEBKIT) await p.waitForLoadState('networkidle');
   const hero=p.locator('.swap-art');
   await expect(hero.locator('figure')).toHaveCount(4);
   await expect.poll(()=>hero.locator('img').evaluateAll(imgs=>imgs.every(img=>img.naturalWidth>0))).toBe(true);
   const cards=await hero.locator('figure').all();
   for(const card of cards){
     await expect(card).toHaveCSS('animation-name','hero-pin-swing');
     await expect(card.locator('figcaption')).toBeVisible();
     const cord=(await card.getAttribute('class')).includes('pol-3')?8:16;
     expect(await card.evaluate(el=>({
       cord:getComputedStyle(el,'::before').height,
       pin:getComputedStyle(el,'::after').width,
       pivot:parseFloat(getComputedStyle(el).transformOrigin.split(' ')[1]),
     }))).toEqual({cord:`${cord}px`,pin:'6px',pivot:-cord});
   }
   await p.emulateMedia({reducedMotion:'reduce'});
   for(const card of cards) await expect(card).toHaveCSS('animation-name','none');
   expect(await hero.evaluate(el=>{
     const art=el.getBoundingClientRect();
     const figures=[...el.querySelectorAll('figure')];
     const [top,left,right,bottom]=figures.map(x=>x.getBoundingClientRect());
     const overlap=1-Math.abs(figures[0].offsetLeft-figures[1].offsetLeft)/figures[0].offsetWidth;
     return overlap>=0.06 && overlap<=0.10 && top.top<Math.min(left.top,right.top)
       && Math.max(left.top,right.top)<bottom.top && left.right<right.left
       && figures.every(card=>{
         const rect=card.getBoundingClientRect(),label=card.querySelector('figcaption');
         return rect.left>=0 && rect.right<=innerWidth && rect.bottom<=art.bottom+1
           && getComputedStyle(card).rotate!=='none' && label.scrollWidth<=label.clientWidth;
       });
   })).toBe(true);
   await p.emulateMedia({reducedMotion:'no-preference'});
   await expect(hero.locator('.pol-quip').first()).toBeHidden();
   await expect(p.getByRole('navigation',{name:'Find a plan by mood'})).toHaveCount(0);
   await expect(p.locator('.deck-navigation .flow-dots button')).toHaveCount(2);
   const deck=p.locator('#deck');
   await expect(deck.getByRole('region',{name:'Upcoming plans'})).toHaveAttribute('data-ready','');
   const deckGaps=await deck.evaluate(el=>{
     const box=selector=>el.querySelector(selector).getBoundingClientRect();
     const card=box('[data-cc-index="0"] .circular-carousel__tile');
     return [
       card.top-box('.deck-tabs').bottom,
       box('.deck-info').top-card.bottom,
       box('.deck-info').top-box('.deck-navigation').bottom,
     ];
   });
   expect(deckGaps[0]).toBeLessThanOrEqual(36);
   expect(deckGaps[1]).toBeLessThanOrEqual(78);
   expect(deckGaps[2]).toBeLessThanOrEqual(8);
   await expect(p.getByRole('button',{name:/(Play|Pause) plan carousel/})).toHaveCount(0);
   const active=p.locator('.deck-info h3');
   const first=await active.innerText();
   await p.getByRole('button',{name:'Next plan',exact:true}).tap();
   await expect(active).not.toHaveText(first);
   await p.getByRole('button',{name:'Previous plan',exact:true}).tap();
   await expect(active).toHaveText(first);
   if(width===390){
     await deck.getByRole('tab',{name:'Tomorrow',exact:true}).tap();
     await expect(deck.locator('.deck-card')).toHaveCount(1);
     await expect.poll(()=>deck.evaluate(el=>{
       const tabs=el.querySelector('.deck-tabs').getBoundingClientRect();
       return el.querySelector('.deck-card.front').getBoundingClientRect().top-tabs.bottom;
     })).toBeLessThanOrEqual(36);
     await deck.getByRole('tab',{name:'All',exact:true}).tap();
     await expect(deck.locator('.circular-carousel__card')).toHaveCount(2);
   }
   await p.locator('#how').scrollIntoViewIfNeeded();
   await expect(p.locator('.overheard .oh-card')).toBeVisible();
   const aboveReviews=width===430?'.trip-banner':'.price-rows .pr-col:last-child';
   for(const selector of [aboveReviews,'.overheard .oh-card']){
     await p.locator(selector).scrollIntoViewIfNeeded();
     await expect.poll(()=>p.locator(selector).evaluate(el=>getComputedStyle(el.closest('.reveal')??el).transform)).toBe('none');
   }
   const spacing=await p.evaluate(aboveReviews=>{
     const box=s=>document.querySelector(s).getBoundingClientRect();
     const steps=document.querySelector('#how');
     const stepsTop=steps.getBoundingClientRect().top+parseFloat(getComputedStyle(steps).paddingTop);
     return [box('.overheard .sec-head').top-box(aboveReviews).bottom,
       stepsTop-box('.overheard .oh-card').bottom];
   },aboveReviews);
   expect(spacing[0]).toBeGreaterThanOrEqual(16);
   expect(spacing[0]).toBeLessThanOrEqual(40);
   expect(spacing[1]).toBeGreaterThanOrEqual(16);
   expect(spacing[1]).toBeLessThanOrEqual(65);
   const charm=p.getByRole('button',{name:'Swing the lemon and chili charm'});
   await charm.scrollIntoViewIfNeeded();
   const charmSize=await charm.boundingBox();
   await charm.tap({position:{x:charmSize.width/2,y:charmSize.height*.84}});
   const nazar=p.getByRole('dialog').filter({has:p.getByText('Lucky charm',{exact:true})});
   await expect(nazar).toBeVisible();
   expect((await nazar.boundingBox()).width).toBeLessThanOrEqual(width);
   await nazar.getByRole('button',{name:'Got it'}).click();
   expect(await charm.evaluate(el=>{
     const rope=getComputedStyle(el.parentElement.firstElementChild,'::before');
     return parseFloat(rope.height);
   })).toBeLessThanOrEqual(16);
   if(process.env.COMPACT_CAPTURE){
     await hero.scrollIntoViewIfNeeded();
     await p.screenshot({path:`${process.env.COMPACT_CAPTURE}-hero-${width}.png`,animations:'disabled'});
     await message.scrollIntoViewIfNeeded();
     await p.screenshot({path:`${process.env.COMPACT_CAPTURE}-charm-${width}.png`,animations:'disabled'});
   }
   await close(f);
 });
 await check('Playful public paths at 390px: hero, empty Explore, optional booking note, footer and 404', async () => {
   const f = await fixture({width:390,touch:true});
   const {page,state} = f;
   state.plans[3].category = 'games';
   await page.goto(base+'/');
   await expect(page.getByRole('link',{name:'Find Boards & Chai'})).toHaveAttribute('href','/event/?id=memory-804');
   await expect(page.getByRole('navigation',{name:'Find a plan by mood'})).toHaveCount(0);
   await page.goto(base+'/events/?q=no-results-for-this-test');
   await expect(page.getByText('No meetups match these filters.')).toBeVisible();
   await expect(page.getByRole('link',{name:'See this weekend',exact:true})).toHaveAttribute('href','/events/?when=weekend');
   await page.goto(base+'/event/?id=memory-804');
   await expect(page.getByText('Apni entry choose karo',{exact:true})).toHaveCount(0);
   await expect(page.locator('#ice')).toBeVisible();
   await page.locator('#ice').fill('Main chai team se hoon');
   await expect(page.locator('#ice')).toHaveValue('Main chai team se hoon');
   const charm=page.getByRole('button',{name:'Swing the lemon and chili charm'});
   const charmBox=await charm.boundingBox();
   await charm.tap({position:{x:charmBox.width/2,y:charmBox.height*.84}});
   const nazar=page.getByRole('dialog',{name:'Bad luck’s gone. Time to make plans!'});
   await expect(nazar).toBeVisible();
   await nazar.getByRole('button',{name:'Got it'}).click();
   await page.goto(base+'/404.html');
   await expect(page.getByRole('heading',{name:/Looks like a wrong turn/})).toBeVisible();
   await page.getByRole('link',{name:'Back to Explore →'}).tap();
   await expect(page).toHaveURL(/events\/$/);
   await close(f);
 });
 for(const width of [320,390,768,1366]) await check(`Footer nimbu-mirchi stays to the right and swings at ${width}`,async()=>{
   const f = await fixture({width,touch:width<700,logged:false});
   const {page} = f;
   await page.emulateMedia({reducedMotion:'no-preference'});
   await page.addInitScript(()=>sessionStorage.setItem('mt-weekend-scroll-card','1'));
   await page.goto(base+'/');
   const footer=page.getByRole('contentinfo');
   await expect(footer).toHaveCSS('background-color','rgb(48, 68, 4)');
   if (width >= 1024) {
     await expect(footer.locator('.foot-wave')).toBeVisible();
     await expect(footer.locator('.foot-wave')).toHaveCSS('animation-name','footer-wave-float');
     await expect(footer.locator('.wordmark')).toBeVisible();
   }
   if(width>=601) {
     const columns=footer.locator('.foot-grid h5');
     await expect(columns).toHaveText(['Explore','Games','Help','minglos']);
     const startRows=await columns.evaluateAll(items=>items.map(item=>Math.round(item.getBoundingClientRect().top)));
     expect(new Set(startRows).size).toBe(1);
     const links=footer.locator('.foot-grid a');
     for(const link of await links.all()){
       await expect.poll(()=>link.evaluate(anchor=>{
         anchor.scrollIntoView({block:'center',behavior:'instant'});
         const text=anchor.firstChild;
         if(!text || text.nodeType!==Node.TEXT_NODE) return true;
         const range=document.createRange();
         range.setStart(text,0);
         range.setEnd(text,Math.min(2,text.length));
         const r=range.getBoundingClientRect();
         return anchor.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
       }),{message:await link.innerText()}).toBe(true);
     }
     await expect(footer.locator('.foot-grid').getByRole('link',{name:/WhatsApp community/})).toHaveAttribute('href','/safety/#contact');
   }
   const mobileLinks=footer.locator('.foot-mobile');
   if(width<601) await mobileLinks.getByText('Minglos',{exact:true}).click();
   const email=(width<601 ? mobileLinks : footer.locator('.foot-grid')).getByRole('link',{name:'support.minglos@gmail.com',exact:true});
   await expect(email).toHaveAttribute('href','mailto:support.minglos@gmail.com');
   await expect(email).toBeVisible();
   const emailLayout=await email.evaluate(link=>{
     const range=document.createRange();
     range.selectNodeContents(link);
     const bounds=range.getBoundingClientRect();
     return {lines:range.getClientRects().length, fits:bounds.left>=0 && bounds.right<=innerWidth};
   });
   expect(emailLayout).toEqual({lines:1,fits:true});
   if(width<601) await mobileLinks.getByText('Minglos',{exact:true}).click();
   const charm=footer.getByRole('button',{name:'Swing the lemon and chili charm'});
   await charm.evaluate(button=>button.scrollIntoView({block:'center',behavior:'instant'}));
   const {w, x, width: size, bottom, legalTop, animation} = await charm.evaluate(button=>{
      const rect=button.getBoundingClientRect(), legal=document.querySelector('.foot-bottom').getBoundingClientRect();
      return {w:innerWidth,x:rect.x,width:rect.width,bottom:rect.bottom,legalTop:legal.top,animation:getComputedStyle(button.previousElementSibling).animationName};
   });
   expect(size).toBeGreaterThanOrEqual(95);
   expect(x).toBeGreaterThan(w*.53);
   expect(bottom).toBeLessThan(legalTop);
   expect(animation).toContain('drift');
   const hitTarget=async()=>charm.evaluate(button=>{
     const r=button.getBoundingClientRect(),x=r.x+r.width/2;
     return {
       ropeHitsButton:document.elementFromPoint(x,r.y+r.height*.08)===button,
       lemonHitsButton:document.elementFromPoint(x,r.y+r.height*.84)===button,
     };
   });
   await expect.poll(async()=>{
     await charm.evaluate(button=>button.scrollIntoView({block:'center',behavior:'instant'}));
     return hitTarget();
   }).toEqual({ropeHitsButton:false,lemonHitsButton:true});
   const clickLemon=async()=>{
     const box=await charm.boundingBox();
     await charm.click({position:{x:box.width/2,y:box.height*.84}});
   };
   await clickLemon();
   await expect(charm).toHaveCSS('outline-style','none');
   const nazar=page.getByRole('dialog',{name:'Bad luck’s gone. Time to make plans!'});
   await expect(nazar).toBeVisible();
   await expect(nazar).toContainText('the lemon will judge you');
   await expect(nazar.getByRole('link',{name:'Find a plan'})).toHaveAttribute('href','/events/');
   expect(await nazar.evaluate(dialog=>getComputedStyle(dialog.querySelector('h2').parentElement).getPropertyValue('--popup-base').trim())).toBe('#304404');
   expect(await charm.evaluate(button=>button.previousElementSibling.getAnimations().some(a=>a.effect.getTiming().duration===1400))).toBe(true);
   if(process.env.WEEKEND_SHOTS) await page.screenshot({path:path.join(process.env.WEEKEND_SHOTS,`footer-nazar-${width}.png`),animations:'disabled'});
   await page.keyboard.press('Escape');
   await expect(nazar).toHaveCount(0);
   await expect(charm).toBeFocused();
   await page.emulateMedia({reducedMotion:'reduce'});
   await clickLemon();
   await expect(nazar).toBeVisible();
   expect(await charm.evaluate(button=>getComputedStyle(button.previousElementSibling).animationName)).toBe('none');
   await nazar.getByRole('button',{name:'Got it'}).click();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   await close(f);
 });
 await check('Shared status toast uses a green card', async()=>{
   const f=await fixture({width:390,touch:true,logged:false});
   const {page}=f;
   await page.getByRole('button',{name:'Save',exact:true}).first().tap();
   const saved=page.locator('.toast[data-tone=green]');
   await expect(saved).toBeVisible();
   await expect(saved).toContainText('Saved to your plans');
   await expect(saved).toHaveCSS('background-color','rgb(48, 68, 4)');
   await close(f);
 });
 await check('Online game invite and rematch reactions stay in their room states', async () => {
   const f = await fixture({width:390,touch:true});
   const {page} = f;
   const player = id => ({id,name:id,seat:1,alive:true,score:0,here:true});
   const room = {code:'TEST21',game:'trivia',mode:'trivia',min:2,host:'Asha',me:'Asha',phase:'lobby',round:1,revision:1,players:[player('Asha')],lines:[]};
   await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value => {window.testInvite=value;}}}));
   await page.route('**/rpc/game_room_view',route=>route.fulfill({json:room}));
   await page.goto(base+'/play/?room=TEST21');
   await page.getByRole('button',{name:'Copy invite link'}).tap();
   await expect(page.getByText(/This game takes two/)).toBeVisible();
   expect(await page.evaluate(()=>window.testInvite)).toContain('/play/?invite=TEST21');
   room.phase='finished';room.players.push(player('Riya'));room.result='Asha wins';
   await page.reload();
   await expect(page.getByText(/Score settle hua/)).toBeVisible();
   await expect(page.getByRole('button',{name:'Reopen lobby'})).toBeEnabled();
   await close(f);
 });
 for (const [label,profileCity,days,blocked,existing] of [
  ['nearby same city','jaipur',3,false,false],
  ['nearby other city','bhilwara',3,true,false],
  ['future other city','bhilwara',8,false,false],
  ['existing other-city request','bhilwara',3,false,true],
 ]) await check('Cross-city rule: '+label,async()=>{
   const f=await fixture({width:390,touch:true,skipInitial:true}),{page:p,state:s}=f;
   try {
    s.users[0].city_slug=profileCity;
    const start=Date.now()+days*86400000;
    Object.assign(s.plans[3],{starts_on:new Date(start).toISOString().slice(0,10),starts_at:new Date(start).toISOString(),ends_at:new Date(start+7200000).toISOString(),booking_closes_at:new Date(start-3600000).toISOString()});
    if(existing)s.bookings=[{id:91,plan_ref:'memory-804',status:'pending',party_size:1,paid_at:null,created_at:new Date().toISOString()}];
    await p.addInitScript(userId=>{localStorage.setItem('mt-browsing-city',JSON.stringify('jaipur'));localStorage.setItem('minglos-notify-dismissed:'+userId,'1');},uid[0]);
    await p.goto(base+'/event/?id=memory-804');
    const book=p.locator('#book'), v=expect.configure({timeout:20000});
    if(blocked){await v(book.getByText('Other-city registration closed')).toBeVisible();await v(book.locator('button[type=submit]')).toHaveCount(0);}
    else if(existing){await v(book.getByRole('button',{name:'Cancel my request'})).toBeVisible();await v(book.getByText('Other-city registration closed')).toHaveCount(0);}
    else {await v(book.locator('button[type=submit]')).toBeVisible();await v(book.getByText('Other-city registration closed')).toHaveCount(0);}
    expect(s.writes).toHaveLength(0);
   }finally{await close(f);}
 });
 for (const width of [390,1366]) await check(`Creator complimentary solo invite ${width}`,async()=>{
   const f=await fixture({width,touch:width<600,skipInitial:true}),{page:p,state:s}=f;
   try {
    const v=expect.configure({timeout:20000});
    const token='10000000-0000-4000-8000-000000000099';s.invitationToken=token;s.bolly=true;s.tierOffer={version:'bollytech-tier-v1',listed_at:'2026-12-23T09:20:40.197974Z',starts_at:'2026-12-26T13:30:00Z'};s.users[0].city_slug='bhilwara';
    Object.assign(s.plans[3],{plan_ref:bollyRef,title:'BollyTech Pre-New Year Party',city_slug:'bhilwara',area:'Spectrum Restro & Bar',price:999,price_type:'reservation',host_id:17,seats:1});
    await p.addInitScript(userId=>{localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));localStorage.setItem('minglos-notify-dismissed:'+userId,'1');},uid[0]);
    await p.goto(base+'/event/?id='+bollyRef+'&invite='+token);
    const book=p.locator('#book');await v(book.getByText('Complimentary solo pass')).toBeVisible();
    await v(book.getByText('₹0',{exact:true})).toBeVisible();await v(book.locator('input[type=radio]')).toHaveCount(0);await v(book.getByText('Cancellation & refund policy',{exact:true})).toHaveCount(0);
    await book.getByRole('button',{name:'Open your invitation'}).click();await book.getByRole('button',{name:'Request free pass · ₹0'}).click();
    await v.poll(()=>s.claims?.length).toBe(1);expect(s.claims[0].p_token).toBe(token);
    await v(book.getByText(/creator request is awaiting approval/)).toBeVisible();await v(book.getByRole('link',{name:/My door pass/})).toHaveCount(0);await v(book.getByRole('button',{name:'Pay Here'})).toHaveCount(0);
    await p.goto(base+'/saved/');await v(p.getByText(/creator request is awaiting host or Minglos approval/)).toBeVisible();
    await p.goto(base+'/ticket/?id='+bollyRef);await v(p.getByRole('heading',{name:'No pass here yet.'})).toBeVisible();
    // Simulate a team approval returned by the backend; the isolated DB test verifies permissions.
    s.bookings[0].status='approved';await p.reload();
    await v(p.getByRole('img',{name:/Door pass for/})).toBeVisible();
    expect(s.manualActions??[]).toHaveLength(0);expect(s.orders).toBe(0);expect(s.verifies).toBe(0);
    await p.goto(base+'/saved/');await v(p.getByText(/Complimentary creator pass/)).toBeVisible();
   }finally{await close(f);}
 });
 for (const [size,name,price,width] of [[1,'Solo pass','999',320],[2,'Table for 2','4,999',390],[4,'Table for 4','9,999',1366]]) {
  await check(`BollyTech ${size} guest pass: join, upload, report and entry QR`,async()=>{
   const f=await fixture({width,touch:width<600,skipInitial:true}),{page:p,state:s}=f;
   try {
    const verify=expect.configure({timeout:20000});
    const sharp=require('sharp');
    // Non-routable synthetic payee; never use the real merchant QR in tests.
    const qrSvg=await require('qrcode').toString('upi://pay?pa=mock-receipt%40example.invalid&pn=Mock%20Merchant',{type:'svg',errorCorrectionLevel:'H'});
    const renderReceipt=async(lines)=>sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><rect width="1000" height="600" fill="#fff"/>'+lines.map((line,i)=>'<text x="55" y="'+(90+i*100)+'" font-family="DejaVu Sans" font-size="44" fill="#000">'+line+'</text>').join('')+'</svg>')).png().toBuffer();
    const sample=await renderReceipt(['Payment successful','Amount INR '+(bollyPrices[size]/100)+'.00','Paid to Mock Merchant','UPI transaction ID 123456789012']);
    const badSample=await renderReceipt(['Payment failed','Amount INR '+(bollyPrices[size]/100)+'.00','Paid to Mock Merchant','UPI transaction ID 123456789012']);
    s.bolly=true;s.policyMissing=true;s.bollyQr=(await sharp(Buffer.from(qrSvg)).resize(230,230).jpeg().toBuffer()).toString('base64');
    const start=new Date(s.plans[3].starts_at);
    start.setUTCHours(13,30,0,0);
    Object.assign(s.plans[3],{plan_ref:bollyRef,title:'BollyTech Pre-New Year Party',city_slug:'bhilwara',area:'Spectrum Restro & Bar',price:999,price_type:'reservation',payment_mode:'whatsapp',host_id:17,host_name:'Shivang',
      starts_at:start.toISOString(),ends_at:new Date(+start+4*3600000).toISOString(),time_label:'7 PM',end_label:'11 PM',
      image_url:'/images/events/bollytech-bhilwara-20261226/cover.webp'});
    s.users[0].city_slug='bhilwara';
    await p.addInitScript(userId=>{
      localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));
      localStorage.setItem('minglos-notify-dismissed:'+userId,'1');
    },uid[0]);
    await p.goto(base+'/event/?id='+bollyRef);
    await verify(p.getByRole('heading',{name:'BollyTech Pre-New Year Party'})).toBeVisible();
    const mood=p.locator('#preview-photos');
    await verify(mood.getByRole('button',{name:'Show bring your people'})).toBeVisible();
    await mood.getByRole('button',{name:'Show bring your people'}).click();
    await verify(mood.getByRole('img',{name:'Bring your people'})).toBeVisible();
    await mood.getByRole('button',{name:'Previous',exact:true}).click();
    await verify(mood.getByRole('img',{name:'On the dance floor'})).toBeVisible();
    await verify.poll(()=>p.locator('.ev-hero').first().evaluate(el=>{
      const r=el.getBoundingClientRect(), img=el.querySelector('img');
      if(!img?.naturalWidth) return false;
      if(innerWidth<700) return Math.abs(r.x)<2 && Math.abs(r.right-document.documentElement.clientWidth)<2 && Math.abs(r.width/r.height-img.naturalWidth/img.naturalHeight)<.015;
      const book=document.getElementById('book')?.getBoundingClientRect(), head=document.querySelector('.ev-head')?.getBoundingClientRect();
      return !!book && !!head && r.x<head.x && Math.abs(r.y-head.y)<3 && Math.abs(r.bottom-book.bottom)<3 && getComputedStyle(img).objectFit==='contain';
    })).toBe(true);
    await verify.poll(()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);

    await verify(p.getByRole('link',{name:'Open venue pin in Google Maps'})).toHaveAttribute('href',/25[.]367055%2C74[.]626289/);
    await verify(p.locator('#book textarea')).toHaveCount(0);
    await p.getByRole('radio',{name:new RegExp(name)}).check();
    if(size===4){
     if(process.env.EXPLORE_WEBKIT)await p.waitForLoadState('networkidle');
     await p.reload();
    }
    await verify(p.getByRole('radio',{name:new RegExp(name)})).toBeChecked();
    if(process.env.BOLLY_SHOTS&&size===2)await p.locator('#book').screenshot({path:path.join(process.env.BOLLY_SHOTS,'bollytech-pass-options.png')});
    await p.locator('#book').getByRole('button',{name:'Join the event',exact:true}).click();
    await verify.poll(()=>s.writes[0]?.bollytech_pass_size).toBe(size);
    expect(s.writes[0].party_size).toBe(size);expect(s.writes[0]).not.toHaveProperty('bollytech_refund_policy_version');
    const book=p.locator('#book'),paidButton=book.getByRole('button',{name:'I Have Paid'});
    await verify(book.getByText('₹'+price,{exact:true})).toBeVisible();
    await verify(paidButton).toBeDisabled();
    await verify(book.getByRole('link',{name:/My door pass/})).toHaveCount(0);
    await book.getByRole('button',{name:'Pay Here'}).click();
    await verify(book.getByRole('img',{name:'BollyTech host UPI payment QR'})).toBeVisible();
    await verify(paidButton).toBeDisabled();
    await book.locator('input[type=file]').setInputFiles({name:'test-invalid-proof.png',mimeType:'image/png',buffer:badSample});
    const scanVerify=expect.configure({timeout:75000});
    await scanVerify(book.getByText(/Please upload a successful UPI payment receipt/)).toBeVisible();
    await verify(paidButton).toBeDisabled();
    expect(s.proofs??[]).toHaveLength(0);
    await book.locator('input[type=file]').setInputFiles({name:'test-proof.png',mimeType:'image/png',buffer:sample});
    await scanVerify(book.getByText(/Receipt looks valid/)).toBeVisible();
    await verify(paidButton).toBeEnabled();
    expect(s.proofs??[]).toHaveLength(0);
    await paidButton.click();
    await verify.poll(()=>s.proofs?.length??0,{message:"A JPEG screenshot reached the upload RPC"}).toBe(1);
    await verify(book.getByText(/Screenshot received\. We aim to verify it within 1 hour\./)).toBeVisible();
    expect(s.proofs).toHaveLength(1);
    expect(s.proofs[0].p_image).toMatch(/^\/9j\//);
    await verify(book.getByRole('link',{name:/My door pass/})).toHaveCount(0);
    if(process.env.BOLLY_SHOTS&&size===2)await book.screenshot({path:path.join(process.env.BOLLY_SHOTS,'bollytech-payment-in-review.png')});
    // Simulate the isolated reviewer's rejection; the real admin RPC is also tested against PGlite.
    s.proofRejected=true;
    if(process.env.EXPLORE_WEBKIT)await p.waitForLoadState('networkidle');
    await p.reload();
    await verify(book.getByText('Corrected screenshot needed',{exact:true})).toBeVisible();
    await verify(book.getByText(/Do not pay again. Upload a clearer receipt/)).toBeVisible();
    await verify(book.getByRole('button',{name:'Pay Here'})).toHaveCount(0);
    await book.getByRole('button',{name:'Upload corrected screenshot'}).click();
    await verify(book.getByRole('img',{name:'BollyTech host UPI payment QR'})).toHaveCount(0);
    await verify(book.getByRole('button',{name:'Submit corrected screenshot'})).toBeDisabled();
    await book.locator('input[type=file]').setInputFiles({name:'failed-replacement.png',mimeType:'image/png',buffer:badSample});
    await scanVerify(book.getByText(/Please upload a successful UPI payment receipt/)).toBeVisible();
    await verify(book.getByRole('button',{name:'Submit corrected screenshot'})).toBeDisabled();
    const corrected=await renderReceipt(['Payment successful','Amount INR '+(bollyPrices[size]/100)+'.00','Paid to Mock Merchant','UPI transaction ID 123456789013']);
    await book.locator('input[type=file]').setInputFiles({name:'corrected-receipt.png',mimeType:'image/png',buffer:corrected});
    await scanVerify(book.getByText(/Receipt looks valid/)).toBeVisible();
    await verify(book.getByRole('button',{name:'Submit corrected screenshot'})).toBeEnabled();
    expect(s.proofs).toHaveLength(1);
    await book.getByRole('button',{name:'Submit corrected screenshot'}).click();
    await verify.poll(()=>s.proofs?.length??0).toBe(2);
    await verify(book.getByText(/Screenshot received\. We aim to verify it within 1 hour\./)).toBeVisible();
    await verify(book.getByRole('link',{name:/My door pass/})).toHaveCount(0);
    if(process.env.BOLLY_SHOTS&&size===2)await book.screenshot({path:path.join(process.env.BOLLY_SHOTS,'bollytech-corrected-receipt-review.png')});
    if(process.env.EXPLORE_WEBKIT)await p.waitForLoadState('networkidle');
    await p.goto(base+'/ticket/?id='+bollyRef);
    await verify(p.getByText(/Your entry QR appears after verification/)).toBeVisible();
    s.bookings[0].paid_at=new Date().toISOString();
    s.bookings[0].paid_amount=bollyPrices[size];
    if(process.env.EXPLORE_WEBKIT)await p.waitForLoadState('networkidle');
    await p.reload();
    await verify(p.getByText('Pass holder')).toBeVisible();
    await verify(p.getByRole('img',{name:/Door pass for/})).toBeVisible();
    if(size>1)await verify(p.locator('.pass-name')).toContainText('+'+(size-1));
    expect(s.orders).toBe(0);
    expect(s.verifies).toBe(0);
    expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    if(process.env.BOLLY_SHOTS&&size===4)await p.locator('.mg-ticket').screenshot({path:path.join(process.env.BOLLY_SHOTS,'bollytech-entry-pass-holder.png')});
   } finally {await close(f);}
  });
 }

 const policyVersion='bollytech-tier-v1';
 for(const [size,width,entry,stateName] of [[1,320,'event','credit_verified'],[2,390,'saved','review_required'],[4,1366,'event','no_credit_expected']]){
  await check(`BollyTech tier ${size}: prospective assent and server cancellation quote`,async()=>{
   const f=await fixture({width,touch:width<600,skipInitial:true}),{page:p,state:s}=f;
   try{
    const v=expect.configure({timeout:20000});s.bolly=true;s.users[0].city_slug='bhilwara';
    Object.assign(s.plans[3],{plan_ref:bollyRef,title:'BollyTech Pre-New Year Party',city_slug:'bhilwara',price:999,price_type:'reservation',host_id:17,seats:150});
    s.tierOffer={version:policyVersion,listed_at:'2026-12-23T09:20:40.197974Z',starts_at:'2026-12-26T13:30:00Z'};
    await p.addInitScript(userId=>{localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));localStorage.setItem('minglos-notify-dismissed:'+userId,'1');},uid[0]);
    await p.goto(base+'/event/?id='+bollyRef);
    const book=p.locator('#book'),accept=book.getByRole('checkbox',{name:/I accept these cancellation/}),join=book.getByRole('button',{name:'Join the event',exact:true});
    await v(book.getByText('Cancellation & refund policy')).toBeVisible();
    await v(book.getByText(/within 60 minutes of verified bank credit/)).toBeVisible();
    await v(join).toBeDisabled();expect(s.writes).toHaveLength(0);
    await accept.check();await v(join).toBeEnabled();
    await book.getByRole('radio',{name:/Table for 4/}).check();
    await v(accept).not.toBeChecked();await v(join).toBeDisabled();
    await book.getByRole('radio',{name:size===1?/Solo pass/:size===2?/Table for 2/:/Table for 4/}).check();
    await accept.check();await join.click();
    await v.poll(()=>s.writes[0]?.bollytech_refund_policy_version).toBe(policyVersion);
    expect(s.writes[0].party_size).toBe(size);
    await v(book.getByRole('button',{name:"I can't make it"})).toBeVisible();
    const paise=bollyPrices[size],q={version:policyVersion,request_id:91,token:'quote-initial-'+size,state:stateName,verified_paise:stateName==='credit_verified'?paise:stateName==='no_credit_expected'?0:null,deduction_percent:stateName==='credit_verified'?50:stateName==='no_credit_expected'?0:null,deduction_paise:stateName==='credit_verified'?Math.round(paise/2):stateName==='no_credit_expected'?0:null,refund_paise:stateName==='credit_verified'?paise-Math.round(paise/2):stateName==='no_credit_expected'?0:null};
    s.tierQuote=q;
    if(stateName==='credit_verified'){
     s.bookings[0].paid_at=new Date().toISOString();s.bookings[0].paid_amount=paise;
     s.changedQuote={...q,token:'quote-fresh-1',deduction_percent:75,deduction_paise:Math.round(paise*.75),refund_paise:paise-Math.round(paise*.75)};
    }
    if(entry==='saved')await p.goto(base+'/saved/');else await p.reload();
    await v(p.getByRole('button',{name:"I can't make it"})).toBeVisible();
    await p.getByRole('button',{name:"I can't make it",exact:true}).click();
    const consequence=p.locator('#cancel-consequence');
    if(stateName==='credit_verified')await v(consequence).toContainText('Eligible refund: ₹499.50');
    else if(stateName==='review_required')await v(consequence).toContainText('Your payment has not been reconciled yet');
    else await v(consequence).toContainText('No payment is recorded and no charge or refund is expected');
    await p.getByLabel('Reason (optional)').selectOption('schedule');
    await p.getByRole('button',{name:'Yes, cancel',exact:true}).click();
    await v(p.getByRole('heading',{name:'Are you sure about this?'})).toBeVisible();
    expect(s.tierCancels??[]).toHaveLength(0);
    if(stateName==='credit_verified')await v(consequence).toContainText('Eligible refund: ₹499.50');
    await p.waitForTimeout(500);await p.getByRole('button',{name:'Confirm cancellation',exact:true}).click();
    if(stateName==='credit_verified'){
     await v(p.getByRole('heading',{name:'Refund estimate changed'})).toBeVisible();
     await v(consequence).toContainText('Eligible refund: ₹249.75');
     expect(s.bookings[0].status).toBe('approved');expect(s.tierCancels).toHaveLength(1);
     await p.getByRole('button',{name:'Yes, cancel',exact:true}).click();
     await v(consequence).toContainText('Eligible refund: ₹249.75');
     expect(s.tierCancels).toHaveLength(1);
     await p.waitForTimeout(500);await p.getByRole('button',{name:'Confirm cancellation',exact:true}).click();
    }
    await v.poll(()=>s.bookings[0].status).toBe('cancelled');
    expect(s.writes).toHaveLength(1);
    expect(s.tierCancels.at(-1).p_token).toBe(s.tierQuote.token);
    if(size===4){
     const samePageAgain=p.locator('#book').getByRole('button',{name:'Join again',exact:true});
     await v(samePageAgain).toBeDisabled();
     await v(p.locator('#book').getByRole('checkbox',{name:/I accept these cancellation/})).not.toBeChecked();
    }
    await p.goto(base+'/saved/');await v(p.getByRole('region',{name:'Closed bookings'})).toBeVisible();
    const history=p.getByRole('region',{name:'Closed bookings'});
    await v(history.getByText('This booking is closed. No entry pass will be issued. Do not pay again for this booking.')).toBeVisible();
    await v(history.getByRole('button',{name:'Pay Here'})).toHaveCount(0);
    if(stateName==='credit_verified')await v(history.getByText(/Eligible refund: ₹249.75/)).toBeVisible();
    if(stateName==='review_required')await v(history.getByText(/actual bank credit and eligible refund still need verification/)).toBeVisible();
    await p.goto(base+'/ticket/?id='+bollyRef);await v(p.getByRole('heading',{name:'No pass here yet.'})).toBeVisible();
    if(size===4){
     await p.goto(base+'/event/?id='+bollyRef);
     const again=p.locator('#book').getByRole('button',{name:'Join again',exact:true});
     await v(again).toBeDisabled();await p.locator('#book').getByRole('checkbox',{name:/I accept these cancellation/}).check();
     await again.click();await v.poll(()=>s.bookings.length).toBe(2);
     expect(s.bookings[0].id).not.toBe(91);expect(s.bookings[1].status).toBe('cancelled');
    }
    expect(s.orders).toBe(0);expect(s.verifies).toBe(0);
   }finally{await close(f);}
  });
 }


 await check('BollyTech tier offer failure and activation require fresh guest consent',async()=>{
  const f=await fixture({width:390,touch:true,skipInitial:true}),{page:p,state:s}=f;
  try{
   const v=expect.configure({timeout:20000});s.bolly=true;s.users[0].city_slug='bhilwara';s.policyOffline=true;
   Object.assign(s.plans[3],{plan_ref:bollyRef,title:'BollyTech Pre-New Year Party',city_slug:'bhilwara',price:999,price_type:'reservation',host_id:17,seats:150});
   await p.addInitScript(userId=>{localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));localStorage.setItem('minglos-notify-dismissed:'+userId,'1');},uid[0]);
   await p.goto(base+'/event/?id='+bollyRef);
   const book=p.locator('#book'),join=book.getByRole('button',{name:'Join the event',exact:true});
   await v(book.getByText('Refund terms could not be checked.')).toBeVisible();
   await v(join).toBeDisabled();expect(s.writes).toHaveLength(0);
   s.policyOffline=false;await book.getByRole('button',{name:'Retry',exact:true}).click();await v(join).toBeEnabled();
   s.tierOffer={version:policyVersion,listed_at:'2026-12-23T09:20:40.197974Z',starts_at:'2026-12-26T13:30:00Z'};
   await join.click();
   await v(book.getByText('Please review and accept the refund policy before joining.')).toBeVisible();
   await v(join).toBeDisabled();expect(s.writes).toHaveLength(0);
  }finally{await close(f);}
 });
 await check('BollyTech organizer cancellation remains in history without catalog or pass',async()=>{
  const f=await fixture({width:390,touch:true,skipInitial:true}),{page:p,state:s}=f;
  try{
   const v=expect.configure({timeout:20000});s.bolly=true;s.users[0].city_slug='bhilwara';
   s.bookings=[{id:91,plan_ref:bollyRef,status:'approved',bollytech_refund_policy_version:policyVersion,bollytech_tier_closed:true,party_size:1,paid_at:'2026-12-26T00:00:00Z',paid_amount:99900,created_at:'2026-12-26T00:00:00Z',refund_status:'pending'}];
   s.tierQuote={state:'credit_verified',verified_paise:99900,deduction_percent:0,deduction_paise:0,refund_paise:99900};
   await p.addInitScript(userId=>{localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));localStorage.setItem('minglos-notify-dismissed:'+userId,'1');},uid[0]);
   await p.goto(base+'/saved/');
   const history=p.getByRole('region',{name:'Closed bookings'});
   await v(history.getByText('Event cancelled',{exact:true})).toBeVisible();
   await v(history.getByText(/Eligible refund: ₹999.00/)).toBeVisible();
   await v(history.getByRole('button',{name:'Pay Here'})).toHaveCount(0);
   await p.goto(base+'/ticket/?id='+bollyRef);await v(p.getByRole('heading',{name:'No pass here yet.'})).toBeVisible();
   await v(p.getByText(/Your old pass is no longer valid/)).toBeVisible();
   expect(s.writes).toHaveLength(0);
  }finally{await close(f);}
 });
 await check('BollyTech closure outage hides only affected booking and retry restores history',async()=>{
  const f=await fixture({width:390,touch:true,skipInitial:true}),{page:p,state:s}=f;
  try{
   const v=expect.configure({timeout:20000});s.bolly=true;s.users[0].city_slug='bhilwara';s.closedOffline=true;
   Object.assign(s.plans[3],{plan_ref:bollyRef,title:'BollyTech Pre-New Year Party',city_slug:'bhilwara',price:999,price_type:'reservation',host_id:17,seats:150});
   s.plans.push({...s.plans[3],id:806,plan_ref:'memory-806',title:'Unrelated open meetup',price:0,price_type:'free'});
   const stamp=new Date().toISOString();
   s.bookings=[{id:91,plan_ref:bollyRef,status:'approved',party_size:1,bollytech_refund_policy_version:policyVersion,bollytech_tier_closed:true,paid_at:stamp,paid_amount:99900,refund_status:'pending',created_at:stamp},
    {id:92,plan_ref:'memory-806',status:'approved',party_size:1,paid_at:null,created_at:stamp}];
   s.tierQuote={state:'credit_verified',verified_paise:99900,deduction_percent:0,deduction_paise:0,refund_paise:99900};
   await p.addInitScript(userId=>{localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));localStorage.setItem('minglos-notify-dismissed:'+userId,'1');},uid[0]);
   await p.goto(base+'/saved/');
   await v(p.getByText('Could not check your BollyTech bookings.')).toBeVisible();
   await v(p.getByText('Unrelated open meetup',{exact:true})).toBeVisible();
   await v(p.locator('.plan-list').getByText('BollyTech Pre-New Year Party',{exact:true})).toHaveCount(0);
   await p.goto(base+'/ticket/?id='+bollyRef);
   await v(p.getByText('Couldn’t load your pass.')).toBeVisible();
   await v(p.getByRole('img',{name:/Door pass for/})).toHaveCount(0);
   await p.goto(base+'/saved/');
   await v(p.getByRole('button',{name:'Retry BollyTech status'})).toBeVisible();
   s.closedOffline=false;await p.getByRole('button',{name:'Retry BollyTech status'}).click();
   await v(p.getByText('Could not check your BollyTech bookings.')).toHaveCount(0);
   await v(p.getByText('Unrelated open meetup',{exact:true})).toBeVisible();
   await p.getByRole('navigation',{name:'Your plans sections'}).getByRole('button',{name:/History/}).click();
   const history=p.getByRole('region',{name:'Closed bookings'});
   await v(history.getByText('Event cancelled',{exact:true})).toBeVisible();
   await v(history.getByRole('button',{name:'Pay Here'})).toHaveCount(0);
   expect(s.writes).toHaveLength(0);
  }finally{await close(f);}
 });
 await check('BollyTech pre-migration missing policy column preserves legacy cancellation',async()=>{
  const f=await fixture({width:390,touch:true,skipInitial:true}),{page:p,state:s}=f;
  try{
   const v=expect.configure({timeout:20000});s.bolly=true;s.users[0].city_slug='bhilwara';s.policyMissing=true;
   Object.assign(s.plans[3],{plan_ref:bollyRef,title:'BollyTech Pre-New Year Party',city_slug:'bhilwara',price:999,price_type:'reservation',host_id:17,seats:150});
   s.bookings=[{id:91,plan_ref:bollyRef,status:'approved',party_size:1,paid_at:null,created_at:new Date().toISOString()}];
   await p.addInitScript(userId=>{localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));localStorage.setItem('minglos-notify-dismissed:'+userId,'1');},uid[0]);
   await p.goto(base+'/event/?id='+bollyRef);
   await v(p.getByRole('button',{name:"I can't make it",exact:true})).toBeVisible();
   await p.getByRole('button',{name:"I can't make it",exact:true}).click();
   const consequence=p.locator('#cancel-consequence');
   await v(consequence).toContainText('full eligible amount');
   await p.getByRole('button',{name:'Yes, cancel',exact:true}).click();
   await v(consequence).toContainText('full eligible amount');
   expect(s.writes).toHaveLength(0);
   await p.waitForTimeout(500);await p.getByRole('button',{name:'Confirm cancellation',exact:true}).click();
   await v.poll(()=>s.bookings[0].status).toBe('cancelled');
   expect(s.writes).toHaveLength(1);expect(s.tierCancels??[]).toHaveLength(0);
   expect(s.writes[0]).not.toHaveProperty('bollytech_refund_policy_version');
  }finally{await close(f);}
 });
 for(const [size,width,scenario] of [[1,390,'active proof'],[2,1366,'closed late credit'],[4,390,'zero return']]){
  await check(`BollyTech staff ${size}: ${scenario} via admin booking details`,async()=>{
   const f=await fixture({width,touch:width<600,skipInitial:true}),{page:p,state:s}=f;
   try{
    const v=expect.configure({timeout:20000});s.staff=true;s.staffActions=[];s.users[0].city_slug='bhilwara';
    Object.assign(s.plans[3],{plan_ref:bollyRef,title:'BollyTech Pre-New Year Party',city_slug:'bhilwara',price:999,price_type:'reservation',host_id:17,seats:150});
    if(scenario!=='active proof')s.plans[3].status='cancelled';
    const total=bollyPrices[size],closed=scenario!=='active proof',zero=scenario==='zero return';
    s.adminBooking={request_id:91,plan_ref:bollyRef,plan_date:new Date(s.plans[3].starts_at).toISOString().slice(0,10),city_slug:'bhilwara',display_name:'Fixture Guest',full_name:'Fixture Guest',status:closed?'declined':'approved',party_size:size,profile_score:80,requested_at:new Date().toISOString(),paid_at:zero?'2026-12-26T00:00:00Z':null,paid_amount:zero?total:null,refund_status:zero?'pending':null,phone:null,bollytech_tier_closed:closed,bollytech_refund_review:closed,needs_manual_payment:!closed};
    s.staffSnapshot={onsite:true,tier:policyVersion,state:zero?'no_refund_due':closed?'refund_review':'reported',paise:total,available:!closed,prepared:true,qr_ready:true,reported_at:closed?null:'2026-12-26T00:00:00Z',proof_token:zero?null:'fixture-staff-proof-1',...(closed?{cancelled_at:'2026-12-26T00:10:00Z',no_credit_reviewed:false}:{}),...(zero?{verified_paise:total,deduction_percent:100,deduction_paise:total,refund_paise:0,refund_basis:'tier'}:{})};
    s.staffProof=(await require('sharp')({create:{width:100,height:100,channels:3,background:'#fff'}}).jpeg().toBuffer()).toString('base64');
    await p.addInitScript(userId=>{localStorage.setItem('mt-browsing-city',JSON.stringify('bhilwara'));localStorage.setItem('minglos-notify-dismissed:'+userId,'1');},uid[0]);
    await p.goto(base+'/admin/?tab=requests');
    await p.getByRole('group',{name:'Request status'}).getByRole('button',{name:closed?/Refund review/:/Awaiting payment/}).click();
    await v(p.getByRole('button',{name:/View request for Fixture Guest/})).toBeVisible();
    await p.getByRole('button',{name:/View request for Fixture Guest/}).click();
    const panel=p.getByRole('region',{name:'Manual UPI payment'});
    await v(panel).toBeVisible();
    if(zero){
     await v(panel.getByText(/Eligible refund: ₹0.00/)).toBeVisible();
     await v(panel.getByRole('button',{name:'Record no refund due'})).toBeDisabled();
     await panel.getByRole('checkbox',{name:/I verified the cancellation decision/}).check();
     await panel.getByRole('button',{name:'Record no refund due'}).click();
     await v.poll(()=>s.staffActions.at(-1)?.p_action).toBe('close_no_refund');
     expect(s.staffActions.at(-1).p_reference).toBeNull();expect(s.staffActions.at(-1).p_paise).toBeNull();
    }else{
     const view=panel.getByRole('button',{name:closed?'View current payment screenshot':'View payment screenshot'});
     await view.click();await v(panel.getByRole('img',{name:'Private payment screenshot'})).toBeVisible();
     if(!closed){
      await panel.getByRole('button',{name:'Request corrected screenshot'}).click();
      await v.poll(()=>s.staffActions.length).toBe(1);expect(s.staffActions[0].p_token).toBe('fixture-staff-proof-1');
      // A corrected upload arrived through the separate guest flow; reload the actual reviewer component.
      s.staffSnapshot={...s.staffSnapshot,state:'reported',proof_token:'fixture-staff-proof-2',reported_at:'2026-12-26T00:01:00Z'};
      await panel.getByRole('button',{name:'Refresh payment status'}).click();
      await view.click();await v(panel.getByRole('img',{name:'Private payment screenshot'})).toBeVisible();
     }else{
      await panel.getByRole('checkbox',{name:/I checked the receiving bank account and found no matching credit/}).check();
      await panel.getByRole('button',{name:'Close review: no payment found'}).click();
      await v.poll(()=>s.staffActions.at(-1)?.p_action).toBe('close_no_credit');
      await v(p.getByRole('dialog',{name:'Request details'})).toHaveCount(0);
      await p.getByRole('group',{name:'Request status'}).getByRole('button',{name:/^All/}).click();
      await p.getByRole('button',{name:/View request for Fixture Guest/}).click();
      await v(panel.getByText(/If bank credit appears later/)).toBeVisible();
      await view.click();await v(panel.getByRole('img',{name:'Private payment screenshot'})).toBeVisible();
     }
     const confirm=panel.getByRole('button',{name:closed?'Verify closed booking credit':'Verify payment & release entry QR'});
     await v(confirm).toBeDisabled();
     await panel.getByLabel('Actual incoming bank reference').fill('FIXTUREBANK123');
     const actual=closed?total+100:total;
     await panel.getByLabel('Actual credited amount (₹)').fill(String(actual/100));
     await panel.getByLabel('Actual credit date and time (IST)').fill('2026-12-26T05:30:00');
     await panel.getByRole('checkbox',{name:/I checked the receiving bank statement/}).check();
     await v(confirm).toBeEnabled();await confirm.click();
     await v.poll(()=>s.staffActions.at(-1)?.p_action).toBe(closed?'confirm_closed':'confirm_active');
     expect(s.staffActions.at(-1).p_actual_credit_at).toBe('2026-12-26T00:00:00.000Z');
     expect(s.staffActions.at(-1).p_paise).toBe(actual);
     expect(s.staffActions.at(-1).p_proof_token).toBe(closed?'fixture-staff-proof-1':'fixture-staff-proof-2');
     if(closed){
      await v(panel.getByText(/Late or different credit was verified/)).toBeVisible();
      await panel.getByLabel('Actual refund transaction reference').fill('FIXTURERETURN42');
      await panel.getByLabel('Actual amount returned (₹)').fill(String(actual/100));
      await panel.getByRole('checkbox',{name:/I verified an actual completed return/}).check();
      await panel.getByRole('button',{name:'Record completed refund'}).click();
      await v.poll(()=>s.staffActions.at(-1)?.p_action).toBe('record_refund');
      expect(s.staffActions.at(-1).p_paise).toBe(actual);
     }
    }
   }finally{await close(f);}
  });
 }
 if(errors.length){failures.push('Uncaught page errors');console.error(errors);}
 console.log(`${passed} booking browser scenarios passed; ${failures.length} failed; all requests/payments isolated`);
 await browser.close();server.close();
 if(failures.length)throw Error('Failed checks: '+failures.join('; '));
})().catch(e=>{console.error(e);process.exit(1)});



