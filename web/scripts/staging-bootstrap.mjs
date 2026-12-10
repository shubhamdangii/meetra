// Staging-only bootstrap. Never connects to production Postgres; production reads are anonymous GETs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const stageRef = 'xzpujadspyhrtassekkd';
const prodRef = 'eqzwolwhecotwiphmjrd';
const stageUrl = 'https://' + stageRef + '.supabase.co';
const dbPassword = process.env.STAGING_DB_PASSWORD;
const qaPassword = process.env.STAGING_QA_PASSWORD;
if (process.env.STAGING_SUPABASE_URL !== stageUrl || !dbPassword || !qaPassword || qaPassword.length < 16 || qaPassword === dbPassword) {
  throw new Error('Requires exact staging URL, staging DB password and separate QA password of at least 16 characters.');
}
const db = new pg.Client({
  host: 'aws-1-ap-northeast-1.pooler.supabase.com', port: 5432,
  user: 'postgres.' + stageRef, database: 'postgres', password: dbPassword,
  ssl: { rejectUnauthorized: true }, connectionTimeoutMillis: 20000,
});
const q = async (s, p) => (await db.query(s,p)).rows;
async function transaction(fn) {
  await q('begin');
  try { await fn(); await q('commit'); } catch (e) { await q('rollback'); throw e; }
}
async function account(email, name) {
  let user = (await q('select id from auth.users where email=$1',[email]))[0];
  if (!user) {
    const id = crypto.randomUUID();
    await q(`insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000',$1,'authenticated','authenticated',$2,extensions.crypt($3,extensions.gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}',$4,now(),now(),'','','','')`,[id,email,qaPassword,JSON.stringify({full_name:name})]);
    await q(`insert into auth.identities (id,user_id,identity_data,provider,provider_id,last_sign_in_at,created_at,updated_at)
      values (gen_random_uuid(),$1,$2,'email',$3,now(),now(),now())`,[id,JSON.stringify({sub:id,email,email_verified:true}),id]);
    user = {id};
  }
  return (await q('select id from public.users where auth_id=$1',[user.id]))[0].id;
}
const admins = ['qa-admin1@example.invalid','qa-admin2@example.invalid'];
async function migrate() {
  await q('create extension if not exists pgcrypto with schema extensions');
  await q('create extension if not exists pg_cron');
  await q('create schema if not exists staging_provisioning; revoke all on schema staging_provisioning from public,anon,authenticated; create table if not exists staging_provisioning.applied (name text primary key, applied_at timestamptz default now())');
  const dir = path.join(root,'supabase/migrations');
  for (const name of fs.readdirSync(dir).filter(n=>n.endsWith('.sql')).sort()) {
    if ((await q('select 1 from staging_provisioning.applied where name=$1',[name])).length) continue;
    if (name.startsWith('20261209010000_')) { console.log('Deferred MFA enforcement until both QA admins enroll.'); continue; }
    console.log('Applying',name);
    let sql = fs.readFileSync(path.join(dir,name),'utf8')
      .replace(/^\s*(begin|commit);\s*$/gim,'')
      .replaceAll('shujain19@gmail.com',admins[0]).replaceAll('akash.apply4@gmail.com',admins[1])
      .replaceAll(prodRef,stageRef);
    await transaction(async()=>{
      if (name.startsWith('20261209000000_')) {
        for (let i=0;i<admins.length;i++) await account(admins[i],'Staging Admin '+(i+1));
      }
      await q(sql);
      await q('insert into staging_provisioning.applied(name) values($1)',[name]);
    });
  }
  // Never dispatch external email or push jobs from this environment.
  await q("select cron.unschedule(jobid) from cron.job where jobname in ('meetra-booking-emails','meetra-attendance-reminders','meetra-review-reminders')");
}
const config = fs.readFileSync(path.join(root,'web/src/lib/config.ts'),'utf8');
const anon = config.match(/"(eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"/)?.[1];
if (!anon || JSON.parse(Buffer.from(anon.split('.')[1],'base64url')).role !== 'anon') throw new Error('Production public anonymous read key missing.');
async function publicRead(table, fields, filter, order) {
  const rows = [];
  for (let offset=0;;offset+=500) {
    const u = new URL('https://'+prodRef+'.supabase.co/rest/v1/'+table);
    u.search = new URLSearchParams({select:fields.join(','),order,limit:'500',offset:String(offset),...filter});
    const r=await fetch(u,{method:'GET',headers:{apikey:anon,Authorization:'Bearer '+anon},redirect:'error'});
    if (!r.ok) throw new Error('Public catalogue read failed: '+table+' HTTP '+r.status);
    const batch=await r.json(); rows.push(...batch);
    if(batch.length<500) return rows;
  }
}
async function insert(table, fields, row, conflict, identity=false) {
  // Table and fields are fixed allowlists controlled below, values parameterized.
  await q(`insert into public.${table} (${fields.join(',')}) ${identity?'overriding system value':''} values (${fields.map((_,i)=>'$'+(i+1)).join(',')}) on conflict (${conflict}) do nothing`,fields.map(f=>row[f]));
}
async function catalogue() {
  if ((await q("select 1 from staging_provisioning.applied where name='public-catalogue-v1'")).length) return;
  const cf=['slug','name','is_live','timezone'];
  const hf=['id','name','city_slug','bio','photo_url','status'];
  const ef=['id','city_slug','title','category','category_other','event_type','starts_on','time_label','end_label','area','price','price_type','seats','emoji','blurb','steps','tags','host_name','status','plan_ref','host_id','starts_at','ends_at','booking_closes_at','is_active','image_url','audience','day_part'];
  const cities=await publicRead('cities',cf,{},'slug.asc');
  const hosts=await publicRead('host_profiles',hf,{status:'eq.active'},'id.asc');
  const events=await publicRead('custom_plans',ef,{status:'eq.approved',deleted_at:'is.null',is_active:'eq.true'},'id.asc');
  await transaction(async()=>{
    for (const city of cities) await q('insert into public.cities(slug,name,is_live,timezone) values($1,$2,$3,$4) on conflict(slug) do update set name=excluded.name,is_live=excluded.is_live,timezone=excluded.timezone',cf.map(f=>city[f]));
    for (const host of hosts) await insert('host_profiles',hf,host,'id',true);
    const hostIds=new Set(hosts.map(h=>h.id));
    // Only during this isolated import, retain published past dates that normal new-event creation rejects.
    await q('alter table public.custom_plans disable trigger custom_plans_rules');
    for(const event of events) {
      if(!hostIds.has(event.host_id)) { event.host_id=null;event.host_name=null; }
      await insert('custom_plans',ef,event,'id',true);
    }
    await q('set constraints all immediate');
    await q('alter table public.custom_plans enable trigger custom_plans_rules');
    for(const table of ['host_profiles','custom_plans']) await q(`select setval(pg_get_serial_sequence('public.${table}','id'),greatest(coalesce((select max(id) from public.${table}),1),1))`);
    await q("insert into staging_provisioning.applied(name) values('public-catalogue-v1')");
  });
  console.log('Public catalogue copied:',cities.length,'cities,',hosts.length,'public hosts,',events.length,'events');
}
async function fixtures() {
  if ((await q("select 1 from staging_provisioning.applied where name='qa-accounts-v1'")).length) return;
  await transaction(async()=>{
    const host=await account('qa-host@example.invalid','Staging Host');
    const member=await account('qa-user@example.invalid','Staging Member');
    const sub=await account('qa-subadmin@example.invalid','Staging Subadmin');
    for(const id of [host,member,sub]) {
      await q("update public.users set city_slug='ahmedabad',occupation='QA tester' where id=$1",[id]);
      await q("update public.user_private set date_of_birth='1995-01-01',gender='prefer_not_to_say',accepted_rules_at=now() where user_id=$1",[id]);
    }
    await q("insert into public.city_admins(user_id,city_slug) values($1,'ahmedabad') on conflict do nothing",[sub]);
    await q("insert into public.host_profiles(name,city_slug,bio,user_id,status) values('Staging Host','ahmedabad','Synthetic test host',$1,'active')",[host]);
    await q("insert into public.hosts(user_id,city_slug,headline,status,verified_at) values($1,'ahmedabad','Synthetic test host','active',now()) on conflict do nothing",[host]);
    await q("insert into staging_provisioning.applied(name) values('qa-accounts-v1')");
  });
}

async function expandedFixtures() {
  if ((await q("select 1 from staging_provisioning.applied where name='qa-accounts-v2'")).length) return;
  await transaction(async()=>{
    for (const [email,name,isHost] of [
      ['qa-user2@example.invalid','Staging Member 2',false],
      ['qa-user3@example.invalid','Staging Member 3',false],
      ['qa-user4@example.invalid','Staging Member 4',false],
      ['qa-host2@example.invalid','Staging Host 2',true],
      ['qa-host3@example.invalid','Staging Host 3',true],
    ]) {
      const id=await account(email,name);
      await q("update public.users set city_slug='ahmedabad',occupation='QA tester' where id=$1",[id]);
      await q("update public.user_private set full_name=$2,date_of_birth='1995-01-01',gender='prefer_not_to_say',accepted_rules_at=now() where user_id=$1",[id,name]);
      if (!isHost) continue;
      await q("insert into public.host_profiles(name,city_slug,bio,user_id,status) select $2,'ahmedabad','Synthetic test host',$1,'active' where not exists (select 1 from public.host_profiles where user_id=$1)",[id,name]);
      await q("insert into public.hosts(user_id,city_slug,headline,status,verified_at) values($1,'ahmedabad','Synthetic test host','active',now()) on conflict do nothing",[id]);
      const title='Staging practice · '+name;
      const event= (await q(`insert into public.custom_plans(title,city_slug,category,starts_on,time_label,area,price,price_type,seats,emoji,blurb,steps,tags,status,host_id,starts_at,ends_at,event_type)
        select $2,'ahmedabad','games',(now()+interval '7 days')::date,'6 pm','Staging only',0,'free',2,'🎲','Synthetic practice event. No actual meetup. Use this for host isolation and seat approval.',array['Request a seat','Review requests','Test waitlist'],array['Staging'],'approved',h.id,now()+interval '7 days',now()+interval '7 days 2 hours',coalesce((select event_type from public.custom_plans where category='games' and event_type is not null limit 1),'board-games')
        from public.host_profiles h where h.user_id=$1 and not exists(select 1 from public.custom_plans where title=$2) returning id`,[id,title]))[0];
      if(event) await q("insert into public.event_locations(plan_id,address,landmark,meeting_point) values($1,'Synthetic staging address - not a real venue','Staging landmark','Practice check-in desk')",[event.id]);
    }
    await q("insert into staging_provisioning.applied(name) values('qa-accounts-v2')");
  });
}
async function verifyQaAccounts() {
  const expected=[
    ...admins, 'qa-subadmin@example.invalid',
    'qa-host@example.invalid','qa-host2@example.invalid','qa-host3@example.invalid',
    'qa-user@example.invalid','qa-user2@example.invalid','qa-user3@example.invalid','qa-user4@example.invalid',
  ];
  const rows=await q(`select a.email, a.email_confirmed_at is not null as confirmed,
    extensions.crypt($2,a.encrypted_password)=a.encrypted_password as password_ok,
    exists(select 1 from public.main_admin_emails m where m.email=a.email) as main_admin,
    exists(select 1 from public.host_profiles h where h.user_id=u.id and h.status='active' and h.deleted_at is null) as active_host,
    exists(select 1 from public.city_admins c where c.user_id=u.id) as subadmin
    from auth.users a join public.users u on u.auth_id=a.id where a.email=any($1::text[])`,[expected,qaPassword]);
  if(rows.length!==expected.length) throw new Error('Missing QA accounts');
  for(const r of rows) {
    const role=admins.includes(r.email)?'admin':r.email.startsWith('qa-host')?'host':r.email.startsWith('qa-subadmin')?'subadmin':'member';
    if(!r.confirmed||!r.password_ok||r.main_admin!==(role==='admin')||r.active_host!==(role==='host')||r.subadmin!==(role==='subadmin')) throw new Error('QA verification failed for '+r.email);
    console.log('Verified',role,r.email);
  }
  console.log('Verified 2 main admins, 3 linked active hosts, 4 normal members and 1 existing subadmin.');
}

try {
  await db.connect();
  await q("select pg_advisory_lock(hashtext('minglos-staging-bootstrap'))");
  await migrate();
  await catalogue();
  await fixtures();
  await expandedFixtures();
  await verifyQaAccounts();
  console.log('Staging bootstrap complete. MFA enrollment and private event-location fixtures still require setup.');
} finally { await db.end(); }
