// One-time, owner-approved synchronization of four synthetic staging accounts.
// Never log credential values, password hashes, query parameters, or raw errors.
// The repo's synthetic staging seed already uses pgcrypto bcrypt in auth.users.
import pg from 'pg';
import {pathToFileURL} from 'node:url';
const ref='xzpujadspyhrtassekkd';
const origin='https://'+ref+'.supabase.co';
const emails=['qa-a@example.invalid','qa-h@example.invalid','qa-s@example.invalid','qa-u@example.invalid'];
const branch='qa/akash-login-diagnostics-20261230';
const guardSql=`select to_regclass('staging_provisioning.applied') is not null as staging,
 (select count(*)::int from auth.users) as total,
 (select count(*)::int from auth.users where email=any($1::text[])) as expected,
 private.host_promotion_channel_on('email') as email_on,
 private.host_promotion_channel_on('whatsapp') as whatsapp_on,
 private.subadmin_email_on() as sub_email_on`;
// Select account identity readiness and boolean password comparison only.
const statusSql=`select u.email, u.id::text as account_id,
  (u.role='authenticated' and u.aud='authenticated' and
   u.email_confirmed_at is not null and u.deleted_at is null and
   (u.banned_until is null or u.banned_until < now()) and
   coalesce(u.raw_app_meta_data->'providers' ? 'email',false) and
   (select count(*) from auth.identities i where i.user_id=u.id and i.provider='email')=1 and
   (select count(*) from public.users p where p.auth_id=u.id)=1) as ready,
  coalesce(u.encrypted_password ~ '^\\$2[aby]\\$[0-9]{2}\\$[./A-Za-z0-9]{53}$',false) as bcrypt,
  case when u.encrypted_password ~ '^\\$2[aby]\\$[0-9]{2}\\$[./A-Za-z0-9]{53}$'
    then extensions.crypt($1,u.encrypted_password)=u.encrypted_password else false end as matches,
  (select count(*)::int from auth.mfa_factors m where m.user_id=u.id) as factors
  from auth.users u where u.email=any($2::text[]) order by u.email`;
const updateSql=`update auth.users set encrypted_password=extensions.crypt($1,extensions.gen_salt('bf',12)), updated_at=now()
 where email=any($2::text[]) and encrypted_password is not null and extensions.crypt($1,encrypted_password)<>encrypted_password
 returning email`;
class Blocked extends Error {}
function requireGuard(ok,label){if(!ok)throw new Blocked(label);}
export function passwordSuitable(pw){
 const bytes=Buffer.byteLength(pw||'');
 const classes=[/[a-z]/,/[A-Z]/,/[0-9]/,/[^A-Za-z0-9]/].filter(r=>r.test(pw||'')).length;
 return bytes<=72 && !/[\s\x00-\x1f\x7f]/.test(pw||'') && ((bytes>=16&&classes===4)||(bytes>=24&&classes>=3));
}
export function approvedContext(env,argv){
 return env.STAGING_SUPABASE_URL===origin && env.GITHUB_REPOSITORY==='shubhamdangii/meetra-staging' &&
   env.GITHUB_REF_NAME===branch && env.STAGING_QA_SYNC_APPROVAL==='sync-four-existing-ci' &&
   argv.includes('--sync-existing-ci') && !!env.STAGING_DB_PASSWORD && !!env.STAGING_QA_PASSWORD;
}
const identitySet=rows=>rows.map(r=>({email:r.email,account_id:r.account_id,ready:r.ready,bcrypt:r.bcrypt,factors:r.factors}));
function validateRows(rows){
 requireGuard(rows.length===4&&rows.every((r,i)=>r.email===emails[i]),'unexpected_account_set');
 requireGuard(rows.every(r=>r.ready===true&&r.bcrypt===true),'account_identity_or_hash_guard');
}
export async function sync(db,pw,emit=console.log) {
 let phase='transaction',committed=false;
 try{
  await db.query('begin');
  // Do not log bound password parameters even if the server normally logs queries.
  await db.query("set local log_parameter_max_length=0");
  await db.query("set local log_parameter_max_length_on_error=0");
  await db.query("set local statement_timeout='45s'");
  await db.query("set local lock_timeout='10s'");
  phase='isolation_guard';
  // Exact synthetic four-account project, with channels disabled.
  const g=(await db.query(guardSql,[emails])).rows[0];
  requireGuard(g?.staging===true&&g.total===4&&g.expected===4&&g.email_on===false&&g.whatsapp_on===false&&g.sub_email_on===false,'not_isolated_staging');
  // Prevent concurrent account additions/changes between the guard and password update.
  await db.query('lock table auth.users in share row exclusive mode');
  const guarded=(await db.query(guardSql,[emails])).rows[0];
  requireGuard(guarded?.staging===true&&guarded.total===4&&guarded.expected===4&&guarded.email_on===false&&guarded.whatsapp_on===false&&guarded.sub_email_on===false,'isolation_changed');
  phase='verify';
  const before=(await db.query(statusSql,[pw,emails])).rows;
  validateRows(before);
  const mismatches=before.filter(r=>r.matches!==true);
  for(let i=0;i<before.length;i++)emit('VERIFY | '+({ 'qa-a@example.invalid':'admin','qa-s@example.invalid':'subadmin','qa-h@example.invalid':'host','qa-u@example.invalid':'user' }[before[i].email])+' | '+(before[i].matches?'MATCH':'MISMATCH'));
  if(mismatches.length){
   requireGuard(passwordSuitable(pw),'existing_ci_password_not_suitable_for_reset');
   phase='sync_scoped';
   const changed=(await db.query(updateSql,[pw,mismatches.map(r=>r.email)])).rows;
   requireGuard(changed.length===mismatches.length&&changed.every(r=>mismatches.some(m=>m.email===r.email)),'unexpected_update_count');
   const after=(await db.query(statusSql,[pw,emails])).rows;
   validateRows(after);
   requireGuard(after.every(r=>r.matches===true),'password_verification_failed');
   requireGuard(JSON.stringify(identitySet(before))===JSON.stringify(identitySet(after)),'identity_or_mfa_changed');
  }
  phase='commit';
  await db.query('commit');committed=true;
  emit('SYNC SUMMARY | verified=4 | synchronized='+mismatches.length+' | existing_ci_secret_unchanged=true | identities_and_mfa_unchanged=true');
  return {ok:true,synchronized:mismatches.length};
 }catch(error){
  if(!committed)await db.query('rollback').catch(()=>{});
  // No raw exception details, usernames, SQL query parameters or hashes.
  const reason=error instanceof Blocked?error.message:'database_operation_failed';
  emit('BLOCKED | '+phase+' | '+reason);
  return {ok:false,phase,reason};
 }
}
async function main(){
 if(!approvedContext(process.env,process.argv)){
  console.log('BLOCKED | exact approved CI staging context required');process.exitCode=1;return;
 }
 const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',
  password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:20000});
 try{
  await db.connect();
  const result=await sync(db,process.env.STAGING_QA_PASSWORD);
  if(!result.ok)process.exitCode=1;
 }catch{console.log('BLOCKED | staging database connection failed');process.exitCode=1;}
 finally{await db.end().catch(()=>{});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
