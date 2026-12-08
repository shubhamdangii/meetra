// Isolated PostgreSQL WASM regression; no production credentials or requests.
const {PGlite}=require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=path.resolve(__dirname,'../../../supabase/migrations');
const sql=n=>fs.readFileSync(path.join(dir,n),'utf8');
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',C='00000000-0000-4000-8000-000000000003',D='00000000-0000-4000-8000-000000000004';
const sid=u=>u.replace('00000000-','10000000-');
(async()=>{
 const pg=new PGlite();
 await pg.exec(`
 create role anon; create role authenticated; create schema auth; create schema private;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.claims',true),''),'{}')::jsonb $$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid);
 create table auth.mfa_factors(user_id uuid,factor_type text,status text);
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
 for(const [u,e] of [[A,'a@example.test'],[B,'b@example.test'],[C,'c@example.test'],[D,'d@example.test']]){
 await pg.query('insert into auth.users values($1,$2,now())',[u,e]);
 await pg.query('insert into public.users values($1,$1,false)',[u]);
 await pg.query('insert into auth.sessions values($1,$2)',[sid(u),u]);
 }
 await pg.exec("insert into public.main_admin_emails values('a@example.test'),('b@example.test'); insert into public.cities values('jaipur'),('delhi');");
 await pg.query("insert into public.city_admins values($1,'jaipur')",[C]);
 for(const u of [A,C,D])await pg.query("insert into auth.mfa_factors values($1,'totp','verified')",[u]);
 await pg.exec(sql('20261209000000_admin_security_v2_prepare.sql'));
 const now=Math.floor(Date.now()/1000);
 async function claim(u,aal='aal2',t=now,s=sid(u)){await pg.query("select set_config('test.uid',$1,false),set_config('test.claims',$2,false)",[u,JSON.stringify({aal,session_id:s,amr:[{method:'totp',timestamp:t}]})]);}
 async function scalar(query){return Object.values((await pg.query(query)).rows[0])[0]}
 async function deny(query){await assert.rejects(pg.query(query),/verification|required|privilege|revoked|permission/i)}
 const activate=sql('20261209010000_admin_security_v2_enforce.sql');
 await claim(A,'aal1');assert.equal(await scalar('select private.is_admin()'),true);await deny('select public.admin_security_unlock()');
 await assert.rejects(pg.exec(activate),/All main admins/);await pg.exec('rollback');
 await claim(A,'aal2',now-300);await deny('select public.admin_security_unlock()');
 await claim(A,'aal2',now+1000);await deny('select public.admin_security_unlock()');
 await claim(A,'aal2',now,sid(B));await deny('select public.admin_security_unlock()');
 await claim(D);await deny('select public.admin_security_unlock()');
 await claim(A);assert.equal(await scalar('select public.admin_security_unlock()'),true);assert.equal(await scalar('select public.admin_security_unlock()'),true);
 assert.equal(Number(await scalar('select count(*) from public.admin_notifications')),1);
 assert.equal(Number(await scalar('select count(*) from private.admin_security_events')),1);
 await pg.query("insert into auth.mfa_factors values($1,'totp','verified')",[B]);await claim(B);await pg.query('select public.admin_security_unlock()');
 await pg.exec(activate);
 await claim(A,'aal1');assert.equal(await scalar('select private.is_admin()'),false);
 await claim(A);assert.equal(await scalar('select private.is_admin()'),true);
 await claim(C);assert.equal(await scalar('select private.is_team()'),false);await pg.query('select public.admin_security_unlock()');
 assert.equal(await scalar("select private.is_city_admin('jaipur')"),true);assert.equal(await scalar("select private.is_city_admin('delhi')"),false);assert.equal(await scalar('select private.is_admin()'),false);
 await claim(D);assert.equal(await scalar('select private.is_team()'),false);
 await claim(A);await pg.query("update private.admin_security_sessions set verified_at=now()-interval '10 minutes' where auth_id=$1",[A]);
 assert.equal(await scalar('select private.is_admin()'),true);assert.equal(await scalar('select private.admin_recent_verification()'),false);
 await deny("select public.admin_start_refund(1,100,'test')");
 await deny("select public.admin_submit_request('team','create',null,'{}')");
 await pg.query("update private.admin_security_sessions set verified_at=now()-interval '31 minutes' where auth_id=$1",[A]);
 assert.equal(await scalar('select private.is_admin()'),false);
 await claim(B);await pg.query('select public.admin_security_revoke($1)',[sid(B)]);assert.equal(await scalar('select private.is_admin()'),false);await deny('select public.admin_security_unlock()');
 await pg.query("update auth.users set email='old@example.test' where id=$1",[A]);await pg.query("update auth.users set email='a@example.test' where id=$1",[D]);await claim(D);assert.equal(await scalar('select private.admin_main_identity()'),false);
 assert.equal(await scalar("select has_function_privilege('anon','public.admin_security_unlock()','execute')"),false);
 assert.equal(await scalar("select has_table_privilege('authenticated','private.admin_security_sessions','select')"),false);
 console.log('PASS staged activation, MFA, replay, identity, city scope, freshness, expiry, revocation and grants');await pg.close();
})().catch(e=>{console.error(e);process.exit(1)});
