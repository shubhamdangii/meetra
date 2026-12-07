/* Isolated production-browser game checks. All external traffic is mocked: no live writes. */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { chromium, expect } = require('@playwright/test');
const base = process.env.GAMES_BASE_URL || 'http://127.0.0.1:3131';
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../../src/lib/games.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} }; new Function('exports', 'module', source)(mod.exports, mod);
const { DECKS, PARTY } = mod.exports;
const names = ['Asha', 'Bilal', 'Chirag', 'Divya', 'Esha', 'Farah'];
let checks = 0;
async function check(name, fn) { if (process.env.GAMES_FILTER && !new RegExp(process.env.GAMES_FILTER).test(name)) return; await fn(); checks++; console.log('PASS', name); }
(async () => {
  const http = require('node:http');
  const root = path.resolve(__dirname, '../../out');
  const server = http.createServer((req, res) => {
    let name = decodeURIComponent(new URL(req.url, base).pathname); if (name.endsWith('/')) name += 'index.html';
    const file = path.resolve(root, '.' + name);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    const mime = {'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
    fs.readFile(file, (err, data) => { res.writeHead(err ? 404 : 200, {'Content-Type':mime[path.extname(file)] || 'application/octet-stream'}); res.end(err ? 'Not found' : data); });
  });
  if (!process.env.GAMES_BASE_URL) await new Promise(r => server.listen(3131, '127.0.0.1', r));
  const options = { headless: true };
  if (process.env.CHROMIUM_EXECUTABLE) options.executablePath = process.env.CHROMIUM_EXECUTABLE;
  if (process.env.CHROMIUM_MODULE) { const c = (await import(process.env.CHROMIUM_MODULE)).default; options.executablePath = await c.executablePath(); options.args = c.args; }
  const browser = await chromium.launch(options);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', route => {
    const url = route.request().url();
    return url.startsWith(base) ? route.continue() : route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  const page = await context.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const click = async name => { await button(name).click(); if (await page.locator('.gm-card').count()) await expect(page.locator('.gm-card')).toHaveCount(1); };
  async function open(id, roster = names) {
    await page.goto(`${base}/games/`);
    await page.evaluate(n => { sessionStorage.clear(); localStorage.setItem('mt-players', JSON.stringify(n)); localStorage.removeItem('mt-santa'); }, roster);
    await page.goto(`${base}/game/?id=${id}`);
    await expect(page.locator('.gm-setup')).toBeVisible();
  }
  async function start(id, roster) { await open(id, roster); await click('▶ Start'); }
  async function noOverflow() { expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1); }
  async function secrets() {
    for (const n of names) { await click(`I'm ${n}, show me`); await expect(page.locator('.gm-word')).toBeVisible(); await click('Got it, hide'); await expect(page.locator('.gm-word')).toHaveCount(0); }
  }
  await check('Online Santa: five isolated sessions, room lifecycle and account privacy (mock API)', async()=>{
    const roomId='10000000-0000-4000-8000-000000000001';
    const ids=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000005'];
    let room=null; const players=[]; let pairs=[]; let draws=0,creates=0,leaves=0;let leaveFail=false,listFail=0,loadFail=false,revealed=false;const requests=[];
    const redeal=()=>{const active=players.filter(p=>p.status==='active'&&p.joined_round<=room.current_round);pairs=active.map((p,i)=>({giver_id:p.user_id,receiver_id:active[(i+1)%active.length].user_id}));};
    async function actor(index){
      const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
      let uid=ids[index]; let display=['Host','Pia','Raj','Late','Queued'][index];
      await ctx.routeWebSocket('**/*', socket => socket.close());
      await ctx.addInitScript(({uid,display})=>{
        const b=v=>btoa(JSON.stringify(v)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
        const user={id:uid,aud:'authenticated',role:'authenticated',email:`${display}@example.invalid`,user_metadata:{full_name:display},app_metadata:{provider:'google'},created_at:new Date().toISOString()};
        localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify({access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:uid,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test-signature`,refresh_token:'isolated-test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user}));
      },{uid,display});
      await ctx.route('**/*',async route=>{
        const req=route.request();const url=new URL(req.url());if(req.url().startsWith(base))return route.continue();
        let data=[]; let status=200;const op=url.pathname.split('/').pop();const body=req.postDataJSON?.()||{};
        const player=()=>({game_id:roomId,user_id:uid,name:display,status:'active',joined_round:1,joined_at:new Date().toISOString(),last_seen_at:new Date().toISOString(),can_rejoin:false});
        if(op==='me')data={id:uid,display_name:display,role:'member',is_host:false,avatar_url:'test.png',city_slug:'jaipur',profile_complete:true};
        else if(op==='my_team_access')data={is_super:false,cities:[]};
        else if(op==='user_private')data=[{full_name:display,phone:'0000000000'}];
        else if(op==='santa_create'){creates++;listFail=1;room={id:roomId,code:'ABC234',host_id:uid,title:body.p_title,budget:body.p_budget,theme:body.p_theme,reveal_at:body.p_reveal_at,drawn_at:null,created_at:new Date().toISOString(),current_round:1,join_open:false,join_until:null};players.push(player());data='ABC234';}
        else if(op==='santa_join'){
          if(body.p_code==='ABC234'){if(room.drawn_at){if(!room.join_open){status=400;data={message:'Joining closed'}}else{requests.push({game_id:roomId,user_id:uid,name:display,status:'pending',requested_at:new Date().toISOString()});data=roomId;}}else{if(!players.some(p=>p.user_id===uid))players.push(player());data=roomId;}}
          else{status=400;data={message:'Game not found',code:'P0001'};}
        }
        else if(op==='santa_draw'){draws++;room.drawn_at=new Date().toISOString();redeal();data=null;}
        else if(op==='santa_games'){if((!url.searchParams.has('id')&&listFail>0)||loadFail){if(!loadFail)listFail--;status=500;data={message:'Room temporarily unavailable'};}else data=room?[room]:[];}
        else if(op==='santa_join_requests')data=uid===ids[0]?requests:requests.filter(r=>r.user_id===uid);
        else if(op==='santa_join_window'){room.join_open=body.p_open;room.join_until=body.p_open?new Date(Date.now()+600000).toISOString():null;if(!body.p_open)requests.filter(r=>r.status==='pending').forEach(r=>r.status='rejected');data=null;}
        else if(op==='santa_decide_join'){const r=requests.find(r=>r.user_id===body.p_user);r.status=body.p_decision==='current'?'accepted_current':body.p_decision==='next'?'queued_next':'rejected';if(body.p_decision!=='reject'){players.push({game_id:roomId,user_id:r.user_id,name:r.name,status:'active',joined_round:room.current_round+(body.p_decision==='next'?1:0),joined_at:new Date().toISOString(),last_seen_at:new Date().toISOString(),can_rejoin:false});if(body.p_decision==='current')redeal();}data=null;}
        else if(op==='santa_leave'){leaves++;if(leaveFail){status=500;data={message:'Leave failed'};}else{players.find(p=>p.user_id===(body.p_user||uid)).status='left';data=null;}}
        else if(op==='santa_start_next_round'){room.current_round++;room.reveal_at=body.p_reveal_at;revealed=false;redeal();data=null;}
        else if(op==='santa_players')data=players;
        else if(op==='santa_pairs')data=uid===ids[0]||revealed?pairs:pairs.filter(p=>p.giver_id===uid);
        else if(op==='santa_status')data=[{revealed,server_now:new Date().toISOString(),current_round:room?.current_round||1,draw_status:revealed?'completed':room?.drawn_at?'in_progress':'not_started',join_open:!!room?.join_open,join_until:room?.join_until,pending_requests:requests.filter(r=>r.status==='pending').length,my_request_status:requests.find(r=>r.user_id===uid)?.status||null}];
        else if(op==='santa_heartbeat')data=null;
        return route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      });
      const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(`${base}/santa/`);return{ctx,p,changeAccount:async(next)=>{uid=ids[next];display=['Host','Pia','Raj','Late','Queued'][next];await p.evaluate(({uid,display})=>{const key='sb-eqzwolwhecotwiphmjrd-auth-token';const oldValue=localStorage.getItem(key),s=JSON.parse(oldValue);const b=v=>btoa(JSON.stringify(v)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');s.user.id=uid;s.user.email=`${display}@example.invalid`;s.access_token=`${b({alg:'HS256',typ:'JWT'})}.${b({sub:uid,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test-signature`;const newValue=JSON.stringify(s);localStorage.setItem(key,newValue);const channel=new BroadcastChannel(key);channel.postMessage({event:'SIGNED_IN',session:s});channel.close();},{uid,display});}};
    }
    const host=await actor(0);await host.p.getByLabel('Game name',{exact:true}).fill('Tomorrow friends');await host.p.getByRole('button',{name:'Create game',exact:true}).dblclick();await expect(host.p.getByRole('alert').filter({hasText:'Game created. Code: ABC234'})).toBeVisible();await host.p.getByRole('button',{name:'Open created game',exact:true}).click();expect(creates).toBe(1);console.log('PASS room creation retry reopens the same room');
    await expect(host.p.getByRole('heading',{name:'1 player joined'})).toBeVisible();
    const guests=[];
    for(let i=1;i<3;i++){const g=await actor(i);await g.p.getByLabel('Game code',{exact:true}).fill('BAD234');await g.p.getByRole('button',{name:'Join',exact:true}).click();await expect(g.p.getByRole('alert').filter({hasText:'Game not found'})).toBeVisible();await g.p.getByLabel('Game code',{exact:true}).fill('ABC234');await g.p.getByRole('button',{name:'Join',exact:true}).click();await expect(g.p.getByText('The host draws names once everyone has joined.',{exact:true})).toBeVisible();await expect(g.p.getByRole('button',{name:/Draw names for/})).toHaveCount(0);guests.push(g);}
    await host.p.reload();await host.p.getByRole('button',{name:'Draw names for 3',exact:true}).dblclick();await expect(host.p.getByRole('button',{name:'Show who I gift',exact:true})).toBeVisible();expect(draws).toBe(1);
    const guest=guests[0];await guest.p.reload();await guest.p.getByRole('button',{name:'Show who I gift',exact:true}).click();await expect(guest.p.locator('.santa-name')).toHaveText('Raj');await guest.p.getByRole('button',{name:'Hide',exact:true}).click();await expect(guest.p.locator('.santa-name')).toHaveCount(0);
    await expect(guest.p.getByRole('button',{name:/Show all.*pairs/})).toHaveCount(0);await guest.p.reload();await expect(guest.p.locator('.santa-name')).toHaveCount(0);await guest.p.getByRole('button',{name:'Show who I gift',exact:true}).click();await expect(guest.p.locator('.santa-name')).toHaveText('Raj');
    for(const width of[320,1366]){await host.p.setViewportSize({width,height:844});expect(await host.p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);}await host.p.setViewportSize({width:390,height:844});
    console.log('PASS host draw, separate-player private assignment, reconnect and responsive room layout');
    const late=await actor(3);await late.p.getByLabel('Game code',{exact:true}).fill('ABC234');await late.p.getByRole('button',{name:'Join',exact:true}).click();await expect(late.p.getByRole('alert').filter({hasText:'Joining closed'})).toBeVisible();
    await host.p.getByRole('button',{name:'Open joining',exact:true}).click();await late.p.getByRole('button',{name:'Join',exact:true}).click();await expect(late.p.getByText('The host has your request.',{exact:true})).toBeVisible();await host.p.reload();await host.p.getByRole('button',{name:'Add to this draw',exact:true}).click();await host.p.getByRole('button',{name:'Re-shuffle this draw',exact:true}).click();await expect.poll(()=>pairs.length).toBe(4);await late.p.reload();await expect(late.p.getByRole('button',{name:'Show who I gift',exact:true})).toBeVisible();console.log('PASS closed join rejected; host accepts late player with complete reshuffle');
    const queued=await actor(4);await queued.p.getByLabel('Game code',{exact:true}).fill('ABC234');await queued.p.getByRole('button',{name:'Join',exact:true}).click();await host.p.reload();await host.p.getByRole('button',{name:'Next round',exact:true}).click();await queued.p.reload();await expect(queued.p.getByText('You’re in for the next round.',{exact:true})).toBeVisible();await expect(queued.p.locator('#main').getByRole('button',{name:'Leave room',exact:true})).toBeVisible();await expect(queued.p.getByRole('button',{name:'Show who I gift',exact:true})).toHaveCount(0);expect(pairs.length).toBe(4);console.log('PASS queued player preserves the current draw');
    leaveFail=true;await guest.p.locator('#main').getByRole('button',{name:'Leave room',exact:true}).click();await guest.p.getByRole('alertdialog').getByRole('button',{name:'Leave room',exact:true}).click();await expect(guest.p.getByText('Leave failed',{exact:true})).toBeVisible();expect(guest.p.url()).toContain('game=');leaveFail=false;await guest.p.locator('#main').getByRole('button',{name:'Leave room',exact:true}).click();await guest.p.getByRole('alertdialog').getByRole('button',{name:'Leave room',exact:true}).click();await expect(guest.p.getByRole('heading',{name:'Join a game',exact:true})).toBeVisible();console.log('PASS guest can leave and failed leave never navigates away');
    loadFail=true;await late.p.reload();await expect(late.p.getByRole('button',{name:'Retry',exact:true})).toBeVisible();loadFail=false;await late.p.getByRole('button',{name:'Retry',exact:true}).click();await expect(late.p.getByRole('button',{name:'Show who I gift',exact:true})).toBeVisible();console.log('PASS room loading failure recovers with Retry');
    await host.p.locator('#main').getByRole('button',{name:'Leave room',exact:true}).click();await host.p.getByRole('alertdialog').getByRole('button',{name:'Leave room',exact:true}).click();await expect(host.p.getByRole('heading',{name:'Host a game',exact:true})).toBeVisible();await host.p.goto(`${base}/santa/?game=${roomId}`);await expect(host.p.getByRole('heading',{name:'Room status',exact:true})).toBeVisible();await expect(host.p.getByText('Host settings',{exact:true})).toBeVisible();console.log('PASS host leaves participation and retains room controls');
    revealed=true;await host.p.reload();await host.p.getByRole('button',{name:/Draw round 2/}).click();await host.p.getByRole('button',{name:'Draw next round',exact:true}).click();await expect.poll(()=>room.current_round).toBe(2);expect(pairs.length).toBe(3);expect(pairs.every(p=>p.giver_id!==p.receiver_id)).toBe(true);await queued.p.reload();await expect(queued.p.getByRole('button',{name:'Show who I gift',exact:true})).toBeVisible();console.log('PASS next round includes queued players and excludes departed players');
    await host.p.getByRole('button',{name:/Show all.*pairs/}).click();await expect(host.p.locator('.santa-pairs')).toBeVisible();await host.changeAccount(2);await expect(host.p.getByText('Host settings',{exact:true})).toHaveCount(0);await expect(host.p.locator('.santa-pairs')).toHaveCount(0);await expect(host.p.getByRole('button',{name:'Show who I gift',exact:true})).toBeVisible();console.log('PASS account switch hides prior host controls and pairs');
    for(const a of[host,...guests,late,queued])await a.ctx.close();
  });

  expect(errors).toEqual([]);
  console.log(`${checks} production-browser checks passed; all external traffic mocked`);
  await browser.close(); server.close();
})().catch(e=>{console.error(e);process.exit(1)});
