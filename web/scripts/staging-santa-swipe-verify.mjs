// Staging-only targeted integration verification. No production access.
import {createClient} from '@supabase/supabase-js';
import pg from 'pg';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const ref='xzpujadspyhrtassekkd',url='https://'+ref+'.supabase.co';
const key=process.env.STAGING_SUPABASE_ANON_KEY,pw=process.env.STAGING_QA_PASSWORD;
assert.equal(process.env.STAGING_SUPABASE_URL,url);
assert.ok(key?.startsWith('sb_publishable_')&&pw&&process.env.STAGING_DB_PASSWORD);
const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true}});
const q=async(s,p=[]) => (await db.query(s,p)).rows;
const unwrap=({data,error})=>{if(error)throw Error(error.code+' '+error.message);return data;};
const rpc=async(a,n,p={})=>unwrap(await a.rpc(n,p));
const pass=s=>console.log('PASS | '+s);
const client=()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
let game,owner,device,event,swipers=[];
try{
 await db.connect();
 assert.ok((await q("select to_regclass('staging_provisioning.applied') as t"))[0].t);
 const name='20261211000000_santa_swipe_api_parity.sql';
 await q('begin');
 try {await q(fs.readFileSync(new URL('../../supabase/migrations/'+name,import.meta.url),'utf8'));await q('insert into staging_provisioning.applied(name) values($1) on conflict do nothing',[name]);await q('commit');}catch(e){await q('rollback');throw e;}
 pass('Versioned migration applied transactionally');
 // PostgREST reload is asynchronous.
 for(let i=0;i<20;i++){const r=await client().rpc('discover_swipe_counts',{p_refs:[]});if(!r.error)break;if(i===19)throw Error(r.error.message);await new Promise(r=>setTimeout(r,1000));}
 const users=[];
 for(const slug of ['qa-user','qa-user2','qa-user3','qa-user4']){
  const c=client();const u=unwrap(await c.auth.signInWithPassword({email:slug+'@example.invalid',password:pw}));const me=await rpc(c,'me');users.push({c,id:(Array.isArray(me)?me[0]:me).id,auth:u.user.id});
 }
 const [a,b,c,d]=users;owner=a.c;
 const code=await rpc(a.c,'santa_create',{p_title:'Staging parity '+Date.now(),p_budget:'500',p_theme:'QA',p_reveal_at:new Date(Date.now()+86400000).toISOString(),p_play:true,p_name:'QA 1'});
 game=await rpc(b.c,'santa_join',{p_code:code,p_name:'QA 2'});await rpc(c.c,'santa_join',{p_code:code,p_name:'QA 3'});await rpc(a.c,'santa_draw',{p_game:game});pass('Santa create/join/draw');
 for(const u of [a,b,c]){
  for(const t of ['santa_games','santa_players','santa_pairs','santa_media','santa_votes','santa_join_requests']){
    const rows=unwrap(await u.c.from(t).select('*').eq(t==='santa_games'?'id':'game_id',game));
    if(t==='santa_pairs') {assert.equal(rows.length,u===a?3:1);if(u!==a)assert.equal(rows[0].giver_id,u.id);}
  }
 }
 pass('All six Santa room reads succeed; participant sees own pair, host sees all');
 for(const u of [d,{c:client()}]){
  for(const t of ['santa_games','santa_players','santa_pairs','santa_media','santa_votes','santa_join_requests']){
   const r=await u.c.from(t).select('*').eq(t==='santa_games'?'id':'game_id',game);
   assert.ok(r.error||r.data.length===0);
  }
 }
 pass('Outsider and anonymous cannot read private room');
 const fake={game_id:game,user_id:b.id,round_no:1,path:game+'/'+b.auth+'/test.jpg',kind:'photo'};
 assert.ok((await b.c.from('santa_media').insert(fake)).error);
 assert.ok((await b.c.from('santa_pairs').insert({game_id:game,giver_id:b.id,receiver_id:a.id,round_no:1})).error);
 assert.ok((await b.c.rpc('santa_delete',{p_game:game})).error);
 pass('Before reveal media, direct pair writes, nonhost deletion denied');
 await q("update public.santa_games set reveal_at=now()-interval '1 minute' where id=$1",[game]);
 for(const u of [b,c])assert.equal(unwrap(await u.c.from('santa_pairs').select('*').eq('game_id',game)).length,3);
 assert.equal(unwrap(await d.c.from('santa_pairs').select('*').eq('game_id',game)).length,0);
 pass('After reveal participants see all pairs; outsider blocked');
 const image=unwrap(await b.c.from('santa_media').insert(fake).select('id').single());
 assert.ok((await d.c.from('santa_media').insert({...fake,user_id:d.id,path:game+'/'+d.auth+'/test.jpg'})).error);
 unwrap(await b.c.from('santa_media').delete().eq('id',image.id));
 pass('Post-reveal media metadata insert/delete permitted only through RLS');
 event=(await q("select plan_ref from public.custom_plans where title like 'Staging audit %' and status='approved' and is_active and deleted_at is null order by id desc limit 1"))[0].plan_ref;
 const count=async()=>Number((await rpc(a.c,'discover_swipe_counts',{p_refs:[event]}))[0].positive_votes);
 const baseline=await count();device=crypto.randomUUID();const device2=crypto.randomUUID();const visitor=client();
 swipers=[[visitor,device],[a.c,device],[a.c,device2],[b.c,crypto.randomUUID()]];
 const swipe=(x,dev,dir)=>rpc(x,'record_discover_swipe',{p_device:dev,p_plan_ref:event,p_direction:dir});
 await swipe(visitor,device,'right');assert.equal(await count(),baseline+1);
 await swipe(visitor,device,'right');assert.equal(await count(),baseline+1);
 await swipe(visitor,device,'left');assert.equal(await count(),baseline);
 await swipe(visitor,device,'right');assert.equal(await count(),baseline+1);
 assert.ok((await rpc(a.c,'my_discover_swipes',{p_device:device})).some(x=>x.plan_ref===event&&x.direction==='right'));
 await swipe(a.c,device2,'right');assert.equal(await count(),baseline+1);
 assert.ok((await b.c.rpc('record_discover_swipe',{p_device:device,p_plan_ref:event,p_direction:'right'})).error);
 await swipe(b.c,swipers[3][1],'right');assert.equal(await count(),baseline+2);
 await swipe(a.c,device,null);assert.equal(await count(),baseline+1);
 await swipe(b.c,swipers[3][1],null);assert.equal(await count(),baseline);
 pass('Swipe right/left/undo, persistence, guest claim, duplicate protection, independent users and counts');
 console.log('TARGETED STAGING VERIFICATION PASSED');
}finally{
 if(game&&owner){try{await rpc(owner,'santa_prepare_delete',{p_game:game});await rpc(owner,'santa_delete',{p_game:game})}catch{console.log('Synthetic Santa cleanup needs review')}}
 if(event){for(const [c,d] of swipers)try{await rpc(c,'record_discover_swipe',{p_device:d,p_plan_ref:event,p_direction:null})}catch{}}
 await db.end();
}
