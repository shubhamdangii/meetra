// Mandatory additional, runner-local only. The original synthetic + separate
// PG race suite runs first, unchanged. Fresh GoTrue tables and PostgREST use
// the same isolated database as the exact financial drafts, never live data.
import assert from 'node:assert/strict';
import {randomBytes,createHmac} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {GoTrueClient} from '@supabase/auth-js';

const authURL='http://127.0.0.1:55999', restURL='http://127.0.0.1:55300';
const dbAddress='127.0.0.1:55432/bollytech_disposable_qa';
const authContainer='bollytech-qa-auth', restContainer='bollytech-qa-rest';
const secret=()=>randomBytes(32).toString('hex');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function docker(args,env={}){
  // Environment variables are passed by name, never as logged argument values.
  execFileSync('docker',args,{env:{...process.env,...env},stdio:'ignore',timeout:180000});
}
function start(name,image,env){
  docker(['run','-d','--name',name,'--network','host',...Object.keys(env).flatMap(k=>['-e',k]),image],env);
}
async function ready(url,name){
  for(let i=0;i<90;i++){
    try{if((await fetch(url,{signal:AbortSignal.timeout(1500),redirect:'error'})).ok)return;}catch{}
    await delay(1000);
  }
  throw new Error(name+' did not become healthy on loopback');
}
function decode(token){
  assert.equal(typeof token,'string','Expected issued access token');
  const parts=token.split('.');
  assert.equal(parts.length,3);
  return JSON.parse(Buffer.from(parts[1],'base64url').toString());
}
function ok(result,label){
  if(result.error)throw new Error(label+' failed (status '+(result.error.status??'unknown')+', code '+(result.error.code??'unknown')+')');
  return result.data;
}
function totp(base32){
  // RFC 6238 SHA-1, 30s/6 digits, using only a newly generated disposable factor.
  let bits=0,value=0;const bytes=[];
  for(const ch of base32.replace(/=+$/,'').toUpperCase()){
    const n='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch);
    assert(n>=0,'Unexpected TOTP encoding');
    value=(value<<5)|n;bits+=5;
    if(bits>=8){bits-=8;bytes.push((value>>bits)&255);}
  }
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const digest=createHmac('sha1',Buffer.from(bytes)).update(counter).digest(), offset=digest.at(-1)&15;
  return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
async function localFetch(input,options){
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  assert.equal(url.origin,authURL,'Auth client must never leave disposable loopback');
  return fetch(input,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
}
async function signup(label){
  const auth=new GoTrueClient({url:authURL,autoRefreshToken:false,persistSession:false,detectSessionInUrl:false,fetch:localFetch});
  const email='bollytech-'+label+'-'+randomBytes(6).toString('hex')+'@example.invalid';
  // GoTrue v2.199.0 returns validation_failed for passwords >72 bytes.
  // Keep 192 random bits without exceeding its bcrypt input limit.
  const password='Local-only-'+randomBytes(24).toString('hex');
  assert(Buffer.byteLength(password,'utf8')<=72,'Disposable signup password must fit GoTrue bcrypt limit');
  const data=ok(await auth.signUp({email,password}),'Local signup');
  assert(data.user&&data.session,'Local autoconfirm must return a session without mail');
  const token=data.session.access_token,claims=decode(token);
  assert(claims.sub===data.user.id&&claims.aal==='aal1'&&claims.role==='authenticated','Expected actual signed initial AAL1 session');
  assert(data.user.email_confirmed_at,'Local auto-confirmed email');
  return {auth,email,id:data.user.id,aal1:token};
}
async function elevate(account){
  const e=ok(await account.auth.mfa.enroll({factorType:'totp',friendlyName:'Disposable gate'}),'TOTP enroll');
  assert.equal(e.type,'totp');
  assert(e.totp?.secret);
  const c=ok(await account.auth.mfa.challenge({factorId:e.id}),'TOTP challenge');
  // Avoid rolling the 30-second code between local challenge and verification.
  if(Date.now()%30000>27000)await delay(3100);
  const verified=ok(await account.auth.mfa.verify({factorId:e.id,challengeId:c.id,code:totp(e.totp.secret)}),'Actual TOTP verification');
  const token=verified.access_token,claims=decode(token);
  assert(claims.sub===account.id&&claims.role==='authenticated'&&claims.aal==='aal2','GoTrue must issue AAL2 after successful TOTP');
  assert(claims.amr?.some(m=>m.method==='totp'&&Number.isInteger(m.timestamp)),'Expected issuer TOTP AMR');
  assert.equal(claims.session_id,decode(account.aal1).session_id,'Original session promoted');
  return {...account,aal2:token,claims,factorId:e.id};
}
async function rpc(token,name,args={},expected=null){
  const res=await fetch(restURL+'/rpc/'+name,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(15000)});
  const result=await res.json();
  if(expected==='invalid-signature'){
    assert.equal(res.status,401,'PostgREST must reject a corrupted JWT before SQL');
  }else if(expected){
    assert.equal(res.ok,false,name+' must refuse this role/session');
    assert.equal(result.code,expected,name+' SQLSTATE');
  }else if(!res.ok){throw new Error(name+' failed (HTTP '+res.status+', SQLSTATE '+result.code+')');}
  return result;
}
const deny=(token,name,args={})=>rpc(token,name,args,'42501');
const changedSignature=token=>{const p=token.split('.');p[2]=(p[2][0]==='A'?'B':'A')+p[2].slice(1);return p.join('.');};

export async function verifyIssuedAuth({db,sql,guestId,bookingId,cityId,otherCityId,mainId}){
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.BOLLYTECH_DISPOSABLE_PG,'1');
  assert.equal(process.env.BOLLYTECH_ISSUED_AUTH_QA,'1');
  const {rows:[identity]}=await sql("select current_database() db,current_user owner,to_regclass('auth.sessions') is not null synthetic");
  assert(identity.db==='bollytech_disposable_qa'&&identity.owner==='postgres'&&identity.synthetic,'Refuse any nonfixture database');
  assert.equal((await sql("select count(*)::int n from private.bollytech_cancellation_reviews where request_id=$1",[bookingId])).rows[0].n,1);
  const jwtSecret=secret(),authPassword=secret(),restPassword=secret();
  try{
    // Keep the prior synthetic auth rows for evidence; all later REST requests
    // use a fresh connection, actual auth.users/factors/sessions and claim readers.
    await db.exec(`
      alter schema auth rename to fixture_auth_synthetic;
      create role supabase_auth_admin login noinherit createrole password '${authPassword}';
      create schema auth authorization supabase_auth_admin;
      grant create on database bollytech_disposable_qa to supabase_auth_admin;
      create schema if not exists extensions;
      create extension if not exists pgcrypto with schema extensions;
      create extension if not exists "uuid-ossp" with schema extensions;
      grant usage on schema extensions to supabase_auth_admin;
      alter role supabase_auth_admin set search_path=auth,public,extensions;
      create role authenticator login noinherit password '${restPassword}';
      grant anon,authenticated to authenticator;
      create table private.admin_security_events(auth_id uuid,session_id uuid,action text);
    `);
    start(authContainer,'supabase/gotrue:v2.199.0',{
      GOTRUE_API_HOST:'127.0.0.1',GOTRUE_API_PORT:'55999',API_EXTERNAL_URL:authURL,GOTRUE_SITE_URL:authURL,
      GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_NAMESPACE:'auth',
      GOTRUE_DB_DATABASE_URL:'postgres://supabase_auth_admin:'+authPassword+'@'+dbAddress+'?sslmode=disable',
      GOTRUE_JWT_SECRET:jwtSecret,GOTRUE_JWT_AUD:'authenticated',GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',
      GOTRUE_JWT_ISSUER:authURL,GOTRUE_JWT_EXP:'3600',GOTRUE_JWT_ADMIN_ROLES:'service_role',
      GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_EXTERNAL_PHONE_ENABLED:'false',
      GOTRUE_DISABLE_SIGNUP:'false',GOTRUE_MAILER_AUTOCONFIRM:'true',GOTRUE_MFA_TOTP_ENROLL_ENABLED:'true',
      GOTRUE_MFA_TOTP_VERIFY_ENABLED:'true',GOTRUE_SMTP_HOST:'127.0.0.1',GOTRUE_SMTP_PORT:'1',
      GOTRUE_SMTP_ADMIN_EMAIL:'noreply@example.invalid'
    });
    await ready(authURL+'/health','GoTrue');
    // Actual schema migrated by the running Auth service, not a fake factor table.
    assert.equal((await sql("select to_regclass('auth.mfa_factors') is not null and to_regclass('auth.sessions') is not null present")).rows[0].present,true);
    await db.exec(await readFile(new URL('./bollytech-issued-auth-functions.sql',import.meta.url),'utf8'));
    start(restContainer,'postgrest/postgrest:v14.18',{
      PGRST_DB_URI:'postgres://authenticator:'+restPassword+'@'+dbAddress+'?sslmode=disable',
      PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:jwtSecret,PGRST_JWT_AUD:'authenticated',
      PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:'55300',PGRST_ADMIN_SERVER_HOST:'127.0.0.1',PGRST_ADMIN_SERVER_PORT:'55301'
    });
    await ready('http://127.0.0.1:55301/ready','PostgREST');
    const [guest,city,other,main]=await Promise.all(['guest','city','wrong-city','main'].map(signup));
    for(const [account,member] of [[guest,guestId],[city,cityId],[other,otherCityId],[main,mainId]]){
      assert.equal((await sql("update public.users set auth_id=$1 where id=$2 returning id",[account.id,member])).rows.length,1);
    }
    await sql("insert into public.main_admin_emails(email) values($1)",[main.email]);
    await sql("insert into private.admin_identity_bindings(auth_id,email) values($1,$2)",[main.id,main.email]);
    const view={p_id:bookingId,p_action:'read'},confirm={p_id:bookingId,p_action:'confirm_closed',p_paise:99900,
      p_reference:'AUTHQACREDIT99',p_actual_credit_at:(await sql("select clock_timestamp()::text t")).rows[0].t};
    assert((await rpc(guest.aal1,'my_bollytech_closed_attempts')).includes(bookingId),'Real guest sees own closed attempt');
    assert(!(await rpc(other.aal1,'my_bollytech_closed_attempts')).includes(bookingId),'Other account must not see owner history');
    assert.equal((await rpc(guest.aal1,'manual_seat_payment',view)).state,'refund_review');
    await deny(other.aal1,'manual_seat_payment',view);
    await deny(guest.aal1,'bollytech_staff_reconcile',confirm);
    await deny(city.aal1,'bollytech_staff_reconcile',confirm);
    await deny(city.aal1,'admin_security_unlock');
    await rpc(changedSignature(city.aal1),'bollytech_staff_reconcile',confirm,'invalid-signature');
    // GoTrue signs actual TOTP AAL2 sessions. The app DB gate is still locked.
    const [c,o,m]=await Promise.all([city,other,main].map(elevate));
    for(const staff of [c,o,m]){
      const {rows:[factor]}=await sql(`select s.factor_id, s.aal::text aal, f.status::text status, f.factor_type::text factor_type
        from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id
        where s.id=$1 and s.user_id=$2 and f.user_id=$2`,[staff.claims.session_id,staff.id]);
      assert(factor&&factor.factor_id===staff.factorId&&factor.aal==='aal2'&&factor.status==='verified'&&factor.factor_type==='totp',
        'Actual GoTrue session must have a verified TOTP factor');
      await deny(staff.aal2,'bollytech_staff_reconcile',confirm);
      assert.equal(await rpc(staff.aal2,'admin_security_unlock'),true);
      const {rows:[grant]}=await sql("select auth_id,revoked_at,verified_at from private.admin_security_sessions where session_id=$1",[staff.claims.session_id]);
      assert(grant&&grant.auth_id===staff.id&&grant.revoked_at===null&&grant.verified_at,'Actual app unlock bound to issued session');
    }
    await deny(o.aal2,'bollytech_staff_reconcile',confirm);
    await deny(c.aal1,'bollytech_staff_reconcile',confirm);
    const verified=await rpc(c.aal2,'bollytech_staff_reconcile',confirm);
    assert.equal(verified.state,'refund_due');assert.equal(verified.refund_paise,99900);
    assert.equal((await rpc(guest.aal1,'manual_seat_payment',view)).refund_paise,99900);
    assert.equal(await rpc(guest.aal1,'my_door_token',{p_id:bookingId}),null);
    const refund={p_id:bookingId,p_action:'record_refund',p_paise:99900,p_reference:'AUTHQARETURN99'};
    assert.equal(await rpc(c.aal2,'admin_security_revoke',{p_session_id:c.claims.session_id}),true);
    await deny(c.aal2,'bollytech_staff_reconcile',refund);
    await deny(c.aal2,'admin_security_unlock');
    await deny(o.aal2,'bollytech_staff_reconcile',refund);
    await deny(m.aal1,'bollytech_staff_reconcile',refund);
    assert.equal((await rpc(m.aal2,'bollytech_staff_reconcile',refund)).state,'refunded');
    const {rows:[ledger]}=await sql(`select r.recorded_by credit_by,f.recorded_by refund_by,r.amount credit,f.amount refund
      from private.manual_booking_receipts r join private.manual_seat_refunds f using(request_id) where r.request_id=$1`,[bookingId]);
    assert(ledger.credit_by===c.id&&ledger.refund_by===m.id&&ledger.credit===99900&&ledger.refund===99900,'Exact values and actual issued staff identities');
    const memberView=await rpc(guest.aal1,'manual_seat_payment',view);
    assert.equal(memberView.state,'refunded');assert.equal(memberView.refund_paise,99900);
    assert(!JSON.stringify(memberView).includes('AUTHQACREDIT99')&&!JSON.stringify(memberView).includes('AUTHQARETURN99'),'Owner never receives bank references');
    assert.equal(await rpc(guest.aal1,'my_door_token',{p_id:bookingId}),null);
    console.log('PASS issued Auth/PostgREST: real local AAL1 / TOTP AAL2 / app unlock and revoke, corrupted signature rejected, owner/city/wrong-city/main scopes, exact closed credit and refund ledger, no pass');
  }finally{
    // No raw JWT, password, or TOTP secret is logged. Runner service DB is destroyed.
    for(const name of [restContainer,authContainer]){try{docker(['rm','-f',name]);}catch{}}
  }
}
