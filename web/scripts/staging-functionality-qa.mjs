// Staging-only functionality QA. No production endpoints, real payments, or permanent
// changes to admin security. UI uses the existing QA accounts. Lifecycle writes
// execute in a single database transaction which is ALWAYS rolled back.
import { chromium } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const ref='xzpujadspyhrtassekkd';
const api='https://'+ref+'.supabase.co';
const base='https://shubhamdangii.github.io/meetra-staging/';
const origin=new URL(base).origin;
const key=process.env.STAGING_SUPABASE_ANON_KEY;
const pw=process.env.STAGING_QA_PASSWORD;
assert.equal(process.env.STAGING_SUPABASE_URL,api,'Wrong staging Supabase');
assert.ok(key?.startsWith('sb_publishable_')&&pw&&process.env.STAGING_DB_PASSWORD,'Missing isolated QA configuration');
const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true}});
const rows=async(sql,p=[])=> (await db.query(sql,p)).rows;
const first=async(sql,p=[])=> (await rows(sql,p))[0];
const roles={user:'qa-u@example.invalid',host:'qa-h@example.invalid',admin:'qa-a@example.invalid',subadmin:'qa-s@example.invalid'};
const result=[];
const status=(state,name,note='')=>{result.push({state,name,note});console.log(state+' | '+name+(note?' | '+note:''));};
const safe=e=>{
 const msg=String(e?.message??e??'Unknown failure');
 return msg.replaceAll(pw,'[REDACTED]').replaceAll(key,'[REDACTED]').replace(/eyJ[A-Za-z0-9_.-]+/g,'[TOKEN]').replace(/\S+@\S+\.\S+/g,'[EMAIL]').replace(/[a-f0-9]{8}-[a-f0-9-]{27,}/ig,'[ID]').replace(/\s+/g,' ').slice(0,300);
};
const check=async(name,fn)=>{try{const note=await fn();status('PASS',name,note||'');return true;}catch(e){status('FAIL',name,(e?.code?'SQL/API '+e.code+' ':'')+safe(e));return false;}};
const block=(name,reason)=>status('BLOCKED',name,reason);
const sessions={};
const one=x=>Array.isArray(x)?x[0]:x;
const unwrap=r=>{if(r.error)throw Error((r.error.code??'')+' '+r.error.message);return r.data;};
const rpc=async(a,n,p={})=>unwrap(await a.client.rpc(n,p));
const stageTitle='STAGING FOUR ROLE TEST lifecycle '+crypto.randomUUID().slice(0,8);
let browser,tx=false,baselineEnforced;
const allowed=new Set(['me','my_team_access','my_host','admin_security_status']);
const actors={};


// Owner approved only these three synthetic staging identities, and only if mismatch.
async function syncThree(){
 const targets=[roles.host,roles.admin,roles.subadmin];
 const suitable=Buffer.byteLength(pw)<=72&&Buffer.byteLength(pw)>=16&&[/[a-z]/,/[A-Z]/,/[0-9]/,/[^A-Za-z0-9]/].every(r=>r.test(pw));
 let phase='start';try{
  assert.equal(process.env.GITHUB_REPOSITORY,'shubhamdangii/meetra-staging');assert.ok(suitable);
  await db.query('begin');await db.query("set local log_parameter_max_length=0; set local log_parameter_max_length_on_error=0; set local lock_timeout='5s'; set local statement_timeout='45s'");
  phase='guard';const g=await first("select to_regclass('staging_provisioning.applied') is not null marker,private.host_promotion_channel_on('email') email_on,private.host_promotion_channel_on('whatsapp') wa_on,private.subadmin_email_on() sub_on");
  assert.ok(g.marker&&!g.email_on&&!g.wa_on&&!g.sub_on);
  phase='verify';await rows("select id from auth.users where email=any($1::text[]) for update",[targets]);
  const verify=async()=>rows(`select u.email,u.id::text id,(u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<now()) and u.role='authenticated' and u.aud='authenticated' and coalesce(u.raw_app_meta_data->'providers' ? 'email',false) and (select count(*) from auth.identities i where i.user_id=u.id and i.provider='email')=1) ready,
  case when left(u.encrypted_password,4) in ('$2a$','$2b$','$2y$') and length(u.encrypted_password)=60 then extensions.crypt($1,u.encrypted_password)=u.encrypted_password else null end matches,
  (select count(*)::int from auth.mfa_factors m where m.user_id=u.id) factors from auth.users u where u.email=any($2::text[]) order by u.email`,[pw,targets]);
  const before=await verify();assert.equal(before.length,3);
  assert.ok(before.every(x=>x.ready&&typeof x.matches==='boolean'&&actors[Object.keys(roles).find(k=>roles[k]===x.email)].auth_id===x.id),'QA identity readiness');
  for(const r of before)status('PASS','Credential diagnostic '+Object.keys(roles).find(k=>roles[k]===r.email),'Password '+(r.matches?'matches':'mismatch confirmed')+'; authenticator factors '+r.factors);
  const wrong=before.filter(x=>!x.matches);if(wrong.length){
   phase='sync';const changed=await rows("update auth.users set encrypted_password=extensions.crypt($1,extensions.gen_salt('bf',12)),updated_at=now() where id=any($2::uuid[]) and email=any($3::text[]) returning id::text",[pw,wrong.map(x=>x.id),wrong.map(x=>x.email)]);
   assert.equal(changed.length,wrong.length);
  }
  phase='confirm';const after=await verify();assert.ok(after.every(x=>x.matches===true));
  assert.deepEqual(before.map(({matches,...rest})=>rest),after.map(({matches,...rest})=>rest));
  await db.query('commit');status('PASS','Scoped QA password sync','Updated '+wrong.length+'/3 mismatched QA accounts; existing MFA and normal user unchanged');
 }catch(e){await db.query('rollback').catch(()=>{});status('FAIL','Scoped QA password sync','Guard/database operation failed at '+phase);throw Error('Scoped QA sync not completed');}
}
async function login(role){
 const ctx=await browser.newContext({viewport:{width:1366,height:850},serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await ctx.newPage();
 let phase='navigate',tokenStatuses=[],tokenCodes=[];
 page.on('response',async r=>{if(r.url().startsWith(api+'/auth/v1/token')){tokenStatuses.push(r.status());if(r.status()>=400)try{const body=await r.json();const code=String(body.error_code??body.code??'unknown');tokenCodes.push(/^[a-z0-9_]{1,60}$/.test(code)?code:'unknown')}catch{}}});
 await ctx.route('**/*',route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==api&&u.origin!==origin)return route.abort();
  if(u.origin===api&&!['GET','HEAD','OPTIONS'].includes(req.method())){
    const name=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
    if(u.pathname!=='/auth/v1/token'&&!(req.method()==='POST'&&name&&allowed.has(name)))return route.abort();
  }
  return route.continue();
 });
 try{
  await page.goto(base+'login/',{waitUntil:'domcontentloaded'});
  phase='email_method';
  const email=page.locator('#em'),toggle=page.getByRole('button',{name:'Log in with email instead',exact:true});
  await email.or(toggle).first().waitFor({state:'visible',timeout:20000});
  if(!await email.isVisible())await toggle.click({timeout:15000});
  phase='fill';
  await email.waitFor({state:'visible',timeout:15000});await email.fill(roles[role]);await page.locator('#pw').fill(pw);
  phase='submit';
  await page.locator('form').filter({has:email}).locator('button[type=submit]').click({timeout:15000});
  phase='session';
  const storageKey='sb-'+ref+'-auth-token';
  await page.waitForFunction(k=>{try{return !!JSON.parse(localStorage.getItem(k)||'null')?.access_token}catch{return false}},storageKey,{timeout:25000});
  const session=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),storageKey);
  assert.equal(session.user.email,roles[role]);
  const client=createClient(api,key,{global:{headers:{Authorization:'Bearer '+session.access_token}},auth:{persistSession:false,autoRefreshToken:false}});
  phase='profile';
  const me=one(await rpc({client},'me'));
  assert.ok(me?.id,'Member profile not available');
  sessions[role]={ctx,page,client,me,session};
  return 'Actual email login and member profile verified';
 }catch(e){
  let form=false,gate=false,alert=false;try{form=await page.locator('#em').isVisible();gate=await page.getByRole('button',{name:'Log in with email instead',exact:true}).isVisible();alert=await page.locator('[role=alert]').count()>0;}catch{}
  await ctx.close();
  throw Error('phase='+phase+' token_http='+JSON.stringify(tokenStatuses)+' token_codes='+JSON.stringify(tokenCodes)+' emailForm='+form+' emailOption='+gate+' alert='+alert);
 }
}

// A real Supabase authenticator check only for dedicated factor-free QA accounts.
// Never read an existing factor secret or reset a pre-existing factor. The only
// new factor is created for this run, used through the supported MFA APIs,
// and removed in finally. Existing roles/identities/security policy are unchanged.
async function adminPanel(role,a){
 const known=await first('select count(*)::int n from auth.mfa_factors where user_id=$1',[actors[role].auth_id]);
 if(known.n!==0){block(role+' actual admin panel','Existing authenticator configured; no factor was modified. Secure verification required.');return;}
 const client=createClient(api,key,{auth:{persistSession:false,autoRefreshToken:false}});
 let factorId=null,sid=null,phase='session';
 const clear=async()=>{
  if(!factorId)return;
  try{const x=await client.auth.mfa.unenroll({factorId});if(x.error)throw Error('unenroll error');}catch{
   // Cleanup ONLY the factor generated for this exact synthetic account and run.
   await rows('delete from auth.mfa_factors where id=$1 and user_id=$2',[factorId,actors[role].auth_id]);
  }
  const x=await first('select count(*)::int n from auth.mfa_factors where user_id=$1',[actors[role].auth_id]);
  assert.equal(x.n,0);status('PASS',role+' temporary authenticator cleanup','Restored original factor-free QA identity');
 };
 try{
  unwrap(await client.auth.setSession({access_token:a.session.access_token,refresh_token:a.session.refresh_token}));
  const fs=unwrap(await client.auth.mfa.listFactors());assert.equal(fs.all.length,0);
  phase='enroll';const factor=unwrap(await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Staging functionality QA temporary'}));factorId=factor.id;
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';
  for(const c of factor.totp.secret.replace(/=/g,'').toUpperCase())bits+=alphabet.indexOf(c).toString(2).padStart(5,'0');
  const bytes=Buffer.from((bits.match(/.{8}/g)||[]).map(b=>parseInt(b,2)));
  if(Date.now()%30000>25000)await new Promise(r=>setTimeout(r,5200));
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const h=crypto.createHmac('sha1',bytes).update(counter).digest();const code=String((h.readUInt32BE(h[h.length-1]&15)&0x7fffffff)%1000000).padStart(6,'0');
  phase='verify';unwrap(await client.auth.mfa.challengeAndVerify({factorId,code}));
  let grant=await client.rpc('admin_security_unlock');if(grant.error||!grant.data){unwrap(await client.auth.refreshSession());grant=await client.rpc('admin_security_unlock');}
  assert.equal(unwrap(grant),true);
  const verified=unwrap(await client.auth.getSession()).session;const claims=JSON.parse(Buffer.from(verified.access_token.split('.')[1],'base64url'));
  sid=claims.session_id;assert.equal(claims.aal,'aal2');assert.ok(one(unwrap(await client.rpc('admin_security_status')))?.unlocked);
  phase='browser';await a.page.evaluate(({k,v})=>localStorage.setItem(k,JSON.stringify(v)),{k:'sb-'+ref+'-auth-token',v:verified});
  await a.page.goto(base+'admin/',{waitUntil:'domcontentloaded'});
  const head=a.page.locator('.admin-v2-pagehead h1');await head.waitFor({state:'visible',timeout:20000});
  status('PASS',role+' actual admin panel','Real Supabase MFA verified; workspace rendered');
  if(role==='admin'){
   await check('Main admin Events and Hosts workspaces',async()=>{
    await a.page.locator('.admin-v2-nav').getByRole('button',{name:'Events',exact:true}).click({timeout:12000});
    await a.page.getByRole('heading',{name:'Events',exact:true}).first().waitFor({state:'visible',timeout:12000});
    await a.page.locator('.admin-v2-nav').getByRole('button',{name:/^Hosts(?:,|$)/}).click({timeout:12000});
    await a.page.getByRole('heading',{name:'Hosts',exact:true}).first().waitFor({state:'visible',timeout:12000});
   });
  }else{
   await check('Sub-admin limited workspace: no User management',async()=>{
    assert.equal(await a.page.locator('.admin-v2-nav').getByRole('button',{name:'User management',exact:true}).count(),0);
    await a.page.locator('.admin-v2-nav').getByRole('button',{name:/^Hosts(?:,|$)/}).click({timeout:12000});
    await a.page.getByRole('heading',{name:'Host applications',exact:true}).first().waitFor({state:'visible',timeout:12000});
   });
  }
 }catch{status('FAIL',role+' actual admin panel','Temporary authentic verification/workspace failed at '+phase);}
 finally{
  await clear().catch(()=>status('FAIL',role+' temporary authenticator cleanup','Needs manual cleanup, no existing factor was intentionally changed'));
  await client.auth.signOut({scope:'local'}).catch(()=>{});
  if(sid)await rows('delete from private.admin_security_sessions where auth_id=$1 and session_id=$2',[actors[role].auth_id,sid]).catch(()=>{});
 }
}

async function liveRole(role){
 const a=sessions[role];if(!a){block(role+' role dashboard','Login failed');return;}
 await check(role+' server role',async()=>{
  const team=one(await rpc(a,'my_team_access')),host=one(await rpc(a,'my_host'));
  assert.equal(!!team?.is_super,role==='admin','Main admin identity mismatch');
  assert.equal(!!(host?.id&&host.status==='active'),role==='host','Active host identity mismatch');
  if(role==='subadmin')assert.ok(team?.cities?.includes('ahmedabad'),'Missing Ahmedabad access');
 });
 if(role==='user'){
  await check('User profile and saved plans',async()=>{
   await a.page.goto(base+'profile/',{waitUntil:'domcontentloaded'});
   await a.page.getByRole('heading',{name:/Your Minglos ID|My profile|Your profile/i}).first().waitFor({state:'visible',timeout:15000});
   await a.page.goto(base+'saved/',{waitUntil:'domcontentloaded'});
   await a.page.getByRole('heading',{name:'Your plans & passes',exact:true}).waitFor({state:'visible',timeout:15000});
  });
  await check('User Become IRL Host entry',async()=>{
   await a.page.goto(base+'host/',{waitUntil:'domcontentloaded'});
   await a.page.locator('.creator-page,#host-application,.host-status').first().waitFor({state:'visible',timeout:15000});
  });
 }
 if(role==='host'){
  await check('Host dashboard and owned events',async()=>{
   await a.page.goto(base+'host/',{waitUntil:'domcontentloaded'});
   await a.page.getByText('Host Studio · Verified host',{exact:true}).waitFor({state:'visible',timeout:20000});
   const owned=await rpc(a,'host_my_events');
   assert.ok(Array.isArray(owned),'Unexpected host event response');return 'Owned event count '+owned.length;
  });
 }
 if(role==='admin'||role==='subadmin'){
  await check(role+' security status',async()=>{
   const gate=one(await rpc(a,'admin_security_status'));assert.ok(gate?.eligible,'Admin security does not recognize QA role');
   return 'enforced='+!!gate.enforced+' unlocked='+!!gate.unlocked+' recent='+!!gate.recent;
  });
  await a.page.goto(base+'admin/',{waitUntil:'domcontentloaded'});
  try{
   await a.page.locator('.admin-v2-pagehead h1,.admin-security-page h1').first().waitFor({state:'visible',timeout:20000});
   if(await a.page.locator('.admin-v2-pagehead h1').isVisible())status('PASS',role+' actual admin panel','Authenticated panel rendered');
   else await adminPanel(role,a);
  }catch{status('FAIL',role+' actual admin route','Panel or authenticator gate not rendered');}
 }
}
async function asRole(role,fn){
 const who=actors[role];assert.ok(who?.auth_id&&who?.member_id,'Missing verified QA identity');
 await db.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[who.auth_id,JSON.stringify({sub:who.auth_id,role:'authenticated',email:roles[role],aal:'aal1'})]);
 await db.query('set local role authenticated');
 const value=await fn();
 await db.query('reset role');
 return value;
}
async function step(name,fn){
 await db.query('savepoint qa_step');
 try{const v=await fn();await db.query('release savepoint qa_step');status('PASS',name,v?.note||'');return v??true;}
 catch(e){await db.query('rollback to savepoint qa_step');await db.query('release savepoint qa_step');status('FAIL',name,(e?.code?'SQL/API '+e.code+' ':'')+safe(e));return null;}
}
async function lifecycle(){
 await db.query('begin');tx=true;
 await db.query("set local lock_timeout='5s'; set local statement_timeout='30s'");
 // The setting is changed ONLY within this uncommitted transaction. Other
 // sessions retain the original MFA requirement. Always roll back below.
 const unchanged=await first('select enforced from private.admin_security_config where singleton');
 assert.equal(unchanged.enforced,baselineEnforced);
 if(baselineEnforced){
  await step('Password-only admin promotion denied before test-only transaction',async()=>{
   await db.query('savepoint deny_probe');
   let denied=false;try{await asRole('admin',()=>rows("select public.admin_promote_user_to_host($1::uuid,$2::uuid,'ahmedabad','QA forbidden without verification')",[actors.user.member_id,actors.user.auth_id]));}
   catch(e){denied=e.code==='42501';}
   await db.query('rollback to savepoint deny_probe');await db.query('release savepoint deny_probe');
   assert.ok(denied,'Password-only promotion not rejected by expected security guard');
  });
 }
 assert.equal(baselineEnforced,false,'Existing staging database enforcement is active; leave unchanged');
 const draft=await step('Admin creates a hostless synthetic event (transaction)',()=>asRole('admin',async()=>{
  const starts=new Date(Date.now()+70*864e5),ends=new Date(starts.getTime()+2*3600e3);
  const payload={title:stageTitle,city_slug:'ahmedabad',category:'games',host_id:null,starts_at:starts.toISOString(),ends_at:ends.toISOString(),booking_closes_at:ends.toISOString(),area:'QA only',price:0,price_type:'free',seats:2,emoji:'🎲',blurb:'Synthetic staging QA only. No actual event.',steps:['Test'],tags:['Staging'],event_type:'board-games',image_url:'https://shubhamdangii.github.io/meetra-staging/images/brand/host-cover.webp',address:'Synthetic staging only',audience:'mixed'};
  const d=await first("select public.admin_save_event_draft(null,$1::jsonb) id",[JSON.stringify(payload)]);
  assert.ok(d?.id,'Draft missing');return d;
 }));
 let published=false,oldHost=null,request=null;
 if(draft){const e=await first('select id,plan_ref,status from public.custom_plans where id=$1',[draft.id]);assert.equal(e.status,'draft');draft.plan_ref=e.plan_ref;}
 if(draft){
  published=!!await step('Admin publishes event through approval RPC',async()=>{
    await asRole('admin',()=>rows("select public.admin_submit_request('event','create',$1::bigint,null,'QA publish rollback')",[draft.id]));
    const e=await first('select status,host_id,plan_ref from public.custom_plans where id=$1',[draft.id]);draft.plan_ref=e.plan_ref;
    assert.equal(e?.status,'approved','Event not approved');assert.equal(e?.host_id,null,'Hostless event incorrectly assigned');
  });
 }
 if(published){
  oldHost=await step('Assign existing QA host, verify event ownership',async()=>{
   const h=await first("select id from public.host_profiles where user_id=$1 and status='active' and deleted_at is null",[actors.host.member_id]);assert.ok(h,'QA host missing');
   await asRole('admin',()=>rows("select public.admin_submit_request('event','update',$1::bigint,jsonb_build_object('host_id',$2::bigint),'QA assign rollback')",[draft.id,h.id]));
   const e=await first('select host_id from public.custom_plans where id=$1',[draft.id]);assert.equal(String(e.host_id),String(h.id),'Host not assigned');
   await asRole('host',async()=>{assert.equal((await first('select public.my_event_staff($1) ok',[draft.plan_ref])).ok,true,'Assigned host cannot manage event')});
   return h;
  });
 }
 if(!published)block('Host assignment and booking','Admin event creation/publish prerequisite failed');
 if(oldHost){
  request=await step('Normal user seat request on assigned test event',async()=>{
    // Only the designated normal test account, only in rollback transaction.
    await rows("update public.user_private set phone=coalesce(phone,'+916000000000'),email=$2,email_verified_at=coalesce(email_verified_at,now()),whatsapp_ok=false where user_id=$1",[actors.user.member_id,roles.user]);
    return asRole('user',async()=>{const r=await first("insert into public.plan_requests(plan_ref,party_size,icebreaker,status) values($1,1,'Q: What sort of games do you enjoy playing with friends?' || chr(10) || 'A: Synthetic QA booking.','pending') returning id,status",[draft.plan_ref]);assert.equal(r.status,'pending');return r;});
  });
  if(request)await step('Assigned host approves user and booking is approved',()=>asRole('host',async()=>{
   const o=await first("select to_jsonb(r) result from public.review_event_seat_request($1::bigint,$2,'pending',1,'approved',null) r",[request.id,draft.plan_ref]);assert.equal(o?.result?.outcome,'approved','Host approval did not complete');
  }));
 }
 const app=await step('Normal user submits host application (transaction)',async()=>{
  const existing=await first("select id,status from public.host_applications where user_id=$1 and status in ('applied','shortlisted','call_scheduled','trial','waitlisted')",[actors.user.member_id]);
  if(existing)return {...existing,note:'Existing open QA application reused without persistent change'};
  await rows("update public.user_private set phone=coalesce(phone,'+916000000000') where user_id=$1",[actors.user.member_id]);
  await asRole('user',()=>rows("insert into public.host_applications(city_slug,pitch) values('ahmedabad','Synthetic application; rollback only')"));const a=await first('select id,status from public.host_applications where user_id=$1 order by id desc limit 1',[actors.user.member_id]);assert.equal(a.status,'applied');return a;
 });
 let promoted=null;
 {
  promoted=await step('Admin makes user a host through real promotion RPC',()=>asRole('admin',async()=>{
   const r=await first("select public.admin_promote_user_to_host($1::uuid,$2::uuid,'ahmedabad','Staging QA rollback host promotion') result",[actors.user.member_id,actors.user.auth_id]);
   assert.equal(r?.result?.created,true,'Promotion not newly created');assert.ok(r.result.host_id,'Host id missing');return r.result;
  }));
  if(promoted)await step('Promoted user sees active host identity and approval notice',async()=>{
   const h=await first('select status from public.host_profiles where id=$1 and user_id=$2',[promoted.host_id,actors.user.member_id]);assert.equal(h?.status,'active','New host inactive');
   if(app){const a=await first('select status from public.host_applications where id=$1',[app.id]);assert.equal(a?.status,'approved','Host application not approved');}
   const n=await first("select count(*)::int n from public.admin_notifications where user_id=$1 and kind='host_app_approved'",[actors.user.member_id]);assert.ok(n.n>0,'Approval notification missing');
   await asRole('user',async()=>{const m=await first('select to_jsonb(r) as result from public.my_host() r');assert.equal(String(m?.result?.id),String(promoted.host_id),'Host RPC not updated')});
  });
 }
 if(published&&promoted){
  await step('Assign promoted host to event and verify transferred access',async()=>{
   await asRole('admin',()=>rows("select public.admin_submit_request('event','update',$1::bigint,jsonb_build_object('host_id',$2::bigint),'QA transfer rollback')",[draft.id,promoted.host_id]));
   const e=await first('select host_id from public.custom_plans where id=$1',[draft.id]);assert.equal(String(e.host_id),String(promoted.host_id),'New host not assigned');
   await asRole('user',async()=>{assert.equal((await first('select public.my_event_staff($1) ok',[draft.plan_ref])).ok,true,'New host cannot manage assigned event')});
   if(oldHost)await asRole('host',async()=>{assert.equal((await first('select public.my_event_staff($1) ok',[draft.plan_ref])).ok,false,'Previous host retained event access')});
  });
 }else block('Assign promoted host','Publish or promotion prerequisite failed');
 if(draft){
  await step('Non-admin cannot publish an event through admin RPC',async()=>{
    await db.query('savepoint unauthorized_probe');let denied=false;
    try{await asRole('host',()=>rows("select public.admin_submit_request('event','create',$1::bigint,'{}'::jsonb,'QA unauthorized probe')",[draft.id]));}
    catch(e){denied=e.code==='42501';}
    await db.query('rollback to savepoint unauthorized_probe');await db.query('release savepoint unauthorized_probe');assert.ok(denied,'Unauthorized admin action not rejected as expected');
  });
 }
}
try{
 await db.connect();
 await db.query('begin read only');
 const guard=await first("select to_regclass('staging_provisioning.applied') is not null marker,private.host_promotion_channel_on('email') email_on,private.host_promotion_channel_on('whatsapp') wa_on,private.subadmin_email_on() sub_on");
 assert.ok(guard.marker&&!guard.email_on&&!guard.wa_on&&!guard.sub_on,'Isolation marker or external notification guard failed');
 const config=await first('select enforced from private.admin_security_config where singleton');baselineEnforced=config.enforced;
 for(const [role,email] of Object.entries(roles)){
  const a=await first('select a.id auth_id,u.id member_id from auth.users a join public.users u on u.auth_id=a.id where a.email=$1 and u.is_banned=false',[email]);
  assert.ok(a?.auth_id&&a.member_id,'Missing designated QA '+role);actors[role]=a;
 }
 const stable=await rows("select p.proname name from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' group by p.proname having bool_and(p.provolatile in ('s','i'))");
 stable.forEach(x=>allowed.add(x.name));
 const total=await first('select count(*)::int n from auth.users');
 await db.query('rollback');
 status('PASS','Staging isolation','QA identities 4/4; total account count '+total.n+'; external channels off; admin enforcement '+baselineEnforced);
 await syncThree();
 browser=await chromium.launch({headless:true});
 await Promise.all(Object.keys(roles).map(role=>check('Actual browser login '+role,()=>login(role))));
 await Promise.all(Object.keys(roles).map(role=>liveRole(role).catch(e=>status('FAIL',role+' UI route',safe(e)))));
 try{await lifecycle();}catch(e){status('FAIL','Rollback-only lifecycle setup',safe(e));}
 finally{if(tx){await db.query('rollback');tx=false;}}
 await check('Audit rollback restored existing data and admin security',async()=>{
  const check=await first('select (select enforced from private.admin_security_config where singleton) enforced,(select count(*)::int from public.custom_plans where title=$1) events',[stageTitle]);
  assert.equal(check.enforced,baselineEnforced);assert.equal(check.events,0,'Synthetic event persisted');
  return 'No permanent event/promotion changes; MFA setting unchanged';
 });
}finally{
 if(tx)await db.query('rollback').catch(()=>{});
 await browser?.close().catch(()=>{});
 await db.end().catch(()=>{});
 console.log('FUNCTIONALITY SUMMARY '+JSON.stringify(result.reduce((a,r)=>(a[r.state]=(a[r.state]||0)+1,a),{})));
}
if(result.some(r=>r.state==='FAIL'||r.state==='BLOCKED'))process.exitCode=1;
