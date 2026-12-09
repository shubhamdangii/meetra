// Isolated PostgreSQL WASM regression; no production credentials or requests.
const {PGlite}=require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=process.env.MFA_MIGRATIONS || path.resolve(__dirname,'../../../supabase/migrations');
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
 create table auth.sessions(id uuid primary key,user_id uuid,factor_id uuid);
 create table auth.mfa_factors(id uuid primary key,user_id uuid,factor_type text,status text);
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
 await pg.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid(u),u]);
 }
 await pg.exec("insert into public.main_admin_emails values('a@example.test'),('b@example.test'); insert into public.cities values('jaipur'),('delhi');");
 await pg.query("insert into public.city_admins values($1,'jaipur')",[C]);
 const fid=u=>u.replace('00000000-','20000000-');
 for(const u of [A,B,C,D]){await pg.query("insert into auth.mfa_factors values($1,$2,'totp','verified')",[fid(u),u]);await pg.query('update auth.sessions set factor_id=$1 where user_id=$2',[fid(u),u]);}
 await pg.exec(sql('20261209000000_admin_security_v2_prepare.sql'));
 const now=Math.floor(Date.now()/1000);
 async function claim(u,aal='aal2',t=now,s=sid(u)){await pg.query("select set_config('test.uid',$1,false),set_config('test.claims',$2,false)",[u,JSON.stringify({aal,session_id:s,amr:[{method:'totp',timestamp:t}]})]);}
 async function scalar(query){return Object.values((await pg.query(query)).rows[0])[0]}
 async function deny(query){await assert.rejects(pg.query(query),/verification|required|privilege|revoked|permission|protected|authorization|factor|verify/i)}
 await claim(A);await pg.query('select public.admin_security_unlock()');
 await claim(B);await pg.query('select public.admin_security_unlock()');
 await pg.exec(sql('20261209010000_admin_security_v2_enforce.sql'));
 await pg.exec(sql('20261209130000_admin_backup_authenticator.sql'));
 const pending='30000000-0000-4000-8000-000000000001',third='30000000-0000-4000-8000-000000000002',other='30000000-0000-4000-8000-000000000003';
 await pg.query("insert into auth.mfa_factors values($1,$2,'totp','unverified'),($3,$2,'totp','unverified'),($4,$5,'totp','unverified')",[pending,A,third,other,B]);
 await claim(A,'aal1');await deny("select public.admin_mfa_begin('add')");
 await assert.rejects(pg.query("update auth.mfa_factors set status='verified' where id=$1",[pending]),/authorization/);
 await claim(D);await deny("select public.admin_mfa_begin('add')");
 await claim(A);await pg.query("select public.admin_mfa_begin('add')");
 await assert.rejects(pg.query("select public.admin_mfa_authorize('add',$1)",[pending]),/verify again/i);
 await pg.query("update private.admin_mfa_requests set started_at=now()-interval '3 seconds' where auth_id=$1",[A]);
 await claim(A,'aal2',Math.floor(Date.now()/1000));await pg.query('select public.admin_security_unlock()');
 await assert.rejects(pg.query("select public.admin_mfa_authorize('add',$1)",[other]),/owned pending/);
 await pg.query("select public.admin_mfa_authorize('add',$1)",[pending]);
 await assert.rejects(pg.query("update auth.mfa_factors set status='verified' where id=$1",[third]),/authorization/);
 await pg.query("update auth.mfa_factors set status='verified' where id=$1",[pending]);
 assert.equal(await scalar("select count(*)::int from auth.mfa_factors where user_id='"+A+"' and status='verified'"),2);
 await assert.rejects(pg.query("update auth.mfa_factors set status='verified' where id=$1",[third]),/authorization/);
 assert.equal(await scalar("select count(*)::int from private.admin_security_events where action='authenticator_added'"),1);
 await pg.query("update auth.sessions set factor_id=$1 where user_id=$2",[pending,A]);
 await claim(A);assert.equal(await scalar("select private.admin_verified_session()"),true);
 await assert.rejects(pg.query("delete from auth.mfa_factors where id=$1",[fid(A)]),/removal/);
 await pg.query("select public.admin_mfa_begin('remove')");
 await pg.query("update private.admin_mfa_requests set started_at=now()-interval '3 seconds' where auth_id=$1",[A]);
 await assert.rejects(pg.query("select public.admin_mfa_authorize('remove',$1)",[pending]),/intend to keep/);
 await pg.query("select public.admin_mfa_authorize('remove',$1)",[fid(A)]);
 await pg.query("delete from auth.mfa_factors where id=$1",[fid(A)]);
 assert.equal(await scalar("select private.admin_verified_session()"),false);
 await assert.rejects(pg.query("delete from auth.mfa_factors where id=$1",[pending]),/last factor protected/);
 assert.equal(await scalar("select has_function_privilege('authenticated','private.admin_mfa_emergency_recovery(uuid)','execute')"),false);
 assert.equal(await scalar("select has_table_privilege('authenticated','private.admin_mfa_permits','insert')"),false);
 assert.equal(await scalar("select private.admin_security_enforced()"),true);
 await pg.query("select private.admin_mfa_emergency_recovery($1)",[A]);
 await pg.query("delete from auth.mfa_factors where id=$1",[pending]);
 await pg.query("insert into auth.mfa_factors values($1,$2,'totp','verified')",[fid(A),A]);
 assert.equal(await scalar("select count(*)::int from auth.mfa_factors where user_id='"+B+"' and status='verified'"),1);
 await pg.query("delete from auth.mfa_factors where id=$1",[fid(D)]);
 console.log('PASS backup enrollment, direct factor mutation denial, stale verification, ownership, max two, removal, session revocation, emergency recovery, other users unchanged');await pg.close();
})().catch(e=>{console.error(e);process.exit(1)});
