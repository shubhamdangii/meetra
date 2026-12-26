// Dedicated disposable PG17 service, not a production/staging URL. The normal
// PGlite fixture remains the mandatory quick gate; this mode uses the exact
// same SQL/fixtures plus independent server sessions and actual isolation.
import assert from 'node:assert/strict';
import pg from 'pg';

pg.types.setTypeParser(20, value => {
  const n=Number(value);
  assert(Number.isSafeInteger(n),'Disposable fixture bigint must be safe');
  return n;
});
const config={
  host:'127.0.0.1',port:55432,database:'bollytech_disposable_qa',
  user:'postgres',password:'fixture-only-not-a-live-secret',ssl:false,
  connectionTimeoutMillis:5000,statement_timeout:10000,
  idle_in_transaction_session_timeout:30000,application_name:'bollytech-disposable-qa'
};
export async function createDisposablePg(){
  assert.equal(process.env.BOLLYTECH_DISPOSABLE_PG,'1');
  assert.equal(process.env.GITHUB_ACTIONS,'true','Only the isolated runner service is supported');
  const client=new pg.Client(config);
  await client.connect();
  try{
    const {rows:[r]}=await client.query(`select current_database() db, current_user owner,
      current_setting('server_version_num')::int version,
      to_regclass('public.plan_requests') is null and to_regclass('private.seat_proof') is null empty`);
    assert.equal(r.db,config.database);assert.equal(r.owner,config.user);
    assert(r.version>=170000&&r.version<180000,'Expected disposable Postgres 17');
    assert.equal(r.empty,true,'Refuse a nonempty or reused booking database');
  }catch(e){await client.end();throw e;}
  return {query:(q,p=[])=>client.query(q,p),exec:q=>client.query(q),close:()=>client.end()};
}

async function openSession(){
  const c=new pg.Client(config);await c.connect();return c;
}
export async function asLocal(c,who,q,p=[]){
  await c.query('reset role');
  await c.query("select set_config('test.uid',$1,true)",[who]);
  await c.query('set local role authenticated');
  const result=await c.query(q,p);
  // Only happy path; don't mask the expected SQLSTATE with reset on an aborted tx.
  await c.query('reset role');
  return result.rows[0];
}
const rejectCode=(fn,code)=>assert.rejects(fn,{code});
async function begin(c,isolation){
  assert(['READ COMMITTED','REPEATABLE READ'].includes(isolation));
  await c.query('begin isolation level '+isolation);
  // Pin a transaction snapshot before the writer commits.
  await c.query('select count(*) from public.plan_requests');
}

// A holds and commits the actual writer; B must not slip through while the
// locks are held or from its stale RR snapshot after A commits. Finally retry
// in a new RC transaction to check the current business rule. All attempted B
// changes always roll back. Both connections stay independent.
export async function raceCommit({label,write,compete,contention,stale='40001',fresh,allowFresh=false}){
  const a=await openSession(),b=await openSession().catch(async e=>{await a.end();throw e;});
  try{
    const aPid=(await a.query('select pg_backend_pid() pid')).rows[0].pid;
    const bPid=(await b.query('select pg_backend_pid() pid')).rows[0].pid;
    assert.notEqual(aPid,bPid);
    await begin(a,'READ COMMITTED');
    const result=await write(a);
    if(contention){
      await begin(b,'READ COMMITTED');
      await rejectCode(()=>compete(b),contention);
      await b.query('rollback');
    }
    await begin(b,'REPEATABLE READ');
    await a.query('commit');
    await rejectCode(()=>compete(b),stale);
    await b.query('rollback');
    await begin(b,'READ COMMITTED');
    if(allowFresh)await compete(b);
    else await rejectCode(()=>compete(b),fresh);
    await b.query('rollback');
    console.log('PASS independent PostgreSQL connections:',label);
    return result;
  }finally{
    await Promise.allSettled([a.query('rollback'),b.query('rollback')]);
    await Promise.allSettled([a.end(),b.end()]);
  }
}
