// Run with embedded-postgres installed or PG_EMBEDDED_MODULE pointing at its ESM entry.
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const isolated=process.env.GAME_TEST_DATABASE_URL;
const temp=isolated?null:await mkdtemp(path.join(tmpdir(),'minglos-online-'));
const {default:EmbeddedPostgres}=isolated?{}:await import(process.env.PG_EMBEDDED_MODULE||'embedded-postgres');
const pg=isolated?null:new EmbeddedPostgres({databaseDir:temp,port:55473,persistent:false,postgresFlags:['-c','unix_socket_directories=','-h','127.0.0.1'],onLog:()=>{},onError:console.error});
const {default:pgModule}=await import('pg'); const {Client}=pgModule;
// Never accept a live or non-loopback database URL for this destructive fixture.
if(isolated && !['127.0.0.1','localhost'].includes(new URL(isolated).hostname))throw Error('Local database required');
const clients=[];
try {
  if(pg){await pg.initialise();await pg.start();}
  const conn=async()=>{const c=pg?pg.getPgClient():new Client({connectionString:isolated});await c.connect();clients.push(c);return c;};
  const db=await conn();
  await db.query("create schema private; create role anon; create role authenticated; create table public.users(id uuid primary key,display_name text); create function private.current_user_id() returns uuid language sql as $$ select nullif(current_setting('app.user',true),'')::uuid $$");
  await db.query(await readFile(new URL('../../../supabase/migrations/20261208160000_online_game_rooms.sql',import.meta.url),'utf8'));
  const accounts=[];
  for(let i=0;i<6;i++){
    const c=await conn(),id=randomUUID();
    await db.query('insert into public.users values($1,$2)',[id,'Player '+(i+1)]);
    await c.query("select set_config('app.user',$1,false)",[id]);await c.query('set role authenticated');
    accounts.push({c,id});
  }
  const rpc=async(i,name,params=[])=>{
    const {rows}=await accounts[i].c.query('select public.'+name+'('+params.map((_,j)=>'$'+(j+1)).join(',')+') as x',params);
    return rows[0]?.x;
  };
  const catalog=(await db.query('select game,mode,minimum from private.game_catalog order by game')).rows;
  assert.equal(catalog.length,22);
  for (const migration of ['20261213070000_housie_and_game_directory.sql','20261214010000_game_room_ready_and_rematch.sql']) {
    await db.query(await readFile(new URL('../../../supabase/migrations/'+migration,import.meta.url),'utf8'));
  }
  for (const game of ['trivia','housie']) {
    const code=await rpc(0,'game_room_enter',[null,game,randomUUID()]);
    await rpc(1,'game_room_enter',[code]);
    const view=i=>rpc(i,'game_room_view',[code]);
    const setReady=(i,epoch,ready=true)=>rpc(i,'set_game_room_ready',[code,epoch,ready]);
    const launch=async(i,rematch=false)=>rpc(i,'launch_game_room',[code,(await view(i)).revision,rematch]);
    const lobby=await view(1);
    assert.equal(lobby.players.find(p=>p.id===accounts[1].id).ready,false);
    await assert.rejects(setReady(5,lobby.ready_epoch),/Join/);
    await assert.rejects(launch(1),/host/);
    await assert.rejects(launch(0),/online and ready/);
    const ready=await setReady(1,lobby.ready_epoch);
    const retry=await setReady(1,lobby.ready_epoch);
    assert.equal(retry.revision,ready.revision);
    assert.equal((await view(0)).players.find(p=>p.id===accounts[1].id).ready,true);
    await setReady(1,lobby.ready_epoch,false);
    await assert.rejects(launch(0),/online and ready/);
    await setReady(1,lobby.ready_epoch);
    await db.query("update private.game_players set seen_at=now()-interval '2 minutes' where code=$1 and player=$2",[code,accounts[1].id]);
    await assert.rejects(launch(0),/online and ready/);
    await view(1);
    const started=await launch(0);
    assert.equal(started.round,1);
    if(game==='trivia') {
      await rpc(0,'game_room_act',[code,'message',started.revision,'Old match chat']);
    } else {
      const board=await rpc(0,'housie_room',[code,'call',null,null,false,0]);
      assert.equal(board.called.length,1);
    }
    const finished=await rpc(0,'game_room_act',[code,'end',(await view(0)).revision,'']);
    assert.notEqual(finished.ready_epoch,lobby.ready_epoch);
    await assert.rejects(setReady(1,lobby.ready_epoch),/lobby changed/);
    await assert.rejects(launch(0,true),/online and ready/);
    await setReady(1,finished.ready_epoch);
    const latest=await view(0);
    const racers=await Promise.allSettled([0,2].map(async i=>{
      if(i===2){
        const client=await conn();
        await client.query("select set_config('app.user',$1,false)",[accounts[0].id]);
        await client.query('set role authenticated');
        return client.query('select public.launch_game_room($1,$2,true)',[code,latest.revision]);
      }
      return rpc(0,'launch_game_room',[code,latest.revision,true]);
    }));
    assert.equal(racers.filter(r=>r.status==='fulfilled').length,1);
    assert.match(racers.find(r=>r.status==='rejected').reason.message,/changed/);
    const after=await view(1);
    assert.equal(after.code,code);
    assert.equal(after.round,1);
    assert.deepEqual(after.players.map(p=>p.id),lobby.players.map(p=>p.id));
    assert.deepEqual(after.lines,[]);
    if(game==='trivia')assert.equal((await db.query('select count(*)::int as count from private.game_lines where code=$1',[code])).rows[0].count,1,'historical message is preserved');
    if(game==='housie')assert.deepEqual((await rpc(1,'housie_room',[code])).called,[]);
    await db.query('delete from private.game_rooms where code=$1',[code]);
    console.log('PASS ready, away status, same-code rematch and concurrent launch',game);
  }

  for(const {game,mode,minimum:n} of catalog){
    const token=randomUUID(),code=await rpc(0,'game_room_enter',[null,game,token]);
    const view=i=>rpc(i,'game_room_view',[code]);
    const act=async(i,action,value='')=>rpc(i,'game_room_act',[code,action,(await view(i)).revision,value]);
    assert.equal(await rpc(0,'game_room_enter',[null,game,token]),code);
    await assert.rejects(view(5),/Join/);
    await assert.rejects(act(0,'start'),/at least/);
    await Promise.all(accounts.slice(1,n).map((_,i)=>rpc(i+1,'game_room_enter',[code])));
    await assert.rejects(act(1,'start'),/host/);
    const r=await act(0,'start'),actor=accounts.findIndex(a=>a.id===r.actor);
    assert.equal(r.players.length,n);assert.equal(await rpc(1,'game_room_enter',[code]),code);
    await assert.rejects(rpc(5,'game_room_enter',[code]),/started/);
    await assert.rejects(rpc(0,'game_room_act',[code,'end',0,'']),/changed/);
    const raw=(await db.query('select card from private.game_rooms where code=$1',[code])).rows[0].card;
    const send=(i,val)=>act(i,'respond',val);
    if(mode==='poll'||mode==='table'||mode==='vote'){
      await send(0,mode==='poll'?r.options[0]:mode==='vote'?accounts[1].id:'hello');
      await assert.rejects(send(0,'again'),/already/);
      for(let i=1;i<n;i++) await send(i,mode==='poll'?r.options[0]:mode==='vote'?accounts[0].id:'hi');
    } else if(mode==='truths'){
      await send(actor,JSON.stringify({options:['one','two','three'],lie:'2'}));
      const other=(actor+1)%n;
      assert.equal((await view(other)).result,'');assert.equal((await view(other)).lie,undefined);
      await send(other,'2');assert.equal((await view(other)).players.find(p=>p.id===accounts[other].id).score,1);
    } else if(['head','clue','guess'].includes(mode)){
      const guesser=mode==='clue'?(actor+1)%n:actor;
      assert.equal((await view(guesser)).hint,null);
      if(mode!=='guess') assert.equal((await view((guesser+1)%n)).hint,raw.a);
      await assert.rejects(send(guesser,'something incorrect'),/another guess/);await send(guesser,raw.a);
    } else if(mode==='undercover'){
      const roles=await Promise.all(accounts.slice(0,n).map((_,i)=>view(i)));assert.equal(new Set(roles.map(r=>r.secret)).size,2);
      for(let i=0;i<n;i++) await send(i,accounts[i===0?1:0].id);
    } else if(mode==='mafia'){
      const roles=await Promise.all(accounts.slice(0,n).map((_,i)=>view(i)));
      const index=role=>roles.findIndex(r=>r.secret===role);
      const victim=index('Town'),mafia=index('Mafia'),doctor=index('Doctor'),detective=index('Detective');
      await send(mafia,accounts[victim].id);await send(doctor,accounts[victim].id);await send(detective,accounts[mafia].id);
      assert.equal((await view(victim)).phase,'day');assert.match((await view(detective)).insight,/is Mafia/);assert.equal((await view(victim)).insight,null);
      for(let i=0;i<n;i++) await send(i,accounts[i===mafia?victim:mafia].id);
    } else if(mode==='story'){
      for(let i=0;i<n;i++){
        const state=await view(0);await send(accounts.findIndex(a=>a.id===state.actor),'line '+i);
        if(i<n-1) await act(0,'next');
      }
      assert.match((await view(0)).result,/line 0\nline 1/);
    } else if(mode==='pairs'){
      const partner=accounts.findIndex(a=>a.id===r.partner);
      await act(0,'message','private hello');
      assert.equal((await view(partner)).lines.length,1);
      assert.equal((await view(accounts.findIndex((_,i)=>i!==0&&i!==partner))).lines.length,0);
      await act(0,'reveal');await act(0,'next');assert.notEqual((await view(0)).partner,r.partner);await act(0,'reveal');
    } else if(mode==='song'||mode==='word'||mode==='turn'){
      await assert.rejects(send((actor+1)%n,'wrong turn'),/your turn/);
      await send(actor,mode==='song'?r.question+' song':mode==='word'?'apple':'pass');
      if(mode==='word'){
        const next=await act(0,'next');assert.equal(next.result,'apple');
        const active=accounts.findIndex(a=>a.id===next.actor);await assert.rejects(send(active,'banana'),/letter/);
        await db.query("update private.game_rooms set deadline=now()-interval '1 second' where code=$1",[code]);
        await act(active,'timeout');
      }
    } else throw Error('Untested '+game);
    assert.ok(['result','finished'].includes((await view(0)).phase),game);
    if((await view(0)).phase!=='finished') await act(0,'end');
    await act(0,'lobby');await act(0,'leave');
    const afterLeave=await view(1);
    assert.ok(afterLeave.players.some(p=>p.id===afterLeave.host));
    assert.notEqual(afterLeave.host,accounts[0].id);
    await db.query('delete from private.game_rooms where code=$1',[code]);
    console.log('PASS',game);
  }
  const create=await rpc(0,'game_room_enter',[null,'trivia',randomUUID()]);
  const matched=await Promise.all([1,2].map(i=>rpc(i,'game_quick_match',['trivia',randomUUID()])));
  assert.equal(matched[0],matched[1]);assert.notEqual(matched[0],create);
  const shared=matched[0];
  assert.equal((await accounts[1].c.query('select code from public.game_room_updates where code=$1',[shared])).rowCount,1);
  assert.equal((await accounts[0].c.query('select code from public.game_room_updates where code=$1',[shared])).rowCount,0);
  const waiting=await rpc(2,'game_room_view',[shared]);
  const other=waiting.host===accounts[1].id?2:1;
  await assert.rejects(rpc(other,'game_room_act',[shared,'host',waiting.revision,'']),/still here/);
  await db.query("update private.game_players set seen_at=now()-interval '2 minutes' where code=$1 and player=$2",[shared,waiting.host]);
  assert.equal((await rpc(other,'game_room_act',[shared,'host',waiting.revision,''])).host,accounts[other].id);
  console.log('PASS concurrent Quick match, invite-only rooms, membership-filtered realtime and host recovery');
  if(process.env.GAME_BROWSER==='1') await (await import('./online-game-browser.mjs')).checkPhones({accounts,rpc,catalog});
} finally {for(const c of clients) await c.end();if(pg)await pg.stop();if(temp)await rm(temp,{recursive:true,force:true});}
