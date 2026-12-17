// Invoked by online-game-rooms.mjs with GAME_BROWSER=1. Real isolated PostgreSQL
// sessions handle all game requests. Login and unrelated application APIs use fixtures.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium,expect} from '@playwright/test';

export async function checkPhones({accounts,rpc,catalog}) {
  const root=fileURLToPath(new URL('../../out/',import.meta.url));
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    const file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
    if(!file.startsWith(root)) return res.writeHead(403).end();
    try {
      const body=await readFile(file);
      res.writeHead(200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'}).end(body);
    } catch {res.writeHead(404).end();}
  });
  const externalBase=process.env.GAME_TEST_BASE_URL;
  if(!externalBase) await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=externalBase||'http://127.0.0.1:'+server.address().port;
  const origin=new URL(base).origin;
  const cfg=process.env.CHROMIUM_MODULE&&(await import(process.env.CHROMIUM_MODULE)).default;
  let browser;
  try {
    browser=await chromium.launch(cfg?{executablePath:await cfg.executablePath(),args:cfg.args}:
      process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']}:{});
    const phones=[],errors=[];
    const signatures={game_room_enter:['p_code','p_game','p_request'],game_room_view:['p_code'],game_room_act:['p_code','p_action','p_revision','p_value'],game_quick_match:['p_game','p_request'],set_game_room_ready:['p_code','p_epoch','p_ready'],launch_game_room:['p_code','p_revision','p_rematch']};
    for(let i=0;i<2;i++){
      const ctx=await browser.newContext({viewport:{width:i?320:390,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'});
      await ctx.routeWebSocket('wss://**/realtime/**',s=>s.close());
      const id=accounts[i].id, exp=Math.floor(Date.now()/1000)+3600;
      const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
      const session={access_token:encode({alg:'HS256'})+'.'+encode({sub:id,exp,role:'authenticated'})+'.test',
        refresh_token:'fixture',expires_at:exp,expires_in:3600,token_type:'bearer',
        user:{id,email:'player@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{}}};
      await ctx.addInitScript(value=>localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(value)),session);
      await ctx.route('**/*',async route=>{
        const req=route.request(),u=new URL(req.url());if(u.origin===origin)return route.continue();
        const op=u.pathname.split('/').pop();let data=[];
        try{
          if(Object.hasOwn(signatures,op)){
            const body=req.postDataJSON()||{};data=await rpc(i,op,signatures[op].map(k=>body[k]??null));
          } else if(op==='game_room_list') data=(await accounts[i].c.query('select * from public.game_room_list()')).rows;
          else if(op==='me')data={id:accounts[i].id,display_name:'Player '+(i+1),role:'member',city_slug:'jaipur'};
          else if(op==='game_host_directory')data={listed:false,requests:[]};
          else if(op==='my_team_access')data={is_super:false,cities:[]};
          else if(op==='user_private')data={full_name:'Test Player',phone:'0000000000'};
          await route.fulfill({json:data??null});
        } catch(e){await route.fulfill({status:400,json:{message:e.message}});}
      });
      const p=await ctx.newPage();p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});phones.push(p);
    }
    const [host,guest]=phones;
    await host.goto(base+'/game/?id=trivia');
    const playLink=host.getByRole('link',{name:/play online with friends/i});
    await expect(playLink).toHaveAttribute('href',/\/play\/\?game=trivia$/);
    await host.goto(new URL(await playLink.getAttribute('href'),origin).href);
    await host.getByRole('button',{name:'Create friends’ room'}).click();
    await expect(host.getByText(/Room [A-F0-9]{8}/)).toBeVisible();const code=new URL(host.url()).searchParams.get('room');
    await guest.goto(base+'/play/?invite='+code);
    await guest.getByRole('button',{name:'Join room',exact:true}).click();
    await expect(host.getByRole('heading',{name:'2 players joined'})).toBeVisible({timeout:12000});
    const start=host.getByRole('button',{name:'Start game',exact:true});
    await expect(start).toBeDisabled();
    const ready=guest.getByRole('button',{name:'I’m ready',exact:true});
    await ready.click();
    await expect(ready).toHaveAttribute('aria-pressed','true');
    await expect(start).toBeEnabled({timeout:12000});
    await start.click();
    await expect(guest.getByLabel('Your guess')).toBeVisible({timeout:12000});
    const draft=guest.getByLabel('Your guess');
    await draft.fill('Draft guess');
    await guest.goBack();
    const exit=guest.getByRole('alertdialog',{name:'Are you sure you want to exit?'});
    await expect(exit).toBeVisible();
    await exit.getByRole('button',{name:'Keep playing'}).click();
    await expect(draft).toHaveValue('Draft guess');

    await host.getByLabel('Message',{exact:true}).fill('Ready to play');
    await host.getByRole('button',{name:'Send message'}).click();
    await expect(guest.getByText('Ready to play',{exact:false})).toBeVisible({timeout:12000});
    await expect(draft).toHaveValue('Draft guess');

    await guest.goBack();
    await exit.getByRole('button',{name:'Continue to exit'}).click();
    const finalExit=guest.getByRole('alertdialog',{name:'Exit this game now?'});
    await expect(draft).toHaveValue('Draft guess');
    await finalExit.getByRole('button',{name:'Exit game'}).click();
    await expect(guest).toHaveURL(base+'/play/?invite='+code);
    await expect(host.getByRole('heading',{name:'2 players joined'})).toBeVisible();
    await guest.getByRole('button',{name:'Join room',exact:true}).click();
    await expect(draft).toBeVisible();
    await guest.reload();
    await expect(draft).toBeVisible();
    await host.getByRole('button',{name:'Reveal answer'}).click();
    await expect(guest.getByRole('heading',{name:'Round 1 result'})).toBeVisible({timeout:12000});
    await host.getByRole('button',{name:'Next round'}).click();
    await expect(guest.getByLabel('Your guess')).toBeVisible({timeout:12000});
    host.once('dialog', dialog=>dialog.accept());
    await host.getByRole('button',{name:'End game',exact:true}).click();
    const rematch=host.getByRole('button',{name:'Rematch',exact:true});
    await expect(rematch).toBeDisabled();
    await guest.getByRole('button',{name:'Ready for rematch',exact:true}).click();
    await expect(rematch).toBeEnabled({timeout:12000});
    await rematch.click();
    await expect(guest.getByLabel('Your guess')).toBeVisible({timeout:12000});
    expect(new URL(guest.url()).searchParams.get('room')).toEqual(code);
    expect(await guest.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await guest.goto(base+'/play/');
    await expect(guest.getByRole('link',{name:new RegExp(code)})).toBeVisible();
    const options=guest.getByRole('combobox',{name:'Game',exact:true}).locator('option');
    expect((await options.evaluateAll(items=>items.map(option=>option.value))).sort()).toEqual(
      [...catalog.map(({game})=>game),'housie','secret-santa'].sort());

    for(const {game,minimum} of catalog) {
      const roomCode=await rpc(0,'game_room_enter',[null,game,randomUUID()]);
      await Promise.all(Array.from({length:minimum-1},(_,i)=>rpc(i+1,'game_room_enter',[roomCode])));
      await Promise.all([host,guest].map(page=>page.goto(base+'/play/?room='+roomCode)));
      const stateBeforeStart=await rpc(0,'game_room_view',[roomCode]);
      await Promise.all(Array.from({length:minimum-1},(_,i)=>rpc(i+1,'set_game_room_ready',[roomCode,stateBeforeStart.ready_epoch,true])));
      await host.getByRole('button',{name:'Start game',exact:true}).click();
      await Promise.all([host,guest].map(page=>expect(page.getByText('Round 1',{exact:true})).toBeVisible({timeout:12000})));
      const state=await rpc(0,'game_room_view',[roomCode]);
      await rpc(0,'game_room_act',[roomCode,'end',state.revision,'']);
      await expect(guest.getByRole('heading',{name:'Game finished',exact:true})).toBeVisible({timeout:12000});
      console.log('PASS host and guest browser round',game);
    }
    expect(errors).toEqual([]);
    console.log('PASS 2 independent mobile browsers backed by PostgreSQL: direct game entry, invite, roster, host start, chat, draft preservation, Back confirmation, rejoin, refresh, shared result, next round, room recovery, 320px layout and every catalogue choice');
  } finally {await browser?.close();if(server.listening)await new Promise(resolve=>server.close(resolve));}
}
