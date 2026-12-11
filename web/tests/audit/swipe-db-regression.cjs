// Disposable PostgreSQL WASM only: test the deployed SQL snapshot without changing production votes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const {PGlite}=require(process.env.PGLITE_MODULE);const db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create schema auth;create schema private;
 create table public.santa_games(id int);create table public.santa_players(id int);create table public.santa_pairs(id int);create table public.santa_media(id bigint generated always as identity);create table public.santa_votes(id int);create table public.santa_join_requests(id int);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function private.current_user_id() returns uuid language sql stable as $$select auth.uid()$$;
 create table public.cities(slug text,is_live boolean);
 create table public.custom_plans(plan_ref text,status text,is_active boolean,deleted_at timestamptz);
 create table public.plan_interest(device_id uuid,plan_ref text,user_id uuid,reaction text,primary key(device_id,plan_ref));
 insert into public.cities values('ahmedabad',true),('jaipur',true),('mumbai',false);
 insert into public.custom_plans values('plan-test-ahmedabad','approved',true,null);`);
 await db.exec(fs.readFileSync(path.join(__dirname,'../../../supabase/migrations/20261211000000_santa_swipe_api_parity.sql'),'utf8'));
 await db.exec(fs.readFileSync(path.join(__dirname,'../../../supabase/migrations/20261211000000_santa_swipe_api_parity.sql'),'utf8'));
 await db.exec(fs.readFileSync(path.join(__dirname,'../../../supabase/migrations/20261211090000_discover_template_catalog.sql'),'utf8'));
 await db.exec(fs.readFileSync(path.join(__dirname,'../../../supabase/migrations/20261211090000_discover_template_catalog.sql'),'utf8'));
 const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
 const D1='20000000-0000-4000-8000-000000000001',D2='20000000-0000-4000-8000-000000000002',D3='20000000-0000-4000-8000-000000000003';
 const ref='plan-test-ahmedabad';let checks=0;
 const actor=async uid=>db.query("select set_config('test.uid',$1,false)",[uid||'']);
 const swipe=async(d,choice,r=ref)=>db.query('select public.record_discover_swipe($1,$2,$3)',[d,r,choice]);
 const count=async()=>Number((await db.query('select * from public.discover_swipe_counts($1)',[[ref]])).rows[0].positive_votes);
 const pass=name=>{checks++;console.log('PASS',name)};
 await actor(null);await swipe(D1,'right');await swipe(D1,'right');assert.equal(await count(),1);pass('repeated guest swipe counts once');
 await swipe(D1,'left');assert.equal(await count(),0);await swipe(D1,'right');await swipe(D1,null);assert.equal(await count(),0);pass('pass and undo remove the positive vote');
 await swipe(D1,'right');await actor(A);await db.query('select * from public.my_discover_swipes($1)',[D1]);assert.equal(await count(),1);await swipe(D2,'right');assert.equal(await count(),1);pass('sign-in claim and a second device never duplicate one account vote');
 await actor(B);await assert.rejects(()=>swipe(D1,'right'),/new browser session/);await swipe(D3,'right');assert.equal(await count(),2);pass('different accounts are distinct and cannot reuse another owner device');
 await actor(A);await swipe(D1,null);assert.equal(await count(),1);pass('undo removes the account vote across its devices');
 await actor(null);const mine=(await db.query('select * from public.my_discover_swipes($1)',[D3])).rows;assert.equal(mine.length,0);pass('a signed-out visitor cannot read an account-owned device vote');
 await assert.rejects(()=>swipe(D2,'right','not-a-plan'),/unavailable/);await assert.rejects(()=>swipe(D2,'up'),/Invalid/);pass('unknown plans and invalid directions are rejected');
 const rows=await db.query('select * from public.discover_swipe_counts($1)',[[ref,ref]]);assert.equal(rows.rows.length,1);pass('aggregate counts return one row per requested plan');
 for(const type of ['pickleball','turf-cricket','badminton','padel','tennis','table-tennis','turf-football','basketball']) {
   const idea='idea-'+type+'-ahmedabad'; await swipe(D2,'right',idea); await swipe(D2,'right',idea);
   const votes=await db.query('select * from public.discover_swipe_counts($1)',[[idea,'idea-'+type+'-jaipur']]);
   assert.equal(Number(votes.rows.find(r=>r.plan_ref===idea).positive_votes),1);
   assert.equal(Number(votes.rows.find(r=>r.plan_ref.endsWith('-jaipur')).positive_votes),0);
   await swipe(D2,null,idea);
   await assert.rejects(()=>swipe(D2,'right','idea-'+type+'-mumbai'),/unavailable/);
 }
 pass('all eight sports support city-specific votes and undo; non-live cities are rejected');
 await db.close();console.log(`${checks} isolated SQL scenarios passed; no live votes changed`);
})().catch(e=>{console.error(e);process.exit(1)});
