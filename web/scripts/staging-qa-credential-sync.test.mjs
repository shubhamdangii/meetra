import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sync,passwordSuitable,approvedContext} from './staging-qa-credential-sync.mjs';
const strong='SYNTHETIC-Only-Password-42!';
const emails=['qa-a','qa-h','qa-s','qa-u'].map(e=>e+'@example.invalid');
const good={staging:true,total:4,expected:4,email_on:false,whatsapp_on:false,sub_email_on:false};
function fixture({guard=good,matches=[true,false,true,false],ready=true,mfaChange=false,failUpdate=false,wrongCount=false}={}){
 let state=emails.map((email,i)=>({email,account_id:'fake-'+i,ready,bcrypt:true,matches:matches[i],factors:0}));
 const calls=[];
 const db={query:async(sql,params=[])=>{
  calls.push({sql,params});
  if(sql.startsWith('select to_regclass'))return {rows:[guard]};
  if(sql.startsWith('select u.email'))return {rows:state.map(x=>({...x}))};
  if(sql.startsWith('update auth.users')){
   if(failUpdate)throw Error(strong);
   const scopes=params[1];
   state=state.map(r=>scopes.includes(r.email)?{...r,matches:true,factors:mfaChange?1:r.factors}:r);
   return {rows:(wrongCount?scopes.slice(1):scopes).map(email=>({email}))};
  }
  return {rows:[]};
 }};
 const logs=[];
 return {db,calls,logs,run:pw=>sync(db,pw,s=>logs.push(s))};
}
test('requires exact isolated CI context and explicit one-time mode',()=>{
 const env={STAGING_SUPABASE_URL:'https://xzpujadspyhrtassekkd.supabase.co',GITHUB_REPOSITORY:'shubhamdangii/meetra-staging',GITHUB_REF_NAME:'qa/akash-login-diagnostics-20261230',STAGING_QA_SYNC_APPROVAL:'sync-four-existing-ci',STAGING_DB_PASSWORD:'dummy',STAGING_QA_PASSWORD:strong};
 assert.equal(approvedContext(env,['--sync-existing-ci']),true);
 for(const key of Object.keys(env))assert.equal(approvedContext({...env,[key]:''},['--sync-existing-ci']),false);
 assert.equal(approvedContext(env,[]),false);
 assert.equal(approvedContext({...env,GITHUB_REF_NAME:'main'},['--sync-existing-ci']),false);
});
test('does not weaken an account password or truncate bcrypt input',()=>{
 assert.equal(passwordSuitable(strong),true);
 assert.equal(passwordSuitable('short123!'),false);
 assert.equal(passwordSuitable('a'.repeat(75)),false);
 assert.equal(passwordSuitable('AB CD 1234!longer'),false);
});
test('synchronize only mismatches, retain existing CI secret, verify and commit',async()=>{
 const f=fixture();
 assert.deepEqual(await f.run(strong),{ok:true,synchronized:2});
 const updates=f.calls.filter(x=>x.sql.startsWith('update auth.users'));
 assert.equal(updates.length,1);
 assert.deepEqual(updates[0].params[1],[emails[1],emails[3]]);
 assert.ok(updates[0].sql.includes('where email=any'));
 assert.ok(f.calls.some(r=>r.sql.startsWith('lock table auth.users')));
 assert.equal(f.calls.at(-1).sql,'commit');
 assert.ok(!f.logs.join(' ').includes(strong));
});
test('all match: no update',async()=>{
 const f=fixture({matches:[true,true,true,true]});
 assert.deepEqual(await f.run(strong),{ok:true,synchronized:0});
 assert.ok(!f.calls.some(x=>x.sql.startsWith('update auth.users')));
});
test('wrong staging account set, enabled channel or weak secret fails closed',async()=>{
 for(const opt of [{guard:{...good,total:5}},{guard:{...good,email_on:true}},{ready:false}]){
  const f=fixture(opt);assert.equal((await f.run(strong)).ok,false);
  assert.ok(!f.calls.some(x=>x.sql.startsWith('update auth.users')));
  assert.equal(f.calls.at(-1).sql,'rollback');
 }
 const f=fixture();assert.equal((await f.run('weak')).ok,false);
 assert.ok(!f.calls.some(x=>x.sql.startsWith('update auth.users')));
});
test('rollback on unexpected update count, raw DB exception, or MFA/identity change',async()=>{
 for(const opt of [{wrongCount:true},{failUpdate:true},{mfaChange:true}]){
  const f=fixture(opt);assert.equal((await f.run(strong)).ok,false);
  assert.equal(f.calls.at(-1).sql,'rollback');
  assert.ok(!f.logs.join(' ').includes(strong));
 }
});
