// Disposable database: no production connection or writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const {PGlite}=require(process.env.PGLITE_MODULE),db=new PGlite();
 const migration=n=>db.exec(fs.readFileSync(path.resolve(__dirname,'../../../supabase/migrations',n+'.sql'),'utf8'));
 const get=async(sql)=> (await db.query(sql)).rows;
 const rejected=async(sql)=>assert.rejects(()=>db.exec(sql));
 try {
  await db.exec(`create role anon; create role authenticated; create schema private;
  create function private.is_admin() returns boolean language sql stable as $$select current_setting('test.admin',true)='yes'$$;
  grant usage on schema public,private to anon,authenticated;
  create table private.game_rooms(code text primary key,game text,phase text,round_no int);
  create table public.santa_games(id uuid primary key,drawn_at timestamptz);
  `);
  await migration('20261206105517_game_play_counts');
  await migration('20261210040000_homepage_trending_games');
  const featured=async()=> (await get('select public.homepage_trending_game() as game'))[0].game;
  assert.equal(await featured(),'secret-santa');
  await db.exec("set role anon");
  await rejected('select public.admin_homepage_trending()');
  await rejected("select public.admin_set_homepage_trending('manual','trivia',0)");
  await rejected('select * from private.homepage_trending_settings');
  assert.equal(await featured(),'secret-santa');
  await db.exec("reset role; set role authenticated; set test.admin='no'");
  await rejected("select public.admin_homepage_trending()");
  await rejected("select public.admin_set_homepage_trending('automatic','secret-santa',0)");
  await db.exec("reset role; set test.admin='yes'; set role authenticated");
  const settings=async()=> (await get('select public.admin_homepage_trending() as s'))[0].s;
  assert.equal((await settings()).mode,'manual');
  await rejected("select public.admin_set_homepage_trending('manual','fake',0)");
  await rejected("select public.admin_set_homepage_trending('wrong','secret-santa',0)");
  await db.exec("select public.admin_set_homepage_trending('manual','trivia',0)");
  assert.equal(await featured(),'trivia');
  await rejected("select public.admin_set_homepage_trending('manual','mafia',0)");
  await db.exec("select public.admin_set_homepage_trending('automatic','trivia',1)");
  assert.equal(await featured(),'secret-santa');
  console.log('PASS default Santa, scope and permissions, validation, manual save, stale revision and empty automatic fallback');
  await db.exec("reset role; insert into private.game_play_sessions values ('mafia',gen_random_uuid(),now()-interval '8 days'),('trivia',gen_random_uuid(),now()),('undercover',gen_random_uuid(),now()),('undercover',gen_random_uuid(),now()),('mafia',gen_random_uuid(),now()+interval '1 day')");
  assert.equal(await featured(),'undercover');
  await db.exec("insert into private.game_rooms values ('A','trivia','lobby',0); update private.game_rooms set phase='play',round_no=1 where code='A'; update private.game_rooms set round_no=2 where code='A'; update private.game_rooms set phase='result' where code='A';");
  assert.equal(await featured(),'trivia'); // deterministic tie (alphabetical)
  await db.exec("update private.game_rooms set phase='lobby',round_no=0 where code='A'; update private.game_rooms set phase='play',round_no=1 where code='A';");
  await db.exec("insert into public.santa_games values ('10000000-0000-4000-8000-000000000009',null); update public.santa_games set drawn_at=now(); update public.santa_games set drawn_at=now()+interval '1 second'; update public.santa_games set drawn_at=null; update public.santa_games set drawn_at=now();");
  const ranks=(await settings()).rankings;
  assert.equal(ranks.find(r=>r.game_id==='trivia').play_count,3);
  assert.equal(ranks.find(r=>r.game_id==='secret-santa').play_count,2);
  assert.equal(ranks.find(r=>r.game_id==='undercover').play_count,2);
  assert(!ranks.some(r=>r.game_id==='mafia'));
  assert.equal(await featured(),'trivia');
  await db.exec("select public.admin_set_homepage_trending('manual','secret-santa',2)");
  assert.equal(await featured(),'secret-santa');
  console.log('PASS seven-day ranking, deterministic ties, real online starts, Santa draw deduplication and manual override');
 }finally{await db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
