// Isolated staging audit. Only a per-run synthetic city admin signs in; no main-admin account.
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
const migration='20261218090000_city_admin_operations.sql';
const ddl=fs.readFileSync(new URL('../../supabase/migrations/'+migration,import.meta.url),'utf8');
import assert from 'node:assert/strict';
const ref='xzpujadspyhrtassekkd', url=`https://${ref}.supabase.co`, base='http://localhost:3100/meetra-staging/';
const key=process.env.STAGING_SUPABASE_ANON_KEY, dbPassword=process.env.STAGING_DB_PASSWORD;
if(process.env.STAGING_SUPABASE_URL!==url||!key||!dbPassword) throw Error('Exact isolated staging configuration required');
const tag='City desk audit '+Date.now(), email=`qa-subadmin-run-${crypto.randomUUID()}@example.invalid`, password=crypto.randomBytes(32).toString('base64url');
const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password:dbPassword,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:20000});
const q=async(s,p=[]) => (await db.query(s,p)).rows;
const result=[], errors=[]; let browser, page, ctx, actor, client, stageVerified=false, inTx=false, authId, claims;
const redact=e=>String(e?.message||e).replaceAll(password,'[redacted]').replaceAll(dbPassword,'[redacted]').replaceAll(key,'[redacted]').replace(/eyJ[A-Za-z0-9_.-]+/g,'[token]').replace(/\s+/g,' ').slice(0,260);
async function check(name,fn){try{const note=await fn();result.push(['PASS',name]);console.log('PASS | '+name+(note?' | '+note:''));return true}catch(e){result.push(['FAIL',name]);console.log('FAIL | '+name+' | '+redact(e));return false}}
function blocked(name,note){result.push(['BLOCKED',name]);console.log('BLOCKED | '+name+' | '+note)}
function totp(secret){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';for(const c of secret.toUpperCase().replace(/=|\s/g,'')){const i=alphabet.indexOf(c);if(i<0)throw Error('Invalid synthetic authenticator seed');bits+=i.toString(2).padStart(5,'0')}const bytes=Buffer.from((bits.match(/.{8}/g)||[]).map(b=>parseInt(b,2)));const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=crypto.createHmac('sha1',bytes).update(counter).digest();return String((h.readUInt32BE(h[h.length-1]&15)&0x7fffffff)%1000000).padStart(6,'0')}
const one=v=>Array.isArray(v)?v[0]:v;
const unwrap=r=>{if(r.error)throw Error((r.error.code||'')+' '+r.error.message);return r.data};
const rpc=async(fn,args={})=>unwrap(await client.rpc(fn,args));
const session=async()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),'sb-'+ref+'-auth-token');
async function setupActor(){authId=crypto.randomUUID();await q('begin');try{
 await q(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new) values('00000000-0000-0000-0000-000000000000',$1,'authenticated','authenticated',$2,extensions.crypt($3,extensions.gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}',$4,now(),now(),'','','','')`,[authId,email,password,JSON.stringify({full_name:tag})]);
 await q(`insert into auth.identities(id,user_id,identity_data,provider,provider_id,last_sign_in_at,created_at,updated_at) values(gen_random_uuid(),$1,$2,'email',$3,now(),now(),now())`,[authId,JSON.stringify({sub:authId,email,email_verified:true}),authId]);
 actor=(await q('select id from public.users where auth_id=$1',[authId]))[0].id;
 await q("update public.users set city_slug='ahmedabad',occupation='Synthetic test account' where id=$1",[actor]);
 await q("update public.user_private set full_name=$2,date_of_birth='1995-01-01',gender='prefer_not_to_say',accepted_rules_at=now() where user_id=$1",[actor,tag]);
 await q("insert into public.city_admins(user_id,city_slug) values($1,'ahmedabad')",[actor]);
 await q('commit');
 }catch(e){await q('rollback');throw e}}
async function refreshClient(){const s=await session();assert.equal(s.user.email,email);claims=JSON.parse(Buffer.from(s.access_token.split('.')[1],'base64url'));client=createClient(url,key,{global:{headers:{Authorization:'Bearer '+s.access_token}},auth:{persistSession:false,autoRefreshToken:false}});return s}
async function go(path){const r=await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:30000});assert.ok(r?.ok());await expect(page.getByText('STAGING · Test environment',{exact:false}).first()).toBeVisible({timeout:15000})}
const desk=()=>page.locator('.admin-v2-pagehead');
async function signedIn(){await expect(desk()).toBeVisible({timeout:25000});await expect(desk()).toContainText('Ahmedabad');assert.ok(!(await page.locator('.admin-v2-role').innerText()).includes('Main admin'))}
const denied=async(fn,p={})=>{const r=await client.rpc(fn,p);assert.ok(r.error||r.data===null||(Array.isArray(r.data)&&r.data.length===0),'Forbidden RPC disclosed data or succeeded')};
// SQL actions execute using the exact JWT from the tested authenticated city account.
// All fixture and action writes in this section are rolled back, even on failure.
async function asSub(sql,params=[],expectDeny=false){await q('savepoint sub_action');try{await q('set local role authenticated');await q("select set_config('request.jwt.claims',$1,true), set_config('request.jwt.claim.sub',$2,true)",[JSON.stringify(claims),claims.sub]);const rows=await q(sql,params);await q('reset role');await q("select set_config('request.jwt.claims','{}',true),set_config('request.jwt.claim.sub','',true)");if(expectDeny)assert.equal(rows.length,0,'Forbidden operation returned rows');await q('release savepoint sub_action');return rows}catch(e){await q('rollback to savepoint sub_action');await q('release savepoint sub_action');if(expectDeny&&e.code==='42501')return [];throw e}}
const f=async(stmt,args=[])=>one(await asSub(stmt,args));
async function event(city,kind,amount=0){const offset=amount?9:4;const hostId=(await q("select h.id from public.host_profiles h join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id where a.email like 'qa-host%@example.invalid' and h.city_slug=$1 and h.status='active' and h.deleted_at is null and not coalesce(h.account_reapproval_required,false) limit 1",[city]))[0]?.id??null;if(city==='ahmedabad')assert.ok(hostId,'Synthetic active host missing');const ev=(await q(`insert into public.custom_plans(title,city_slug,category,starts_on,time_label,area,price,price_type,seats,emoji,blurb,steps,tags,status,starts_at,ends_at,event_type,host_id) values($1,$2,'games',(now()+$5::int*interval '1 hour')::date,'6 pm','Staging only',$3,case when $3::integer=0 then 'free' else 'reservation' end,2,'🎲','Synthetic rolled-back subadmin audit.',array['Seat review','Check-in'],array['Staging'],'approved',now()+$5::int*interval '1 hour',now()+($5::int+2)*interval '1 hour',coalesce((select event_type from public.custom_plans where category='games' and event_type is not null limit 1),'board-games'),$4) returning id,plan_ref`,[tag+' '+kind,city,amount,hostId,offset]))[0];await q("insert into public.event_locations(plan_id,address,landmark,meeting_point) values($1,'Synthetic staging address','Staging landmark','Practice desk')",[ev.id]);return ev}
async function guest(ev,uid,state='pending'){return (await q("insert into public.plan_requests(plan_ref,user_id,party_size,icebreaker,status) values($1,$2,1,'Synthetic QA request',$3) returning id,status",[ev.plan_ref,uid,state]))[0]}
const state=async id=>(await q('select status from public.plan_requests where id=$1',[id]))[0]?.status;
const decision=(ev,r,s,reason=null,prev=r.status)=>f('select * from public.review_event_seat_request($1,$2,$3,1,$4,$5)',[r.id,ev.plan_ref,prev,s,reason]);
const listArgs={p_from:null,p_to:null,p_city:null,p_host_refs:null,p_event:null,p_status:'',p_score:null,p_query:'',p_query_refs:null,p_page:1,p_expired_page:1};
try{
 await db.connect();assert.ok((await q("select to_regclass('staging_provisioning.applied') marker"))[0].marker,'Not the isolated staging database');stageVerified=true;await setupActor();
 const api=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});let aal1;
 if(!await check('Synthetic City Admin API login and authenticator verification',async()=>{const login=unwrap(await api.auth.signInWithPassword({email,password}));assert.equal(login.user.email,email);aal1=JSON.parse(Buffer.from(login.session.access_token.split('.')[1],'base64url'));const team=one(unwrap(await api.rpc('my_team_access')));assert.equal(team.is_super,false);assert.deepEqual(team.cities,['ahmedabad']);const enroll=unwrap(await api.auth.mfa.enroll({factorType:'totp',friendlyName:'Synthetic audit'}));if(Date.now()%30000>25000)await new Promise(r=>setTimeout(r,5200));const challenge=unwrap(await api.auth.mfa.challenge({factorId:enroll.id}));const verified=unwrap(await api.auth.mfa.verify({factorId:enroll.id,challengeId:challenge.id,code:totp(enroll.totp.secret)}));const se=unwrap(await api.auth.getSession()).session;assert.ok(se?.access_token);claims=JSON.parse(Buffer.from(se.access_token.split('.')[1],'base64url'));assert.equal(claims.aal,'aal2');client=createClient(url,key,{global:{headers:{Authorization:'Bearer '+se.access_token}},auth:{persistSession:false,autoRefreshToken:false}});assert.equal(await rpc('admin_security_unlock'),true);assert.equal(one(await rpc('admin_security_status')).unlocked,true);}))throw Error('API login or authenticator verification failed');
 await check('Security session and history API returns only own current session',async()=>{const sessions=await rpc('admin_security_sessions'),history=await rpc('admin_security_history');assert.ok(sessions.some(s=>s.current_session));assert.ok(sessions.every(s=>s.session_id===claims.session_id));assert.ok(history.some(s=>s.action==='new_session'))});
 await q('begin');inTx=true;
 const applied=!!(await q('select 1 from staging_provisioning.applied where name=$1',[migration])).length;
 if(!applied)await q(ddl);
 await check('New SQL is private by default; only authenticated RPC execution',async()=>{
   assert.equal((await q("select has_function_privilege('anon','public.city_admin_operations(text)','EXECUTE') allowed"))[0].allowed,false);
   assert.equal((await q("select has_function_privilege('anon','public.city_admin_escalate(text,text,text)','EXECUTE') allowed"))[0].allowed,false);
   assert.equal((await q("select has_table_privilege('authenticated','private.city_admin_escalations','SELECT') allowed"))[0].allowed,false);
 });
 await check('Database MFA enforcement when switched ON inside rollback-only transaction',async()=>{const prior=(await q("select enforced from private.admin_security_config where singleton"))[0].enforced;await q("update private.admin_security_config set enforced=true where singleton");const full=claims;try{claims=aal1;await asSub('select public.city_admin_operations(null)',[],true);await asSub("select public.city_admin_escalate('ahmedabad','other','Must deny unverified session')",[],true);await asSub("select public.admin_seat_requests_page(null,null,null,null,null,'',null,'',null,1,1)",[],true);claims=full;const st=await f('select * from public.admin_security_status()');assert.equal(st.enforced,true);assert.equal(st.unlocked,true);assert.equal((await f('select * from public.my_team_access()')).is_super,false)}finally{claims=full;await q("update private.admin_security_config set enforced=$1 where singleton",[prior])}});
 const members=(await q("select u.id from public.users u join auth.users a on u.auth_id=a.id where a.email in ('qa-user@example.invalid','qa-user2@example.invalid','qa-user3@example.invalid','qa-user4@example.invalid') order by a.email")).map(x=>x.id);assert.equal(members.length,4);
 const baseline=(await f('select public.city_admin_operations(null) v')).v;
 const aa=await event('ahmedabad','own free'), jj=await event('jaipur','other city'), pp=await event('ahmedabad','own paid',100);
 const r1=await guest(aa,members[0]),r2=await guest(aa,members[1]),r3=await guest(aa,members[2]),rj=await guest(jj,members[0]),rp=await guest(pp,members[3]);
 await check('Real city dashboard pending count and upcoming event scope',async()=>{
   const d=(await f('select public.city_admin_operations(null) v')).v;
   const saved=await q('select id,plan_ref,status from public.plan_requests where id=any($1::bigint[])',[[r1.id,r2.id,r3.id,rp.id]]);
   assert.equal(saved.length,4);
   const ownFree=saved.filter(r=>r.plan_ref===aa.plan_ref);
   assert.equal(ownFree.filter(r=>r.status==='pending').length,2,'Capacity trigger should leave two pending');
   assert.equal(ownFree.filter(r=>r.status==='waitlisted').length,1,'Capacity trigger should put the third on waitlist');
   assert.equal(d.pending,baseline.pending+saved.filter(r=>r.status==='pending').length);assert.equal(d.waitlisted,baseline.waitlisted+saved.filter(r=>r.status==='waitlisted').length);assert.ok(d.upcoming.every(e=>e.city_slug==='ahmedabad'));assert.ok(d.activity.every(a=>a.city_slug==='ahmedabad'));
   assert.equal(d.upcoming.find(e=>e.plan_ref===aa.plan_ref)?.pending,ownFree.filter(r=>r.status==='pending').length);
   assert.equal(d.upcoming.find(e=>e.plan_ref===aa.plan_ref)?.waitlisted,ownFree.filter(r=>r.status==='waitlisted').length);
   assert.ok(!d.upcoming.some(e=>e.plan_ref===jj.plan_ref));
   assert.ok(!JSON.stringify(d).includes('Synthetic staging address'));
   await asSub("select public.city_admin_operations('jaipur')",[],true);
   const orig=claims;try{claims={...orig,sub:(await q('select auth_id from public.users where id=$1',[members[0]]))[0].auth_id};await asSub('select public.city_admin_operations(null)',[],true);await asSub("select public.city_admin_escalate('ahmedabad','other','Unauthorized test issue')",[],true)}finally{claims=orig}
 });
 await check('Escalation rejects foreign city, persists once, delivers to main inbox only, rate limits',async()=>{
   await asSub("select public.city_admin_escalate('jaipur','booking','Unauthorized city test')",[],true);
   const msg=tag+' staging escalation';
   const e=(await f("select public.city_admin_escalate('ahmedabad','booking',$1) v",[msg])).v;
   const dup=(await f("select public.city_admin_escalate('ahmedabad','booking',$1) v",[msg])).v;
   assert.equal(dup.id,e.id);assert.equal(dup.duplicate,true);
   const expected=(await q('select private.main_admin_ids() id')).map(x=>x.id).sort();assert.ok(expected.length);
   const notes=await q("select user_id,link from public.admin_notifications where kind='city_admin_escalation' and body like $1",['#'+e.id+' · %']);
   assert.deepEqual(notes.map(n=>n.user_id).sort(),expected);assert.ok(notes.every(n=>n.link==='/admin/?tab=requests'));
   assert.ok((await f('select public.city_admin_operations(null) v')).v.escalations.some(x=>x.id===e.id));
   for(let i=0;i<4;i++)await f("select public.city_admin_escalate('ahmedabad','other',$1)",[msg+' '+i]);
   let limited=false;try{await f("select public.city_admin_escalate('ahmedabad','other',$1)",[msg+' rate limit'])}catch(e){limited=e.code==='22023'}assert.ok(limited);
 });
 await check('SQL own city paged seat requests; other city does not leak',async()=>{const s=one(await asSub('select public.admin_seat_requests_page(null,null,null,null,null,\'\',null,$1,null,1,1) v',[tag])).v;assert.ok(s.items.some(x=>String(x.request_id)===String(r1.id)));assert.ok(s.items.every(x=>x.city_slug==='ahmedabad'));const x=one(await asSub("select public.admin_seat_requests_page(null,null,'jaipur',null,$1,'',null,'',null,1,1) v",[jj.plan_ref])).v;assert.equal(x.total,0)});
 await check('Cross-city booking approve and guest details denied',async()=>{await asSub("select * from public.review_event_seat_request($1,$2,'pending',1,'approved',null)",[rj.id,jj.plan_ref],true);assert.equal(await state(rj.id),'pending');await asSub('select * from public.admin_plan_queue($1)',[jj.plan_ref],true)});
 await check('Own city approval, stale re-approval, capacity enforcement',async()=>{assert.equal((await decision(aa,r1,'approved')).outcome,'approved');assert.equal((await decision(aa,r1,'approved')).outcome,'stale');assert.equal((await decision(aa,r2,'approved')).outcome,'approved');const current=await state(r3.id);const outcome=(await decision(aa,r3,'approved',null,current)).outcome;assert.equal(outcome,'waitlisted');assert.equal(await state(r3.id),'waitlisted');assert.equal((await f('select * from public.seat_review_availability($1)',[aa.plan_ref])).available_seats,0)});
 await check('Decline requires reason; declines and frees own city capacity',async()=>{let denied=false;try{await decision(aa,r2,'declined',null,'approved')}catch(e){denied=e.code==='22023'}assert.ok(denied);assert.equal((await decision(aa,r2,'declined','event_requirements','approved')).outcome,'declined');assert.equal(await state(r2.id),'declined')});
 await check('Dashboard activity updates after actual booking approval/decline and excludes foreign city',async()=>{
   const d=(await f('select public.city_admin_operations(null) v')).v;
   assert.ok(d.activity.some(a=>a.title===tag+' own free'&&a.action==='Seat approved'));
   assert.ok(d.activity.every(a=>a.city_slug==='ahmedabad'));
   assert.equal(d.upcoming.find(e=>e.plan_ref===aa.plan_ref)?.reserved,1);
 });
 await check('Door: own-city approved guest check-in and undo; repeated scan safe',async()=>{const tok=(await q('insert into private.door_tokens(request_id) values($1) returning token',[r1.id]))[0].token;assert.equal(String((await f('select public.resolve_door_token($1) v',[tok])).v),String(r1.id));const first=await f('select * from public.admin_check_in($1,$2,false)',[r1.id,aa.plan_ref]);assert.equal(first.status,'attended');assert.equal((await f('select * from public.admin_check_in($1,$2,false)',[r1.id,aa.plan_ref])).already,true);assert.equal((await f('select * from public.admin_check_in($1,$2,true)',[r1.id,aa.plan_ref])).status,'approved')});
 await check('Door: other city and pending or unpaid pass rejected',async()=>{await asSub('select * from public.admin_check_in($1,$2,false)',[rj.id,jj.plan_ref],true);let pendingDenied=false;try{await f('select * from public.admin_check_in($1,$2,false)',[rp.id,pp.plan_ref])}catch(e){pendingDenied=e.code==='23514'}assert.ok(pendingDenied);assert.equal((await decision(pp,rp,'approved')).outcome,'approved');const tok=(await q('insert into private.door_tokens(request_id) values($1) returning token',[rp.id]))[0].token;assert.equal((await f('select public.resolve_door_token($1) v',[tok])).v,null);let no=false;try{await f('select * from public.admin_check_in($1,$2,false)',[rp.id,pp.plan_ref])}catch(e){no=e.code==='23514'}assert.ok(no,'Unpaid check-in was not refused')});
 const ideas=await q("insert into public.plan_ideas(city_slug,title,description) values('ahmedabad',$1,'Synthetic QA'),('jaipur',$2,'Synthetic QA') returning id,city_slug",[tag+' idea A',tag+' idea J']);
 const ia=ideas.find(i=>i.city_slug==='ahmedabad'),ij=ideas.find(i=>i.city_slug==='jaipur');
 await check('Interest ideas: own city reviewed/planned; other city denied',async()=>{const rows=await asSub('select * from public.admin_plan_ideas()');assert.ok(rows.some(r=>String(r.id)===String(ia.id)));assert.ok(!rows.some(r=>String(r.id)===String(ij.id)));await f("select public.admin_update_plan_idea($1,'reviewed')",[ia.id]);await f("select public.admin_update_plan_idea($1,'planned')",[ia.id]);await asSub("select public.admin_update_plan_idea($1,'planned')",[ij.id],true);assert.deepEqual((await q('select status from public.plan_ideas where id=any($1::bigint[]) order by city_slug',[[ia.id,ij.id]])).map(x=>x.status),['planned','new'])});
 await check('Host applications: schedule and reject own, no cross-city access or final approval',async()=>{const free=(await q("select u.id from public.users u join auth.users a on u.auth_id=a.id where a.email like 'qa-user%@example.invalid' and not exists(select 1 from public.host_applications h where h.user_id=u.id and h.status in ('applied','shortlisted','call_scheduled','trial','waitlisted')) order by a.email limit 2")).map(x=>x.id);assert.equal(free.length,2,'No available synthetic applicant fixtures');const apps=await q("insert into public.host_applications(user_id,city_slug,plan_title,category,status) values($1,'ahmedabad',$3,'games','applied'),($2,'jaipur',$4,'games','applied') returning id,city_slug",[...free,tag+' own application',tag+' outside application']);const ha=apps.find(x=>x.city_slug==='ahmedabad'),hj=apps.find(x=>x.city_slug==='jaipur');const seen=await asSub('select * from public.admin_host_applications()');assert.ok(seen.some(x=>String(x.id)===String(ha.id)));assert.ok(!seen.some(x=>String(x.id)===String(hj.id)));assert.equal((await asSub("update public.host_applications set status='call_scheduled',team_note='Synthetic call' where id=$1 returning id",[ha.id])).length,1);await asSub("update public.host_applications set status='rejected' where id=$1 returning id",[hj.id],true);await asSub("update public.host_applications set status='approved' where id=$1 returning id",[ha.id],true);assert.equal((await asSub("update public.host_applications set status='rejected' where id=$1 returning id",[ha.id])).length,1)});
 await check('Direct event edit and main-admin event creation denied',async()=>{await asSub("update public.custom_plans set title='Unauthorized edit' where id=$1 returning id",[aa.id],true);await asSub("update public.custom_plans set title='Unauthorized edit' where id=$1 returning id",[jj.id],true);await asSub("select public.admin_save_event_draft(null,'{}'::jsonb)",[],true);await asSub("select public.admin_increase_event_capacity($1,2,3,'Synthetic staging only',null)",[aa.plan_ref],true);assert.ok((await q('select title from public.custom_plans where id=$1',[aa.id]))[0].title.startsWith(tag))});
 await check('Multi-city filters and permission revocation',async()=>{
   await q("insert into public.city_admins(user_id,city_slug) values($1,'jaipur')",[actor]);
   const d=(await f("select public.city_admin_operations('jaipur') v")).v;assert.ok(d.upcoming.some(e=>e.plan_ref===jj.plan_ref));assert.ok(d.upcoming.every(e=>e.city_slug==='jaipur'));
   await q("delete from public.city_admins where user_id=$1 and city_slug='jaipur'",[actor]);
   await asSub("select public.city_admin_operations('jaipur')",[],true);
 });
 await q('rollback');inTx=false;console.log('PASS | All synthetic operational records rolled back');result.push(['PASS','Rollback']);
 if(result.some(([state])=>state==='FAIL'))throw Error('Database regression failed; migration not applied');
 if(!applied){await q('begin');try{await q(ddl);await q('insert into staging_provisioning.applied(name) values($1)',[migration]);await q("notify pgrst, 'reload schema'");await q('commit')}catch(e){await q('rollback');throw e}}
 console.log('PASS | Tested migration installed only in isolated staging');
 result.push(['PASS','Staging migration']);
 blocked('Physical camera scanning and real messaging/refunds','Requires hardware/live integrations; never tested on production');
}catch(e){blocked('Audit setup or dependent cases',redact(e))}
finally{
 if(inTx)await q('rollback').catch(()=>{});
 if(stageVerified&&authId)await check('Remove only ephemeral synthetic subadmin role and identity',async()=>{await q('begin');try{await q('delete from public.city_admins where user_id=$1 and city_slug=\'ahmedabad\'',[actor]);await q('delete from auth.users where id=$1 and email=$2',[authId,email]);await q('commit');assert.equal((await q('select id from auth.users where id=$1',[authId])).length,0)}catch(e){await q('rollback');throw e}});
 await ctx?.close().catch(()=>{});await browser?.close().catch(()=>{});await db.end().catch(()=>{});
 console.log('AUDIT SUMMARY '+JSON.stringify(result.reduce((o,[s])=>(o[s]=(o[s]||0)+1,o),{})));
 if(result.some(([s,n])=>s==='FAIL'||(s==='BLOCKED'&&n!=='Physical camera scanning and real messaging/refunds')))process.exitCode=1;
}
