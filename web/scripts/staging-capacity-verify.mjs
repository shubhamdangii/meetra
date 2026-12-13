// Isolated staging database only. The permission and queue fixtures are rolled back.
// Apply the versioned migration only after this transaction succeeds.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import pg from 'pg';
const ref = 'xzpujadspyhrtassekkd';
assert.equal(process.env.STAGING_SUPABASE_URL, 'https://' + ref + '.supabase.co');
assert.ok(process.env.STAGING_DB_PASSWORD, 'Staging DB credentials required');
const db = new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true}});
const q = async (sql, params=[]) => (await db.query(sql,params)).rows;
const first = async (...args) => (await q(...args))[0];
const name = '20261213000000_event_capacity_requests.sql';
const sql = fs.readFileSync(new URL('../../supabase/migrations/'+name,import.meta.url),'utf8');
const pass = text => console.log('PASS | '+text);
async function role(account) {
  await q('reset role');
  await q("select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claims',$2,true)",[account.auth_id,JSON.stringify({sub:account.auth_id,role:'authenticated',email:account.email})]);
  await q('set local role authenticated');
}
async function deny(query,params,pattern) {
  await q('savepoint capacity_denial');
  try {
    await assert.rejects(q(query,params),pattern);
  } finally { await q('rollback to savepoint capacity_denial'); await q('release savepoint capacity_denial'); }
}
try {
  await db.connect();
  assert.ok((await first("select to_regclass('staging_provisioning.applied') as marker")).marker,'Not an isolated staging database');
  const applied = await first('select name from staging_provisioning.applied where name=$1',[name]);
  await q('begin');
  try {
    if (!applied) await q(sql);
    const accounts=await q("select u.id,u.auth_id,a.email,h.id as host_id from public.users u join auth.users a on a.id=u.auth_id left join public.host_profiles h on h.user_id=u.id and h.status='active' and h.deleted_at is null where a.email=any($1)",[['qa-admin1','qa-host','qa-host2','qa-user','qa-user2','qa-user3','qa-subadmin'].map(x=>x+'@example.invalid')]);
    const account=id=>{const a=accounts.find(a=>a.email===id+'@example.invalid');assert.ok(a,'Missing synthetic '+id);return a};
    const [admin,host,other,member,second,third,sub] = ['qa-admin1','qa-host','qa-host2','qa-user','qa-user2','qa-user3','qa-subadmin'].map(account);
    const e=await first(`insert into public.custom_plans(title,city_slug,category,starts_on,time_label,area,price,price_type,seats,emoji,blurb,steps,tags,status,host_id,starts_at,ends_at,event_type)
      values('Capacity verification','ahmedabad','games',(now()+interval '40 days')::date,'6 pm','Staging only',0,'free',2,'🎲','Synthetic staging capacity test; rolled back after verification.',array['Request a seat','Review requests','Practice chat'],array['Staging'],'approved',$1,now()+interval '40 days',now()+interval '40 days 2 hours',coalesce((select event_type from public.custom_plans where category='games' and event_type is not null limit 1),'board-games')) returning id,plan_ref`,[host.host_id]);
    await q("insert into public.event_locations(plan_id,address,landmark,meeting_point) values($1,'Synthetic staging address','Staging landmark','Practice desk')",[e.id]);
    const p=e.plan_ref;
    const snapshot=await first('select seats,price,price_type,starts_at,ends_at,area,host_id from public.custom_plans where id=$1',[e.id]);
    const guests=[];
    for(const [a,size,status] of [[member,2,'approved'],[second,1,'waitlisted'],[third,1,'waitlisted']]){
      guests.push(await first("insert into public.plan_requests(plan_ref,user_id,party_size,status,icebreaker) values($1,$2,$3,$4,'Staging capacity verification') returning id",[p,a.id,size,status]));
    }
    await role(other); await deny('select public.request_event_capacity($1,2,3,$2)',[p,'Venue confirmed'],/Assigned host required/); pass('Unassigned host denied');
    await role(member); await deny('select public.request_event_capacity($1,2,3,$2)',[p,'Venue confirmed'],/Active host required/);
    assert.equal((await q('select * from public.list_event_capacity_requests($1)',[p])).length,0);pass('Member cannot request or read capacity requests');
    await role(sub); await deny('select public.admin_increase_event_capacity($1,2,3,$2)',[p,'Venue confirmed'],/Main admin required/);pass('Sub-admin cannot increase capacity');
    await role(host);
    await deny('select public.admin_increase_event_capacity($1,2,3,$2)',[p,'Venue confirmed'],/Main admin required/);
    await deny('select public.request_event_capacity($1,2,2,$2)',[p,'Venue confirmed'],/higher/);
    await deny('select public.request_event_capacity($1,2,501,$2)',[p,'Venue confirmed'],/higher/);
    await deny('select public.request_event_capacity($1,1,3,$2)',[p,'Venue confirmed'],/Capacity changed/);
    const request=(await first('select public.request_event_capacity($1,2,3,$2) as id',[p,'Venue confirmed'])).id;
    await deny('select public.request_event_capacity($1,2,3,$2)',[p,'Venue confirmed'],/duplicate key/);
    assert.equal((await first('select status from public.list_event_capacity_requests($1)',[p])).status,'pending');
    await q('reset role');assert.equal((await first('select seats from public.custom_plans where id=$1',[e.id])).seats,2);pass('Host request does not increase seats; invalid/duplicate requests denied');
    await role(admin);
    await q('select public.admin_increase_event_capacity($1,2,3,$2,$3)',[p,'Venue confirmed',request]);
    assert.equal((await first('select status from public.list_event_capacity_requests($1)',[p])).status,'approved');
    await deny('select public.admin_increase_event_capacity($1,2,3,$2,$3)',[p,'Venue confirmed',request],/Capacity changed/);
    await q('reset role');
    assert.deepEqual(await first('select seats,price,price_type,starts_at,ends_at,area,host_id from public.custom_plans where id=$1',[e.id]),{...snapshot,seats:3});
    assert.deepEqual((await q('select status from public.plan_requests where id=any($1) order by id',[guests.map(g=>g.id)])).map(r=>r.status),['approved','pending','waitlisted']);
    pass('Admin approval changes only seats; FIFO waitlist promotes without auto-confirming');
    await role(host);const rejected=(await first('select public.request_event_capacity($1,3,4,$2) as id',[p,'Request additional seat'])).id;
    await role(admin);await q('select public.admin_reject_event_capacity($1,$2)',[rejected,'Venue at limit']);
    assert.equal((await first('select status from public.list_event_capacity_requests($1) where id=$2',[p,rejected])).status,'rejected');
    await q('select public.admin_increase_event_capacity($1,3,4,$2)',[p,'Venue limit extended']);
    await q('reset role');assert.equal((await first('select seats from public.custom_plans where id=$1',[e.id])).seats,4);
    assert.deepEqual((await q('select status from public.plan_requests where id=any($1) order by id',[guests.map(g=>g.id)])).map(r=>r.status),['approved','pending','pending']);
    pass('Reject request and direct admin increase work; queue remains pending');
    await q('rollback');
  } catch(e) { await q('rollback'); throw e; }
  if (!applied) {
    await q('begin');
    try { await q(sql); await q('insert into staging_provisioning.applied(name) values($1)',[name]); await q('commit'); }
    catch(e) { await q('rollback'); throw e; }
  }
  pass('Verified migration applied only to staging; all fixtures rolled back');
} finally { await db.end(); }
