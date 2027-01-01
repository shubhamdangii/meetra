// Dedicated live staging audit. All mutations are scoped to synthetic accounts
// and per-run practice events. Never use a production URL or key.
import { chromium, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { attachLoginDiagnostics } from './staging-login-diagnostics.mjs';
const ref='xzpujadspyhrtassekkd', url='https://'+ref+'.supabase.co', base='https://shubhamdangii.github.io/meetra-staging/';
const key=process.env.STAGING_SUPABASE_ANON_KEY, pw=process.env.STAGING_QA_PASSWORD;
if(process.env.STAGING_SUPABASE_URL!==url||!key?.startsWith('sb_publishable_')||!pw||!process.env.STAGING_DB_PASSWORD)throw Error('Staging configuration required');
const loginOnly=process.argv.includes('--login-only');
const baselineTypography=process.argv.includes('--typography-baseline');
const typographyOnly=baselineTypography||process.argv.includes('--typography-only');
const readOnly=loginOnly||typographyOnly;
const photoTeamSnapshot=process.argv.includes('--photo-team-snapshot');
if(photoTeamSnapshot&&(!typographyOnly||baselineTypography||loginOnly))throw Error('Photo snapshot requires --typography-only');
const teamSnapshots=new Map(), photoResponses=new Map();
const engine=process.env.STAGING_AUDIT_BROWSER==='webkit'?'webkit':'chromium';
const readRpc=new Set(['me','my_team_access','my_host','host_my_events','event_catalog_verification','site_cache_version','my_push_sub_registered','my_event_photo_albums','my_saved_event_watches','my_invites','my_discover_swipes','my_familiar_faces','my_familiar_faces_enabled','my_tribes','my_community_blocks','community_rooms','community_room','public_hosts','public_host_count','public_host','host_ratings','host_tag_counts','host_support_list','admin_host_applications','admin_host_support_list','admin_city_usage','admin_security_status','admin_security_history','admin_security_sessions','event_extras','event_signup_settings','event_signup_mode','event_preview_photos','my_host_whatsapp_preference','my_saved_alert_preference','my_shared_host_events','my_waitlist_position','my_waitlist_offer','my_booking_hold_deadline','my_booking_whatsapp','my_event_staff','my_event_location','my_partner_enquiries']);
// Staff data views use these explicitly selected read RPCs. Restrict further
// to read-only (STABLE/IMMUTABLE) signatures confirmed in the isolated DB.
for(const name of ['admin_dashboard','admin_dashboard_range','admin_events','admin_approvals_page','admin_payments','admin_payments_summary','admin_refunds','admin_hosts','admin_host_detail','admin_interest_summary','admin_all_requests','admin_seat_requests_page','admin_partner_leads','admin_plan_ideas','admin_plan_queue','admin_team','admin_activity','admin_user_directory','admin_homepage_trending','admin_mobile_inbox','admin_event_history','admin_booking_growth_summary','city_admin_operations','host_guest_list','host_seat_requests'])readRpc.add(name);
const widths=[320,360,390,430,768,1024,1366];
const mainTabs={dashboard:'Dashboard',approvals:'Approvals',payments:'Payments',events:'Events',hosts:'Hosts',interest:'Interest',requests:'Seat requests',door:'Door check-in',brands:'Brand enquiries',team:'Team',activity:'Activity',cities:'Cities',chat:'Chat reports','host-support':'Host support',users:'User management','trending-games':'Trending games',themes:'Themes'};
const cityTabs={dashboard:'Overview',requests:'Seat requests',door:'Door check-in',interest:'Interest',hosts:'Host applications'};
const run='Staging audit '+Date.now(), results=[], sessions={}, events={}, contexts=[];
const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true}});
const q=async(s,p=[])=>(await db.query(s,p)).rows;
const clean=s=>String(s).replaceAll(pw,'[redacted]').replace(/eyJ[A-Za-z0-9_.-]+/g,'[token]').replace(/\s+/g,' ').slice(0,String(s).startsWith('LOGIN_DIAGNOSTIC ')?1600:240);
const check=async(name,fn)=>{try{const note=await fn();results.push({status:'PASS',name,note:note||''});console.log('PASS | '+name+(note?' | '+note:''));}catch(e){const note=clean(e.message||e);results.push({status:'FAIL',name,note});console.log('FAIL | '+name+' | '+note);}};
const skip=(name,note)=>{results.push({status:'BLOCKED',name,note});console.log('BLOCKED | '+name+' | '+note);};
const unwrap=({data,error})=>{if(error)throw Error((error.code||'')+' '+error.message);return data;};
const rpc=async(a,n,p={})=>{
 if(photoTeamSnapshot&&n==='my_team_access'){
   const snapshot=teamSnapshots.get(a.role);assert.ok(snapshot,'No verified QA role snapshot');return [snapshot.team];
 }
 if(typographyOnly&&!readRpc.has(n))throw Error('Read-only audit blocked RPC '+n);
 return unwrap(await a.client.rpc(n,p));
};
const deny=async(p)=>{const r=await p;assert.ok(r.error||r.data==null||(Array.isArray(r.data)&&r.data.length===0),'Unauthorized data/action was allowed');};
const one=x=>Array.isArray(x)?x[0]:x;
const roles={admin:'qa-a',subadmin:'qa-s',host:'qa-h',user:'qa-u'};
let browser;
async function login(role,slug){
 const email=slug+'@example.invalid';
 const ctx=await browser.newContext({viewport:{width:typographyOnly?320:1366,height:850},serviceWorkers:'block',reducedMotion:typographyOnly?'reduce':'no-preference'});contexts.push(ctx);
 if(typographyOnly)await ctx.routeWebSocket('**/*',socket=>socket.close());
 await ctx.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url());
   if((readOnly && u.origin!==url && u.origin!==new URL(base).origin)||(u.hostname.endsWith('.supabase.co')&&u.origin!==url)||u.hostname==='minglos.in'||u.hostname.endsWith('.razorpay.com'))return r.abort();
   if(photoTeamSnapshot&&u.origin===url&&u.pathname==='/rest/v1/rpc/my_team_access'){
     // Never send this request to staging. Only serve the verified account's own membership metadata.
     const snapshot=teamSnapshots.get(role);
     if(!snapshot)return r.abort();
     const cors={'access-control-allow-origin':new URL(base).origin,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization, apikey, content-type, x-client-info, accept-profile, content-profile, prefer'};
     if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
     if(req.method()!=='POST')return r.abort();
     try{
       const headers=await req.allHeaders();
       const token=headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
       const claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));
       if(claims.sub!==snapshot.authId)return r.abort();
     }catch{return r.abort();}
     photoResponses.set(role,(photoResponses.get(role)||0)+1);
     return r.fulfill({status:200,contentType:'application/json',headers:cors,body:JSON.stringify([snapshot.team])});
   }
   if(typographyOnly && !['GET','HEAD','OPTIONS'].includes(req.method())){
     const auth=u.origin===url&&u.pathname==='/auth/v1/token'&&req.method()==='POST';
     const rpcName=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
     if(!auth&&!(u.origin===url&&req.method()==='POST'&&rpcName&&readRpc.has(rpcName)))return r.abort();
   }
   return r.continue();
 });
 const page=await ctx.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(clean(e.message)));
 const storageKey='sb-'+ref+'-auth-token';
 const report=attachLoginDiagnostics(page,url,storageKey);
 let phase='navigate';
 try{
   await page.goto(base+'login/',{waitUntil:'domcontentloaded'});
   phase='select_email';const emailOption=page.getByRole('button',{name:'Log in with email instead',exact:true});if(await emailOption.isVisible())await emailOption.click();
   phase='fill';await page.locator('#em').fill(email);await page.locator('#pw').fill(pw);
   phase='submit';await page.getByRole('button',{name:/^Log in/}).last().click();
   phase='session_wait';await page.waitForFunction(k=>{try{return !!JSON.parse(localStorage.getItem(k)||'null')?.access_token}catch{return false}},storageKey,{timeout:25000});
   phase='session_identity';const session=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storageKey);
   assert.equal(session.user.email,email);
   if(photoTeamSnapshot)assert.equal(session.user.id,teamSnapshots.get(role)?.authId,'QA login does not match snapshot identity');
   phase='profile_rpc';const client=createClient(url,key,{global:{headers:{Authorization:'Bearer '+session.access_token}},auth:{persistSession:false,autoRefreshToken:false}});
   const me=one(await rpc({client},'me'));
   assert.ok(me?.id,'Profile RPC did not return member');
   if(photoTeamSnapshot){
     assert.equal(me.id,teamSnapshots.get(role)?.userId,'QA profile does not match snapshot');
     await page.waitForFunction(()=>document.readyState!=='loading');
     await page.waitForTimeout(500);
     assert.ok(photoResponses.get(role)>0,'Browser did not receive verified snapshot');
   }
   sessions[role]={client,page,ctx,me,errors,role};
   if(readOnly)return report('authenticated');
 }catch{
   // Fixed labels/booleans and status/code allowlists only; never emit raw auth errors.
   throw Error('LOGIN_DIAGNOSTIC '+await report(phase));
 }
}

const bookingSQL="begin;\ndo $qa$\ndeclare ev text; ev2 text; req bigint; req2 bigint; host_id bigint; guest_id uuid; guest_auth uuid; host_auth uuid; admin_auth uuid; sub_auth uuid; status_result jsonb; result jsonb; denied boolean;\nbegin\nif to_regclass('staging_provisioning.applied') is null or (select count(*) from auth.users)<>4 then raise exception 'Not expected staging';end if;\nselect u.id,a.id into guest_id,guest_auth from public.users u join auth.users a on a.id=u.auth_id where a.email='qa-u@example.invalid';\nselect h.id,a.id into host_id,host_auth from public.host_profiles h join public.users u on h.user_id=u.id join auth.users a on a.id=u.auth_id where a.email='qa-h@example.invalid';\nselect id into admin_auth from auth.users where email='qa-a@example.invalid';select id into sub_auth from auth.users where email='qa-s@example.invalid';\ninsert into public.custom_plans(title,city_slug,category,starts_on,time_label,area,price,price_type,seats,emoji,blurb,steps,tags,status,host_id,starts_at,ends_at,event_type,image_url)\nvalues('STAGING FOUR ROLE TEST A','ahmedabad','games',(now()+interval '70 days')::date,'6 pm','QA only',0,'free',2,'QA','Synthetic staging audit only. No actual event.',array['Test'],array['Staging'],'approved',host_id,now()+interval '70 days',now()+interval '70 days 2 hours',coalesce((select event_type from public.custom_plans where category='games' and event_type is not null limit 1),'board-games'),'https://shubhamdangii.github.io/meetra-staging/images/brand/host-cover.webp') returning plan_ref into ev;\ninsert into public.custom_plans(title,city_slug,category,starts_on,time_label,area,price,price_type,seats,emoji,blurb,steps,tags,status,host_id,starts_at,ends_at,event_type,image_url)\nvalues('STAGING FOUR ROLE TEST B','ahmedabad','games',(now()+interval '72 days')::date,'6 pm','QA only',0,'free',2,'QA','Synthetic staging audit only. No actual event.',array['Test'],array['Staging'],'approved',host_id,now()+interval '72 days',now()+interval '72 days 2 hours',coalesce((select event_type from public.custom_plans where category='games' and event_type is not null limit 1),'board-games'),'https://shubhamdangii.github.io/meetra-staging/images/brand/host-cover.webp') returning plan_ref into ev2;\ninsert into public.event_locations(plan_id,address,landmark,meeting_point) select id,'Synthetic staging address only','Practice landmark','Practice check-in area' from public.custom_plans where plan_ref in(ev,ev2);\nupdate public.user_private set phone='+916000000000',email='qa-u@example.invalid',email_verified_at=now(),whatsapp_ok=false where user_id=guest_id;\nperform set_config('request.jwt.claim.sub',guest_auth::text,true);\ninsert into public.plan_requests(plan_ref,user_id,party_size,icebreaker,status) values(ev,guest_id,1,E'Q: Why join?\\nA: Synthetic QA booking','pending') returning id into req;\ninsert into public.plan_requests(plan_ref,user_id,party_size,icebreaker,status) values(ev2,guest_id,1,E'Q: Why join?\\nA: Synthetic QA booking','pending') returning id into req2;\nperform set_config('request.jwt.claim.sub',host_auth::text,true);\nif not public.my_event_staff(ev) then raise exception 'Host staff guard failure';end if;\nselect to_jsonb(r) into result from public.review_event_seat_request(req,ev,'pending',1,'approved',null) r;\nif result->>'outcome' is distinct from 'approved' then raise exception 'Host approval failed: %',result;end if;\nperform set_config('request.jwt.claim.sub',admin_auth::text,true);\nselect to_jsonb(r) into result from public.review_event_seat_request(req2,ev2,'pending',1,'approved',null) r;\nif result->>'outcome' is distinct from 'approved' then raise exception 'Admin approval failed: %',result;end if;\nselect to_jsonb(r) into result from public.review_event_seat_request(req,ev,'pending',1,'approved',null) r;\nif result->>'outcome' is distinct from 'stale' then raise exception 'Stale approval guard failed: %',result;end if;\nperform set_config('request.jwt.claim.sub',sub_auth::text,true);\nselect to_jsonb(r) into result from public.my_team_access() r;\nif not (result->'cities' ? 'ahmedabad') then raise exception 'Sub Admin city access failed: %',result;end if;\nperform set_config('request.jwt.claim.sub',guest_auth::text,true);\nupdate public.plan_requests set status='cancelled',cancellation_reason='changed_mind' where id=req;\nif not exists(select 1 from public.plan_requests where id=req and status='cancelled') then raise exception 'Cancellation failed';end if;\nif not exists(select 1 from public.admin_notifications where user_id=guest_id and kind in ('seat_approved','seat_updated','seat_next')) then raise exception 'Member notification absent';end if;\nend $qa$;\nselect 'PASS: new user booking x2, host approval, admin approval, stale approval prevention, Ahmedabad sub-admin access, cancellation and in-app notification' result;\nrollback;";
const gamesSQL="begin;\ndo $audit$\ndeclare gu uuid; hu uuid; su uuid; au uuid; code text; room jsonb; santa_code text; santa_game uuid; dev uuid:=gen_random_uuid(); ref text; st text; denied boolean;\nbegin\n if to_regclass('staging_provisioning.applied') is null or (select count(*) from auth.users)<>4 then raise exception 'Wrong environment';end if;\n select id into gu from auth.users where email='qa-u@example.invalid';select id into hu from auth.users where email='qa-h@example.invalid';select id into su from auth.users where email='qa-s@example.invalid';select id into au from auth.users where email='qa-a@example.invalid';\n select plan_ref into ref from public.custom_plans where city_slug='ahmedabad' and status='approved' and is_active and deleted_at is null and booking_closes_at>now() order by starts_at desc limit 1;\n perform set_config('request.jwt.claim.sub',gu::text,true);\n perform public.record_discover_swipe(dev,'idea-boards-and-chai-ahmedabad','right');\n if not exists(select 1 from public.my_discover_swipes(dev) where plan_ref='idea-boards-and-chai-ahmedabad' and direction='right') then raise exception 'Swipe not persisted';end if;\n perform public.record_discover_swipe(dev,'idea-boards-and-chai-ahmedabad',null);\n if not public.set_saved_event_watch(ref,true) then raise exception 'Save watch failed';end if;\n if not (ref=any(public.my_saved_event_watches())) then raise exception 'Saved watch missing';end if;\n perform public.set_saved_event_watch(ref,false);\n code:=public.game_room_enter(p_game=>'trivia',p_request=>gen_random_uuid());\n if code is null then raise exception 'Game room failed';end if;\n perform set_config('request.jwt.claim.sub',hu::text,true);\n perform public.game_room_enter(p_code=>code);\n perform set_config('request.jwt.claim.sub',gu::text,true);\n room:=public.game_room_view(code);\n if jsonb_array_length(room->'players')<>2 then raise exception 'Game room players mismatch';end if;\n perform public.game_room_act(code,'start',(room->>'revision')::integer,'');\n perform set_config('request.jwt.claim.sub',hu::text,true);\n if public.game_room_view(code)->>'phase'<>'play' then raise exception 'Game start sync failed';end if;\n perform set_config('request.jwt.claim.sub',gu::text,true);\n santa_code:=public.santa_create('Staging isolated Santa audit','500','QA',now()+interval '1 day',true,'QA User');\n perform set_config('request.jwt.claim.sub',hu::text,true);\n santa_game:=public.santa_join(santa_code,'QA Host');\n perform set_config('request.jwt.claim.sub',su::text,true);\n perform public.santa_join(santa_code,'QA Subadmin');\n perform set_config('request.jwt.claim.sub',gu::text,true);\n perform public.santa_draw(santa_game);\n select draw_status into st from public.santa_status(santa_game);\n if st is distinct from 'in_progress' then raise exception 'Santa draw status unexpected: %',st;end if;\nend $audit$;\nselect 'PASS: discover swipe, save/watch, trivia two-player room and start, Secret Santa three-player join and draw' result;\nrollback;";
async function pageCheck(a,route,width){
 const p=a.page;
 await p.setViewportSize({width,height:width<600?844:850});
 const before=a.errors.length;
 const res=await p.goto(base+route,{waitUntil:'domcontentloaded',timeout:25000});
 assert.ok(res?.ok(),'HTTP '+res?.status());
 await p.locator('body').getByText('STAGING · Test environment',{exact:false}).first().waitFor({timeout:10000});
 await p.waitForTimeout(500);
 assert.ok(p.url().startsWith(base),'Escaped staging');
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
 assert.equal(a.errors.length,before,'JS error '+a.errors.slice(before).join('; '));
}
// Mask private fields, account identifiers and staff record content in saved
// screenshots. The browser still measures actual rendered geometry.
async function typographyScreen(a,role,width,slug){
 const p=a.page;
 await p.evaluate(()=>document.fonts.ready);
 const info=await p.evaluate(()=>({family:getComputedStyle(document.body).fontFamily,loaded:[...document.fonts].some(f=>/Geist/i.test(f.family)&&!f.family.includes('Fallback')&&f.status==='loaded'),overflow:document.documentElement.scrollWidth>innerWidth+2}));
 if(process.env.STAGING_TYPOGRAPHY_SCREENSHOTS){
 await mkdir(process.env.STAGING_TYPOGRAPHY_SCREENSHOTS,{recursive:true});
 // Staff detail panes can contain attendees and member records beyond the QA
 // users. Hide their text and images while retaining the layout and navigation.
 const staffStyle='.admin-v2-content > :not(.admin-v2-pagehead):not(.admin-v6-start), .admin-v2-content > :not(.admin-v2-pagehead):not(.admin-v6-start) * {color:transparent!important;text-shadow:none!important}.admin-v2-content > :not(.admin-v2-pagehead):not(.admin-v6-start) :is(img,canvas,svg) {visibility:hidden!important}';
 const mask=p.locator('input,textarea,select,[data-private],a[href^="mailto:"],a[href^="tel:"],.pf-who,.pf-av,.hd-head .grow,.hd-av,canvas,.admin-v2-profile,.site-header .avatar-btn');
 const contact=p.getByText(/(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+91[ -]?)?\b[6-9]\d{9}\b)/i);
 await p.screenshot({path:join(process.env.STAGING_TYPOGRAPHY_SCREENSHOTS,role+'-'+engine+'-'+width+'-'+slug+'.png'),animations:'disabled',scale:'css',mask:[mask,contact,...(slug==='chat-'?[p.locator('#main')]:[])],style:staffStyle});
 }
 if(!baselineTypography){assert.match(info.family,/Geist/i);assert.ok(info.loaded,'Geist webfont not loaded');}
 assert.ok(!info.overflow,'Horizontal overflow');
 // Block/properly report screens where data is not readable, rather than
 // counting a skeleton, login wall or an error state as successful.
 const failed=p.locator('[role="alert"]').filter({hasText:/could.{0,5}t load|could not load|could not verify|failed to load|access denied/i});
 if(await failed.count())assert.equal(await failed.filter({visible:true}).count(),0,'Visible data or access error');
}
async function transactional(name,sql){
 await check(name,async()=>{
   try{await db.query(sql);}
   finally{await db.query('rollback').catch(()=>{});}
 });
}

async function waitDb(ref, wanted) {
  for(let i=0;i<40;i++){
    const rows=await q("select id,status from public.plan_requests where plan_ref=$1 order by id desc",[ref]);
    if(rows[0]?.status===wanted)return rows[0];
    await new Promise(r=>setTimeout(r,500));
  }
  throw Error('Booking did not reach '+wanted+' for '+ref);
}
async function bookingBrowser(){
 const user=sessions.user, host=sessions.host, admin=sessions.admin;
 assert.ok(user&&host&&admin,'Three role sessions required');
 const uid=user.me.id, title='STAGING UI QA '+Date.now();
 const old=(await q('select phone,email,email_verified_at,whatsapp_ok from public.user_private where user_id=$1',[uid]))[0];
 assert.ok(old,'Test member contact record missing');
 const refs=[];
 try{
  const hostId=(await q("select h.id from public.host_profiles h join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id where a.email='qa-h@example.invalid'"))[0].id;
  // Publication validation is deferred until transaction end; create each plan and its venue atomically.
  await db.query('begin');
  try{
   await q("update public.user_private set phone='+916000000000', email='qa-u@example.invalid',email_verified_at=now(),whatsapp_ok=false where user_id=$1",[uid]);
   for(const [suffix,days] of [['Host',70],['Admin',72]]){
    const [f]=await q("insert into public.custom_plans(title,city_slug,category,starts_on,time_label,area,price,price_type,seats,emoji,blurb,steps,tags,status,host_id,starts_at,ends_at,event_type,image_url) values($1,'ahmedabad','games',(now()+$2*interval '1 day')::date,'6 pm','QA only',0,'free',2,'QA','Synthetic browser audit only. No actual event.',array['Test'],array['Staging'],'approved',$3,now()+$2*interval '1 day',now()+$2*interval '1 day'+interval '2 hours',coalesce((select event_type from public.custom_plans where category='games' and event_type is not null limit 1),'board-games'),'https://shubhamdangii.github.io/meetra-staging/images/brand/host-cover.webp') returning id,plan_ref",[title+' '+suffix,days,hostId]);
    refs.push(f.plan_ref);
    await q("insert into public.event_locations(plan_id,address,landmark,meeting_point) values($1,'Synthetic staging address only','Practice landmark','Practice check-in area')",[f.id]);
   }
   await db.query('commit');
  }catch(error){
   await db.query('rollback');
   refs.length=0; // a rolled-back fixture never became publicly visible
   throw error;
  }
  const page=user.page;
  async function book(ref){
   await page.setViewportSize({width:390,height:844});
   await page.goto(base+'event/?id='+encodeURIComponent(ref),{waitUntil:'domcontentloaded'});
   await page.locator('#ice:visible').fill('Synthetic staging test; I would like to meet new people.',{timeout:25000});
   await page.locator('form:visible').filter({has:page.locator('#ice')}).getByRole('button',{name:/Request a free seat|Join the event|Request · ₹0 now/}).click({timeout:15000});
   try{return await waitDb(ref,'pending');}catch(e){throw Error(e.message+' | page '+(await page.locator('body').innerText()).slice(-1100));}
  }
  await check('Browser user: submit free booking for host approval',()=>book(refs[0]));
  await check('Browser host: find event, open guest management and approve',async()=>{
   await host.page.setViewportSize({width:1366,height:850});
   await host.page.goto(base+'host/',{waitUntil:'domcontentloaded'});
   await host.page.getByRole('button',{name:/^My events/}).first().click({timeout:25000});
   await host.page.getByRole('textbox',{name:'Search my events'}).fill(title+' Host');
   await host.page.getByRole('button',{name:'Manage guests',exact:true}).click({timeout:20000});
   await host.page.getByRole('button',{name:'Approve',exact:true}).click({timeout:20000});
   await waitDb(refs[0],'approved');
  });
  await check('Browser user: submit second free booking for admin approval',()=>book(refs[1]));
  await check('Browser admin: review and approve second booking',async()=>{
   await admin.page.setViewportSize({width:1366,height:850});
   await admin.page.goto(base+'admin/?tab=requests',{waitUntil:'domcontentloaded'});
   await admin.page.getByRole('textbox',{name:'Search seat requests'}).fill(title+' Admin',{timeout:25000});
   await admin.page.getByRole('button',{name:new RegExp('Review request for .*'+title+' Admin')}).click({timeout:20000});
   await admin.page.getByRole('button',{name:'Approve',exact:true}).click({timeout:20000});
   await waitDb(refs[1],'approved');
  });
  await check('Browser member: see confirmed booking in Your Plans',async()=>{
   await page.goto(base+'saved/',{waitUntil:'domcontentloaded'});
   await page.getByText(title+' Host',{exact:false}).first().waitFor({timeout:20000});
   await page.getByText(/✓ Confirmed/).first().waitFor({timeout:20000});
  });
  await check('Browser member: cancel the host-approved booking',async()=>{
   await page.goto(base+'event/?id='+encodeURIComponent(refs[0]),{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:"I can't make it",exact:true}).click({timeout:20000});
   const dialog=page.getByRole('dialog').filter({hasText:/Give up your seat/});
   const select=dialog.locator('select');
   if(await select.count())await select.selectOption('schedule').catch(async()=>{await select.selectOption({index:1});});
   const radio=dialog.getByRole('radio');if(await radio.count())await radio.first().check();
   await page.getByRole('button',{name:'Yes, cancel',exact:true}).click({timeout:15000});
   const confirmCancel=page.getByRole('button',{name:'Confirm cancellation',exact:true});
   if(await confirmCancel.isVisible())await confirmCancel.click({timeout:15000});
   await waitDb(refs[0],'cancelled');
  });
  await check('Browser member: rebook cancelled free event',()=>book(refs[0]));
  await check('In-app approval notifications from browser workflow',async()=>{
   const n=(await q("select count(*)::int n from public.admin_notifications where user_id=$1 and kind in ('seat_approved','seat_updated','seat_next') and (body like $2 or link like $3 or link like $4)",[uid,'%'+title+'%','%'+refs[0]+'%','%'+refs[1]+'%']))[0].n;
   assert.ok(n>0,'Synthetic event notification not found');
  });
 }finally{
  // Delete only exact synthetic fixture records, never existing bookings.
  if(refs.length){
   await q("delete from public.admin_notifications where body like $1 or title like $1 or link like any($2)",['%'+title+'%',refs.map(r=>'%'+r+'%')]);
   await q("delete from public.plan_requests where plan_ref=any($1) and user_id=$2",[refs,uid]);
   await q("delete from public.custom_plans where plan_ref=any($1) and title like $2",[refs,title+'%']);
  }
  await q("update public.user_private set phone=$2,email=$3,email_verified_at=$4,whatsapp_ok=$5 where user_id=$1",[uid,old.phone,old.email,old.email_verified_at,old.whatsapp_ok]);
  assert.equal((await q("select count(*)::int n from public.custom_plans where plan_ref=any($1)",[refs]))[0].n,0);
 }
}

async function landingSpacing(){
 const p=sessions.user.page;
 for(const width of [390,768,1366,1797]){
  await check('Homepage section spacing '+width+'px',async()=>{
   await p.setViewportSize({width,height:900});
   await p.goto(base,{waitUntil:'domcontentloaded'});
   await p.locator('#weekly-schedule:visible').scrollIntoViewIfNeeded({timeout:20000});
   await p.locator('#deck:visible').waitFor({timeout:20000});
   const m=await p.evaluate(()=>{
    const c=document.querySelector('#weekly-schedule'), d=document.querySelector('#deck');
    const r=c.getBoundingClientRect(), prev=d.getBoundingClientRect();
    const rows=[...c.querySelectorAll('.week-event-link')];
    const rowOverflow=rows.some(row=>row.scrollWidth>row.clientWidth+2);
    return {above:Math.round(r.top-prev.bottom),overflow:document.documentElement.scrollWidth>innerWidth+2,rowOverflow,legacy:!!document.querySelector('.home-more,.swap-hero')};
   });
   assert.ok(m.above>=16,'Carousel to schedule gap '+m.above+'px');
   assert.ok(!m.overflow&&!m.rowOverflow,'Horizontal overflow');
   assert.ok(!m.legacy,'Legacy homepage must not render');
   return JSON.stringify(m);
  });
 }
}

async function publicParity(){
 // No signed-in session or production writes; block non-GET/HEAD plus analytics.
 const ctx=await browser.newContext({serviceWorkers:'block'});
 contexts.push(ctx);
 await ctx.route('**/*',r=>['GET','HEAD'].includes(r.request().method())?r.continue():r.abort());
 const p=await ctx.newPage();
 for(const width of [390,1366]){
  await p.setViewportSize({width,height:850});
  for(const route of ['','login/','events/','games/','swipe/','saved/']){
   await check('Public live/staging layout '+width+'px /'+route,async()=>{
    async function sample(site){
     const response=await p.goto(site+route,{waitUntil:'domcontentloaded',timeout:25000});
     assert.ok(response?.ok(),'HTTP '+response?.status());
     await p.evaluate(()=>document.fonts.ready);
     return p.evaluate(()=>{
      const style=el=>{if(!el)return null;const s=getComputedStyle(el);return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight,s.letterSpacing,s.color,s.backgroundColor];};
      return {body:style(document.body),overflow:document.documentElement.scrollWidth>innerWidth+2};
     });
    }
    const live=await sample('https://minglos.in/'), stage=await sample(base);
    assert.deepEqual(stage.body,live.body,'Body typography/color difference');
    assert.ok(!stage.overflow&&!live.overflow,'Horizontal overflow live='+live.overflow+' staging='+stage.overflow);
   });
  }
 }
}

try{
 await db.connect();
 if(readOnly)await db.query('begin read only');
 const guard=(await q("select to_regclass('staging_provisioning.applied') is not null as staging, (select count(*) from auth.users) as total,(select count(*) from auth.users where email in ('qa-a@example.invalid','qa-s@example.invalid','qa-h@example.invalid','qa-u@example.invalid')) as expected, private.host_promotion_channel_on('email') as email_on, private.host_promotion_channel_on('whatsapp') as whatsapp_on,private.subadmin_email_on() as sub_email_on"))[0];
 const isolation=guard.staging&&Number(guard.expected)===4&&!guard.email_on&&!guard.whatsapp_on&&!guard.sub_email_on;
 console.log('STAGING GUARD '+JSON.stringify({marker:!!guard.staging,qaCount:Number(guard.expected),exactFour:Number(guard.total)===4,externalChannelsOff:!guard.email_on&&!guard.whatsapp_on&&!guard.sub_email_on,typographyOnly}));
 assert.ok(isolation&&(typographyOnly||Number(guard.total)===4),'Staging isolation or QA identity/channel check failed');
 if(typographyOnly){
   const stable=await q("select p.proname as name from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any($1::text[]) group by p.proname having bool_and(p.provolatile in ('s','i'))",[[...readRpc]]);
   const allowed=new Set(stable.map(x=>x.name));
   for(const name of [...readRpc])if(!allowed.has(name))readRpc.delete(name);
   if(photoTeamSnapshot){
     readRpc.delete('my_team_access');
     // Strictly read-only snapshot: same membership metadata as the current RPC,
     // without invoking its invite-claiming branch or changing actual authorization.
     const rows=await q(`with members as (
       select a.id auth_id,u.id user_id,lower(a.email) email,
         exists(select 1 from private.admin_identity_bindings b join public.main_admin_emails m on m.email=b.email where b.auth_id=a.id and b.email=lower(a.email)) is_super,
         exists(select 1 from public.sub_admin_invites i where i.email=lower(a.email)) pending_invite
       from auth.users a join public.users u on u.auth_id=a.id
       where lower(a.email)=any($1::text[]) and a.email_confirmed_at is not null and not u.is_banned
     ) select *, case when is_super then (select coalesce(array_agg(slug order by slug),'{}'::text[]) from public.cities)
       else (select coalesce(array_agg(city_slug order by city_slug),'{}'::text[]) from public.city_admins where user_id=members.user_id) end cities
       from members`,[Object.values(roles).map(slug=>slug+'@example.invalid')]);
     assert.equal(rows.length,4,'Expected four confirmed, eligible QA accounts');
     for(const [role,slug] of Object.entries(roles)){
       const row=rows.find(x=>x.email===slug+'@example.invalid');
       assert.ok(row&&!row.pending_invite,'Missing QA member or unclaimed invite; snapshot unavailable');
       assert.equal(row.is_super,role==='admin','Unexpected main admin membership');
       assert.ok(Array.isArray(row.cities),'Unexpected city scope');
       if(role==='subadmin')assert.ok(row.cities.includes('ahmedabad'),'Expected Ahmedabad city assignment');
       if(role==='host'||role==='user')assert.equal(row.cities.length,0,'Unexpected staff membership');
       teamSnapshots.set(role,{authId:row.auth_id,userId:row.user_id,team:{is_super:row.is_super,cities:row.cities}});
     }
     console.log('PHOTO QA: verified four read-only membership snapshots; live my_team_access blocked; actual login, server permissions and MFA unchanged.');
   }
   for(const name of photoTeamSnapshot?['me','my_host']:['me','my_team_access','my_host'])assert.ok(readRpc.has(name),'Required read-only RPC not confirmed: '+name);
 }
 if(readOnly)await db.query('rollback');
 if(!readOnly){
 const pre=(await q('select (select count(*) from public.plan_requests) as bookings,(select count(*) from public.custom_plans) as events'))[0];
 await transactional('Booking workflow, host/admin approval, sub-admin access, cancellation and in-app notification (rolled back)',bookingSQL);
 await transactional('Discover swipe, saved plan, trivia multiplayer and Secret Santa (rolled back)',gamesSQL);
 const post=(await q('select (select count(*) from public.plan_requests) as bookings,(select count(*) from public.custom_plans) as events'))[0];
 await check('Fixtures cleaned up',()=>assert.deepEqual(post,pre));
 }
 browser=await (engine==='webkit'?webkit:chromium).launch({headless:true});
 for(const [r,s] of Object.entries(roles))await check('Browser login '+r,()=>login(r,s));
 if(!loginOnly){
 for(const r of Object.keys(roles)){
   const a=sessions[r];
   if(!a){skip('Role UI '+r,'Login failed');continue;}
   await check((photoTeamSnapshot?'Role membership snapshot (not live authorization) ':'Role access ')+r,async()=>{
     const team=one(await rpc(a,'my_team_access')),host=await rpc(a,'my_host');
     assert.equal(!!team?.is_super,r==='admin');
     assert.equal(!!host,r==='host');
     if(r==='subadmin')assert.ok(team?.cities?.includes('ahmedabad'));
   });
   let adminBlocked=false;
   if(typographyOnly&&(r==='admin'||r==='subadmin')){
     try{
       await pageCheck(a,'admin/',320);
       await a.page.locator('.admin-v2-pagehead h1').waitFor({state:'visible',timeout:15000});
     }catch{
       skip('Role UI '+r,'Admin security or role access gate not passed; no MFA bypass or account change.');
       if(process.env.STAGING_TYPOGRAPHY_SCREENSHOTS){
         await mkdir(process.env.STAGING_TYPOGRAPHY_SCREENSHOTS,{recursive:true});
         await a.page.screenshot({path:join(process.env.STAGING_TYPOGRAPHY_SCREENSHOTS,r+'-'+engine+'-320-access-blocked.png'),animations:'disabled',scale:'css',mask:[a.page.locator('input,textarea,canvas,img,[data-private]'),a.page.getByText(/(?:[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+91[ -]?)?\b[6-9]\d{9}\b)/i)]});
       }
       adminBlocked=true;
     }
   }
   const paths={admin:['admin/','profile/'],subadmin:['admin/'],host:['host/','profile/'],user:['','events/','swipe/','games/','santa/','play/','saved/','profile/','chat/']}[r].filter(path=>!adminBlocked||path!=='admin/');
   // Seven widths for every existing primary route; additional tab and profile
   // sections at phone 390px and desktop 1366px. Never submit a form or act on records.
   for(const width of typographyOnly?widths:[390,1366]){
     for(const path of paths)await check('Role UI '+r+' '+width+'px /'+path,async()=>{
       await pageCheck(a,path,width);
       if(!typographyOnly)return;
       const p=a.page;
       assert.equal(new URL(p.url()).pathname,new URL(base+path).pathname,'Unexpected redirected role route');
       if(path==='admin/')await p.locator('.admin-v2-pagehead h1').waitFor({state:'visible',timeout:15000});
       if(path==='host/'&&r==='host')await p.getByText('Host Studio · Verified host',{exact:true}).waitFor({state:'visible',timeout:15000});
       if(path==='profile/')await p.getByRole('heading',{name:'Your Minglos ID'}).waitFor({state:'visible',timeout:15000});
       await typographyScreen(a,r,width,path.replace(/[^a-z0-9]/gi,'-')||'home');
       if(path==='profile/'&&[390,1366].includes(width)){
         for(const [section,name] of [['#my-minglos-journey','journey'],['#profile-details','details'],['#phone-card','contact'],['#profile-settings','settings']])await check('Role section '+r+' '+width+'px '+name,async()=>{
           const target=p.locator(section);await target.waitFor({state:'visible',timeout:10000});await target.scrollIntoViewIfNeeded();
           await typographyScreen(a,r,width,'profile-'+name);
         });
       }
     });
     if(!typographyOnly||![390,1366].includes(width))continue;
     if((r==='admin'||r==='subadmin')&&!adminBlocked){
       const tabs=r==='admin'?mainTabs:cityTabs;
       for(const [tab,title] of Object.entries(tabs))await check('Role section '+r+' '+width+'px '+tab,async()=>{
         await pageCheck(a,'admin/?tab='+tab,width);
         const h=a.page.locator('.admin-v2-pagehead h1');await h.waitFor({state:'visible',timeout:10000});
         assert.equal((await h.textContent()).trim(),title);
         await typographyScreen(a,r,width,'admin-'+tab);
       });
     }
     if(r==='host')await check('Host workspace '+width+'px',async()=>{
       await pageCheck(a,'host/',width);
       await a.page.getByText('Host Studio · Verified host',{exact:true}).waitFor({state:'visible',timeout:15000});
       for(const title of ['Overview','My events','Templates','Help'])await check('Role section host '+width+'px '+title,async()=>{
         const button=a.page.getByRole('navigation',{name:'Host workspace'}).getByRole('button',{name:new RegExp('^'+title)});
         await button.click();assert.equal(await button.getAttribute('aria-pressed'),'true');
         await typographyScreen(a,r,width,'host-'+title.toLowerCase().replaceAll(' ','-'));
       });
     });
   }
 }
 skip('Real payment, refund, SMTP, WhatsApp or push delivery','Staging external integrations intentionally disabled.');
 if(!typographyOnly){
 await check('Browser fixture setup and cleanup',bookingBrowser);
 await publicParity();
 await landingSpacing();
 }else skip('Mutating role lifecycle and production parity','Typography-only staging run: no database fixtures or production navigation.');
 skip('MFA enrolment','MFA not bypassed; intentionally outside this functional test.');
 }
}catch(e){console.log('BLOCKED | Audit setup/dependent scenarios | '+clean(e.message||e));results.push({status:'BLOCKED',name:'Audit setup/dependent scenarios'});}
finally{
 for(const ctx of contexts)await ctx.close().catch(()=>{});
 await browser?.close();
 await db.end().catch(()=>{});
 if(photoTeamSnapshot)console.log('PHOTO QA: simulated team-access responses only; no live role-access claim. Counts by role '+JSON.stringify(Object.fromEntries(photoResponses)));
 console.log('AUDIT SUMMARY '+JSON.stringify(results.reduce((acc,r)=>(acc[r.status]=(acc[r.status]||0)+1,acc),{})));
 if(results.some(r=>r.status==='FAIL'||r.name.startsWith('Audit setup')||r.name.startsWith('Role UI')&&r.status==='BLOCKED'))process.exitCode=1;
}
