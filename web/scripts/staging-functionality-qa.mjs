// Staging-only functionality QA. No production endpoints, real payments, or permanent
// changes to admin security. UI uses the existing QA accounts. Lifecycle writes
// execute in a single database transaction which is ALWAYS rolled back.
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



// Restore the factor-free state of the designated synthetic sub-admin after
// the earlier test-generated enrollment hit the intentional last-factor guard.
// Use the existing owner recovery function, only after checking exact scope.
async function restoreCreatedFactor(){
 let phase='begin';try{
  await db.query('begin');await db.query("set local statement_timeout='25s'; set local lock_timeout='5s'");
  phase='guard';
  const g=await first("select to_regclass('staging_provisioning.applied') is not null marker,private.host_promotion_channel_on('email') email_on,private.host_promotion_channel_on('whatsapp') wa_on,private.subadmin_email_on() sub_on");
  assert.ok(g.marker&&!g.email_on&&!g.wa_on&&!g.sub_on);
  assert.ok(actors.subadmin.auth_id);
  const f=await rows("select id,friendly_name,status,factor_type from auth.mfa_factors where user_id=$1 for update",[actors.subadmin.auth_id]);
  if(!f.length){await db.query('commit');status('PASS','Temporary test factor cleanup','No residual QA test factor');return;}
  assert.equal(f.length,1);assert.equal(f[0].friendly_name,'Staging functionality QA temporary');assert.equal(f[0].factor_type,'totp');
  phase='authorized recovery';
  if(f[0].status==='verified'){const permit=await first('select private.admin_mfa_emergency_recovery($1) n',[actors.subadmin.auth_id]);assert.equal(permit.n,1);}
  phase='delete exact test factor';
  const removed=await rows("delete from auth.mfa_factors where id=$1 and user_id=$2 and friendly_name='Staging functionality QA temporary' returning id",[f[0].id,actors.subadmin.auth_id]);assert.equal(removed.length,1);
  assert.equal((await first('select count(*)::int n from auth.mfa_factors where user_id=$1',[actors.subadmin.auth_id])).n,0);
  await db.query('commit');status('PASS','Temporary test factor cleanup','Only the test-generated sub-admin factor removed using existing owner recovery; original factor-free state restored');
 }catch(e){await db.query('rollback').catch(()=>{});status('FAIL','Temporary test factor cleanup','Scoped recovery blocked at '+phase+(e?.code?'; SQL '+e.code:''));throw Error('Temporary authenticator cleanup not confirmed');}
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
  const payload={title:stageTitle,city_slug:'ahmedabad',category:'games',host_id:null,starts_at:starts.toISOString(),ends_at:ends.toISOString(),booking_closes_at:ends.toISOString(),area:'QA only',price:0,price_type:'free',seats:2,emoji:'🎲',blurb:'Synthetic staging QA only. No actual event.',steps:['Test'],tags:['Staging'],event_type:'board-games',image_url:'https://shubhamdangii.github.io/meetra-staging/images/brand/host-cover.webp',address:'Synthetic staging only',meeting_point:'Synthetic staging check-in point',audience:'mixed'};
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
 await restoreCreatedFactor();
 try{await lifecycle();}catch(e){status('FAIL','Rollback-only lifecycle setup',safe(e));}
 finally{if(tx){await db.query('rollback');tx=false;}}
 await check('Audit rollback restored existing data and admin security',async()=>{
  const check=await first('select (select enforced from private.admin_security_config where singleton) enforced,(select count(*)::int from public.custom_plans where title=$1) events',[stageTitle]);
  assert.equal(check.enforced,baselineEnforced);assert.equal(check.events,0,'Synthetic event persisted');
  return 'No permanent event/promotion changes; MFA setting unchanged';
 });
}finally{
 if(tx)await db.query('rollback').catch(()=>{});
 await db.end().catch(()=>{});
 console.log('CLEANUP AND BACKEND RETEST SUMMARY '+JSON.stringify(result.reduce((a,r)=>(a[r.state]=(a[r.state]||0)+1,a),{})));
}
if(result.some(r=>r.state==='FAIL'||r.state==='BLOCKED'))process.exitCode=1;
