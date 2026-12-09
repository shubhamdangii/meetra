// Real disposable Supabase Auth HTTP regression. Refuses non-loopback service URLs.
const {createClient}=require('@supabase/supabase-js');
const {Client}=require('pg');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const api=process.env.API_URL,db=process.env.DB_URL,anon=process.env.ANON_KEY||process.env.PUBLISHABLE_KEY,service=process.env.SERVICE_ROLE_KEY||process.env.SECRET_KEY;
for(const u of [api,db])assert.ok(u&&['localhost','127.0.0.1','::1'].includes(new URL(u).hostname),'Only a disposable local test stack is allowed');
assert.ok(anon&&service,'Missing local test credentials');
const migration=n=>fs.readFileSync(path.resolve(__dirname,'../../../supabase/migrations',n),'utf8');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const owner=createClient(api,service,opts);
const create=()=>createClient(api,anon,opts);
const pg=new Client({connectionString:db});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function totp(secret){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let value=0,bits=0;const a=[];
 for(const ch of secret.toUpperCase().replace(/=+$/,'')){value=(value<<5)|alphabet.indexOf(ch);bits+=5;if(bits>=8){bits-=8;a.push((value>>>bits)&255);}}
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const hash=crypto.createHmac('sha1',Buffer.from(a)).update(counter).digest(),off=hash[hash.length-1]&15;
 return String((hash.readUInt32BE(off)&0x7fffffff)%1e6).padStart(6,'0');
}
function ok(r,label){if(r.error)throw Error(label+': '+r.error.message);return r.data}
async function verify(c,f){return ok(await c.auth.mfa.challengeAndVerify({factorId:f.id,code:totp(f.totp.secret)}),'verify')}
async function token(c){return ok(await c.auth.getSession(),'session').session.access_token;}
async function raw(c,url,method='POST',body={}){return fetch(api+'/auth/v1'+url,{method,headers:{apikey:anon,Authorization:'Bearer '+await token(c),'content-type':'application/json'},...(method==='DELETE'?{}:{body:JSON.stringify(body)})});}
async function rejected(r,label){assert.ok(r.error,label+' must reject');}
async function enroll(c,name){return ok(await c.auth.mfa.enroll({factorType:'totp',friendlyName:name}),'enroll');}
async function rpc(c,name,params={}){return ok(await c.rpc(name,params),name);}
(async()=>{
 await pg.connect();
 await pg.query(`
 create schema if not exists private;
 create table public.users(id uuid primary key,auth_id uuid,is_banned bool default false);
 create table public.main_admin_emails(email text primary key);
 create table public.city_admins(user_id uuid,city_slug text);
 create table public.cities(slug text);
 create table public.sub_admin_invites(email text);
 create table public.admin_notifications(user_id uuid,kind text,title text,body text,link text);
 create table public.admin_requests(id bigint,entity text,action text,target_id bigint,new_value jsonb);
 create table public.custom_plans(id bigint);
 create table public.host_profiles(id bigint);
 create table public.payments(id bigint);
 create table public.refunds(id bigint);
 create function private.current_user_id() returns uuid language sql as $$ select auth.uid() $$;
 create function private.claim_sub_admin_invites(uuid) returns void language plpgsql as $$ begin return; end $$;
 `);
 const password=crypto.randomBytes(24).toString('hex'), users=[];
 for(let i=0;i<3;i++){
  const email='mfa-fixture-'+i+'@example.test';
  const user=ok(await owner.auth.admin.createUser({email,password,email_confirm:true}),'create disposable user').user;
  await pg.query('insert into public.users values($1,$1,false)',[user.id]);
  if(i<2)await pg.query('insert into public.main_admin_emails values($1)',[email]);
  const client=create();ok(await client.auth.signInWithPassword({email,password}),'sign in');
  users.push({email,id:user.id,client});
 }
 await pg.query(migration('20261209000000_admin_security_v2_prepare.sql'));await pg.query("notify pgrst,'reload schema'");await pause(2000);
 for(const u of users.slice(0,2)){u.primary=await enroll(u.client,'Primary device');await verify(u.client,u.primary);await rpc(u.client,'admin_security_unlock');}
 await pg.query(migration('20261209010000_admin_security_v2_enforce.sql'));
 await pg.query(migration('20261209130000_admin_backup_authenticator.sql'));await pg.query("notify pgrst,'reload schema'");await pause(2000);
 const [a,b,member]=users;
 const status=await rpc(a.client,'admin_security_status');assert.equal(status[0].unlocked,true);assert.equal(status[0].enforced,true);
 // AAL1 direct native Auth enroll and project RPC denied; no UI condition involved.
 const passwordOnly=create();ok(await passwordOnly.auth.signInWithPassword({email:a.email,password}),'password only');
 assert.equal((await raw(passwordOnly,'/factors','POST',{factor_type:'totp',friendly_name:'AAL1 attack'})).ok,false);
 await rejected(await passwordOnly.rpc('admin_mfa_begin',{p_operation:'add'}),'AAL1 begin');
 await rejected(await member.client.rpc('admin_mfa_begin',{p_operation:'add'}),'member begin');
 // Native AAL2 enrollment can make an unverified factor but direct verification must fail.
 const shadow=await enroll(a.client,'Unauthorized candidate');
 const challenge=ok(await a.client.auth.mfa.challenge({factorId:shadow.id}),'raw challenge');
 assert.equal((await raw(a.client,'/factors/'+shadow.id+'/verify','POST',{challenge_id:challenge.id,code:totp(shadow.totp.secret)})).ok,false);
 ok(await a.client.auth.mfa.unenroll({factorId:shadow.id}),'discard unverified candidate');
 assert.equal((await raw(a.client,'/factors/'+a.primary.id,'DELETE')).ok,false);
 await rpc(a.client,'admin_mfa_begin',{p_operation:'add'});
 await pause(1200);await verify(a.client,a.primary);await rpc(a.client,'admin_security_unlock');
 const backup=await enroll(a.client,'Backup device');
 await rpc(a.client,'admin_mfa_authorize',{p_operation:'add',p_factor_id:backup.id});
 await verify(a.client,backup);await rpc(a.client,'admin_security_unlock');
 let factors=ok(await a.client.auth.mfa.listFactors(),'list').totp;
 assert.equal(factors.filter(f=>f.status==='verified').length,2);
 // Authenticate via a fresh password session with the backup.
 const alternate=create();ok(await alternate.auth.signInWithPassword({email:a.email,password}),'login with backup');
 await verify(alternate,backup);await rpc(alternate,'admin_security_unlock');
 assert.equal((await rpc(alternate,'admin_security_status'))[0].unlocked,true);
 assert.equal((await raw(alternate,'/factors/'+a.primary.id,'DELETE')).ok,false);
 // A third candidate cannot receive authorization even if native enrollment permits it.
 await rpc(alternate,'admin_mfa_begin',{p_operation:'add'});await pause(1200);await verify(alternate,backup);await rpc(alternate,'admin_security_unlock');
 const third=await alternate.auth.mfa.enroll({factorType:'totp',friendlyName:'Third device'});
 if(!third.error){await rejected(await alternate.rpc('admin_mfa_authorize',{p_operation:'add',p_factor_id:third.data.id}),'third verified device');ok(await alternate.auth.mfa.unenroll({factorId:third.data.id}),'discard third');}
 // Explicitly authorize removing the primary using the backup device.
 await rpc(alternate,'admin_mfa_begin',{p_operation:'remove'});await pause(1200);await verify(alternate,backup);await rpc(alternate,'admin_security_unlock');
 await rpc(alternate,'admin_mfa_authorize',{p_operation:'remove',p_factor_id:a.primary.id});
 ok(await alternate.auth.mfa.unenroll({factorId:a.primary.id}),'remove primary');
 const rows=(await pg.query("select status from auth.mfa_factors where user_id=$1 and factor_type='totp' and status='verified'",[a.id])).rows;assert.equal(rows.length,1);
 assert.equal((await pg.query('select enforced from private.admin_security_config')).rows[0].enforced,true);
 // Owner-only recovery: no routine last-factor bypass. Other admin remains intact.
 assert.equal((await owner.auth.admin.mfa.deleteFactor({userId:a.id,id:backup.id})).error!==null,true);
 await pg.query('select private.admin_mfa_emergency_recovery($1)',[a.id]);
 ok(await owner.auth.admin.mfa.deleteFactor({userId:a.id,id:backup.id}),'owner-authorized recovery');
 const recovered=create();ok(await recovered.auth.signInWithPassword({email:a.email,password}),'recovery login');const newFactor=await enroll(recovered,'Recovered factor');await verify(recovered,newFactor);await rpc(recovered,'admin_security_unlock');
 assert.equal((await rpc(recovered,'admin_security_status'))[0].unlocked,true);
 assert.equal((await pg.query("select count(*)::int n from auth.mfa_factors where user_id=$1 and status='verified'",[b.id])).rows[0].n,1);
 const mf=await enroll(member.client,'Member device');await verify(member.client,mf);
 console.log('PASS real local GoTrue HTTP: direct API denials, legitimate second-factor login, removal, owner recovery, other users unchanged');
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>pg.end());
