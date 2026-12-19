// Actual isolated staging schema, no external email/push and no real account login.
// All DDL, test records, role grants, settings, and notifications are rolled back.
import pg from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const ref='xzpujadspyhrtassekkd',url='https://'+ref+'.supabase.co';
const password=process.env.STAGING_DB_PASSWORD;
if(process.env.STAGING_SUPABASE_URL!==url||!password)throw Error('Isolated staging config required');
const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:20000});
const q=async(s,p=[]) => (await db.query(s,p)).rows;
const one=async(s,p=[]) => (await q(s,p))[0];
const ddl=fs.readFileSync(new URL('../../supabase/migrations/20261218110000_subadmin_welcome.sql',import.meta.url),'utf8');
let count=0, tx=false;const tag=crypto.randomUUID();
function pass(t){count++;console.log('PASS | '+t)}
async function fixture(n,email=`qa-welcome-${tag}-${n}@example.invalid`,confirmed=true){
 const authId=crypto.randomUUID();
 await q(`insert into auth.users(instance_id,id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new)
 values('00000000-0000-0000-0000-000000000000',$1,'authenticated','authenticated',$2,case when $3 then now() end,'{"provider":"email","providers":["email"]}','{"full_name":"Synthetic welcome audit"}',now(),now(),'','','','')`,[authId,email,confirmed]);
 const u=await one('select id from public.users where auth_id=$1',[authId]);assert(u?.id);
 return {authId,id:u.id,email};
}
const apply=(email,city,action='add_sub_admin',uid=null)=>q("select private.apply_team($1,jsonb_build_object('email',$2::text,'city',$3::text,'user_id',$4::text))",[action,email,city,uid]);
const notes=a=>q("select id,kind,title,body,link,read_at from public.admin_notifications where user_id=$1 and kind='subadmin_assigned'",[a.id]);
const jobs=a=>q("select * from private.subadmin_welcome_emails where user_id=$1 order by id",[a.id]);
const claim=()=>q('select * from public.claim_subadmin_welcome_emails()');
const current=async job=>(await one('select public.subadmin_welcome_email_current($1,$2,$3) as ok',[job.id,job.token,job.recipient])).ok;
const finish=async(job,outcome)=>(await one('select public.finish_subadmin_welcome_email($1,$2,$3) as ok',[job.id,job.token,outcome])).ok;
async function asMember(a,fn,deny=false){
 await q('savepoint member_action');try{
   await q('set local role authenticated');
   await q("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",[JSON.stringify({sub:a.authId,role:'authenticated',aal:'aal1',email:a.email}),a.authId]);
   const res=await fn();await q('rollback to savepoint member_action');await q('release savepoint member_action');
   if(deny)throw Error('Unexpected permission');return res;
 }catch(e){await q('rollback to savepoint member_action').catch(()=>{});await q('release savepoint member_action').catch(()=>{});if(deny&&e.code==='42501')return;throw e}
}
async function rejected(fn,re){await q('savepoint expected_error');try{await assert.rejects(fn,re)}finally{await q('rollback to savepoint expected_error');await q('release savepoint expected_error')}}
try{
 await db.connect();
 assert((await one("select to_regclass('staging_provisioning.applied') m")).m,'Staging marker missing');
 assert.equal((await one("select to_regclass('private.subadmin_welcome_emails') m")).m,null,'New migration already applied; expected isolated rollback audit');
 await q('begin');tx=true;await q("set local lock_timeout='5s'; set local statement_timeout='30s'");
 // Prevent any external side effect, including existing push. This is a
 // transaction-scoped test-only trigger change to staging, never production.
 await q('alter table public.admin_notifications disable trigger admin_notifications_push');
 await q(ddl);
 assert.equal((await one('select count(*)::int n from private.subadmin_welcome_emails')).n,0);pass('Migration runs against actual staging schema without historical backfill');
 const city='ahmedabad';
 const other=(await one("select slug from public.cities where is_live and slug<>$1 order by slug limit 1",[city])).slug;
 const disabled=await fixture(0),a=await fixture(1),b=await fixture(2),c=await fixture(3),noEmail=await fixture(4,`qa-welcome-${tag}-phone@wa.meetra.invalid`);
 await apply(disabled.email,city);
 assert.equal((await notes(disabled)).length,1);assert.equal((await jobs(disabled))[0].state,'disabled');assert.equal((await claim()).length,0);
 pass('Welcome notification immediately exists even when mail sender disabled');
 await q("insert into private.app_settings(key,value) values('subadmin_welcome_email_enabled','true') on conflict(key) do update set value=excluded.value");
 await apply(a.email,city);
 const n=(await notes(a))[0];assert(n.title.includes('Congratulations'));assert(n.body.includes('Minglos Team has made you a Sub Admin'));assert.equal(n.link,'/admin/');
 assert.equal((await jobs(a))[0].state,'pending');
 await rejected(()=>apply(a.email,city),/already a sub-admin/);
 assert.equal((await notes(a)).length,1);assert.equal((await jobs(a)).length,1);
 pass('Actual assignment enqueues exactly one welcome and one email; duplicate add blocked');
 assert.equal((await asMember(a,()=>q("select id from public.admin_notifications where kind='subadmin_assigned'"))).length,1);
 assert.equal((await asMember(b,()=>q("select id from public.admin_notifications where kind='subadmin_assigned' and user_id=$1",[a.id]))).length,0);
 const read=await asMember(a,async()=>{await q('select public.admin_notifications_mark_read(array[$1::bigint])',[n.id]);return one('select read_at from public.admin_notifications where id=$1',[n.id])});
 assert(read.read_at);pass('Own alert readable and markable before MFA; foreign member cannot read');
 await asMember(b,()=>q('select * from public.claim_subadmin_welcome_emails()'),true);
 await asMember(b,()=>q('select * from private.subadmin_welcome_emails'),true);
 await asMember(b,()=>q("select private.apply_team('add_sub_admin',jsonb_build_object('email',$1::text,'city',$2::text))",[b.email,city]),true);
 pass('Member cannot invoke service queue, read private ledger or assign roles');
 const batch=await claim();assert.equal(batch.length,1);assert.equal(batch[0].recipient,a.email);assert.equal(batch[0].kind,'assigned');assert.equal(await current(batch[0]),true);
 assert.equal((await claim()).length,0);
 assert.equal(await finish({...batch[0],token:crypto.randomUUID()},'accepted'),false);
 assert.equal(await finish(batch[0],'accepted'),true);
 assert.equal(await finish(batch[0],'accepted'),false);
 pass('Service claim resolves verified auth email, token and duplicate-send guards');
 await apply(a.email,other);assert.equal((await notes(a)).length,2);assert.equal((await jobs(a)).length,2);
 let next=(await claim())[0];assert.equal(next.recipient,a.email);await finish(next,'ambiguous');assert.equal((await claim()).length,0);
 pass('Additional city gets its own welcome; ambiguous send is not retried');
 await apply(b.email,city);next=(await claim())[0];assert.equal(next.recipient,b.email);
 await apply(b.email,city,'remove_sub_admin',b.id);
 assert.equal(await current(next),false);assert.equal(await finish(next,'accepted'),false);
 assert.equal((await jobs(b))[0].state,'uncertain');
 pass('Permission revocation invalidates a claimed send');
 await apply(noEmail.email,city);assert.equal((await notes(noEmail)).length,1);assert.equal((await jobs(noEmail))[0].state,'skipped');
 pass('WhatsApp placeholder email never receives external mail');
 let invite=`qa-welcome-${tag}-invite@example.invalid`;
 await apply(invite,city);await apply(invite,city);
 assert.equal((await q('select * from private.subadmin_welcome_emails where invite_email=$1',[invite])).length,1);
 let pending=(await claim())[0];assert.equal(pending.kind,'invite');assert.equal(pending.recipient,invite);assert.equal(await current(pending),true);
 await finish(pending,'accepted');
 let newcomer=await fixture(5,invite);await q('select private.claim_sub_admin_invites($1)',[newcomer.authId]);
 assert.equal((await notes(newcomer)).length,1);assert.equal((await jobs(newcomer)).length,1);assert.equal((await jobs(newcomer))[0].state,'sent');
 assert.equal((await claim()).length,0);
 pass('Unregistered invite sends once; first verified login creates notification, not duplicate mail');
 invite=`qa-welcome-${tag}-fast@example.invalid`;await apply(invite,city);
 newcomer=await fixture(6,invite);await q('select private.claim_sub_admin_invites($1)',[newcomer.authId]);
 pending=(await claim())[0];assert.equal(pending.kind,'assigned');assert.equal(pending.recipient,invite);assert.equal(await current(pending),true);await finish(pending,'accepted');
 pass('Fast invite claim upgrades unsent invitation to congratulations message');
 invite=`qa-welcome-${tag}-cancel@example.invalid`;await apply(invite,city);await apply(invite,city,'remove_sub_admin');
 assert.equal((await claim()).length,0);
 pass('Cancelled invitation suppresses unsent mail');
 await apply(c.email,city);pending=(await claim())[0];assert.equal(await current(pending),true);
 await finish(pending,'unconfigured');assert.equal((await jobs(c))[0].state,'pending');assert.equal((await claim()).length,0);
 await q("update private.subadmin_welcome_emails set next_attempt_at=now(),created_at=now()-interval '2 days' where user_id=$1",[c.id]);assert.equal((await claim()).length,0);
 assert.equal((await jobs(c))[0].state,'skipped');pass('Safe pre-send failures retry later; expired mail skipped');
 await q('rollback');tx=false;
 assert.equal((await one("select to_regclass('private.subadmin_welcome_emails') m")).m,null);
 pass('All synthetic records, settings, role assignments, and test migration rolled back');
 console.log('AUDIT SUMMARY '+JSON.stringify({PASS:count,FAIL:0}));
}catch(e){console.error('FAIL | '+String(e.message).replaceAll(password,'[redacted]').slice(0,300));process.exitCode=1}
finally{if(tx)await q('rollback').catch(()=>{});await db.end().catch(()=>{})}
