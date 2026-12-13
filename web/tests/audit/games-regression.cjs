/* Isolated production-browser game checks. All external traffic is mocked: no live writes. */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { chromium, expect } = require('@playwright/test');
const base = process.env.GAMES_BASE_URL || 'http://127.0.0.1:3131';
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../../src/lib/games.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} }; new Function('exports', 'module', source)(mod.exports, mod);
const { DECKS, PARTY } = mod.exports;
const extraSource = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../../src/lib/extra-games.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const extraModule = { exports: {} }; new Function('exports', 'module', extraSource)(extraModule.exports, extraModule);
const { EXTRA_GAMES } = extraModule.exports;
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
  await check('all game cards have playable links and the original games have full rules at 390px', async () => {
    await page.goto(`${base}/games/`);
    await expect(page.locator('.deck-tile')).toHaveCount(DECKS.length + PARTY.length + EXTRA_GAMES.length);
    for (const game of [...DECKS, ...PARTY, ...EXTRA_GAMES]) {
      await expect(page.locator(`.deck-tile[href="/games/${game.id}/"] img`)).toHaveCount(1);
    }
    for (const game of [...DECKS, ...PARTY]) {
      await open(game.id);
      await page.locator('.gm-how summary').click();
      await expect(page.getByRole('heading', { name: 'Rules & scoring', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Do', exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Don’t', exact: true })).toBeVisible();
      await noOverflow();
    }
  });
  await check('Back during a local game asks before exit and preserves the active round', async () => {
    await start('trivia');
    const round = page.locator('.gm-play');
    const question = await round.locator('h2').first().textContent();
    const dialog = page.getByRole('alertdialog', { name: 'Are you sure you want to exit?' });
    await page.goBack();
    await expect(dialog).toBeVisible();
    await page.evaluate(() => {
      window.addEventListener('popstate', () => { document.documentElement.dataset.checkedBack = 'true'; }, { once: true });
    });
    await page.goBack();
    await expect(page.locator('html')).toHaveAttribute('data-checked-back', 'true');
    await expect(dialog).toHaveCount(1);
    await button('Keep playing').click();
    await expect(dialog).toBeHidden();
    await expect(round.locator('h2').first()).toHaveText(question);

    await page.getByRole('link', { name: '‹ All games', exact: true }).click();
    await expect(dialog).toBeVisible();
    await button('Keep playing').click();
    await expect(round.locator('h2').first()).toHaveText(question);

    const finalPrompt = page.getByRole('alertdialog', { name: 'Exit this game now?' });
    await page.goBack();
    await dialog.getByRole('button', { name: 'Continue to exit' }).click();
    await finalPrompt.getByRole('button', { name: 'Keep playing' }).click();
    await expect(round.locator('h2').first()).toHaveText(question);

    await page.goBack();
    await dialog.getByRole('button', { name: 'Continue to exit' }).click();
    await finalPrompt.getByRole('button', { name: 'Exit game' }).click();
    await expect(page).toHaveURL(base + '/games/');
    await page.goto(base + '/game/?id=trivia');
    await expect(page.locator('.gm-play h2').first()).toHaveText(question);
  });
  await check('New games play through and keep local progress after navigation', async () => {
    async function native(id, label = 'Play now') {
      await page.goto(`${base}/games/`);
      await page.evaluate(() => sessionStorage.clear());
      await page.goto(`${base}/games/${id}/`);
      await button(label).click();
    }
    await native('housie', 'Open paper-ticket caller');
    await button('Call next number').click();
    await button('Call next number').click();
    await page.reload();
    await expect(page.getByText('2 of 90 called', { exact: true })).toBeVisible();

    await native('memory-match');
    const cards = page.locator('.mg-memory button');
    const symbols = await page.evaluate(() => JSON.parse(sessionStorage.getItem('minglos-round:v1:memory-match:memory.cards')).value);
    for (const symbol of new Set(symbols)) {
      for (const [index, item] of symbols.entries()) {
        if (item === symbol) await cards.nth(index).click();
      }
    }
    await expect(page.getByText(/All eight pairs in 8 moves/)).toBeVisible();

    await native('word-scramble');
    await page.getByLabel('Your word').fill('chai');
    await button('Check answer').click();
    await expect(page.getByText('Correct!', { exact: true })).toBeVisible();
    await button('Next word').click();
    await page.goBack();
    await button('Keep playing').click();
    await page.reload();
    await expect(page.getByText('Hint · A plan to meet people')).toBeVisible();

    await native('sketch-bot');
    await page.getByLabel('Players').selectOption('4');
    for (let round = 1; round <= 4; round++) {
      await button(`Reveal prompt for player ${round}`).click();
      const surface = page.getByLabel('Drawing surface');
      await surface.scrollIntoViewIfNeeded();
      const box = await surface.boundingBox();
      await page.mouse.move(box.x + 20, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + 100, box.y + 90, { steps: 10 });
      await page.mouse.up();
      if (round === 1) await page.reload();
      const prompt = await page.getByText(/Private prompt · Draw a /).textContent();
      await button('Pass to guessers').click();
      await page.getByLabel('Team guess').fill(prompt.split('Draw a ')[1].slice(0, -1));
      await button('Reveal result').click();
      await expect(page.getByText(/Team guessed right/)).toBeVisible();
    }
    await expect(button('Play again')).toBeVisible();
  });
  await check('corrupt names do not crash; duplicate names and minimum player count enforced', async () => {
    await open('undercover', []); await expect(button('▶ Start')).toBeDisabled();
    await page.evaluate(() => localStorage.setItem('mt-players', JSON.stringify({bad:true}))); await page.reload();
    await expect(page.locator('.gm-names button')).toHaveCount(0);
    for (const n of ['Asha','asha','Bilal','Chirag','Divya']) { await page.getByLabel('Player name', { exact: true }).fill(n); await click('+ Add'); }
    await expect(page.locator('.gm-names button')).toHaveCount(4); await expect(button('▶ Start')).toBeEnabled();
  });
  for (const d of DECKS) await check(`${d.name}: complete deck, skip/back, count, reload and reshuffle`, async () => {
    await open(d.id); await page.getByRole('button', {name:/Start playing/}).click();
    const first = await page.locator('.gm-q').innerText();
    await click('Next card →'); await page.reload(); await expect(page.locator('.gm-card-top')).toContainText('02');
    await click('Previous card'); await expect(page.locator('.gm-q')).toHaveText(first);
    await click('Next card →'); await click('⏭ Skip');
    for (let i=3;i<d.cards.length;i++) await click('Next card →');
    await click('Next card →');
    await expect(page.getByText('Deck finished!', {exact:true})).toBeVisible();
    await expect(page.getByText(`${d.cards.length-1} cards answered. Shuffle and go again?`, {exact:true})).toBeVisible();
    await click('Shuffle again'); await expect(page.locator('.gm-card-top')).toContainText('01');
  });
  await check('Undercover: hidden secrets, refresh same deal, town win and new deal', async () => {
    await start('undercover'); await click("I'm Asha, show me"); const word=await page.locator('.gm-word').innerText();
    await page.reload(); await expect(page.locator('.gm-word')).toHaveCount(0); await click("I'm Asha, show me"); await expect(page.locator('.gm-word')).toHaveText(word); await click('Got it, hide');
    for(const n of names.slice(1)){ await click(`I'm ${n}, show me`); await click('Got it, hide'); }
    const spy=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('minglos-round:v1:undercover:engine.Undercover.deal')).value.who);
    await click(`Vote out ${spy}`); await expect(page.getByRole('heading', {name:/Town wins/})).toBeVisible();
    await click('New round'); await expect(button("I'm Asha, show me")).toBeVisible(); await secrets();
    const newSpy=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('minglos-round:v1:undercover:engine.Undercover.deal')).value.who);
    for(const n of names.filter(n=>n!==newSpy).slice(0,3)) await click(`Vote out ${n}`);
    await expect(page.getByRole('heading',{name:/Undercover wins/})).toBeVisible();
  });
  await check('Mafia: full role deal, narrator controls, hide roles and redeal', async () => {
    await start('mafia'); await secrets(); await expect(page.getByRole('heading',{name:'Narrator script 🎙️'})).toBeVisible();
    await click('Narrator only: show all roles'); await expect(page.locator('.gm-roles .tag')).toHaveCount(6);
    await click('Hide roles'); await expect(page.locator('.gm-roles .tag')).toHaveCount(0);
    await click('Deal new roles'); await expect(button("I'm Asha, show me")).toBeVisible();
  });
  await check('Secret Vote: private handover, exactly one vote each, results and reset', async () => {
    await start('secret-vote');
    for(const n of names){ await click(`I'm ${n}, let me vote`); await click('Asha'); await expect(page.locator('.gm-vote')).toHaveCount(0); }
    await expect(page.locator('.gm-bar').first()).toHaveText(/Asha6/); await page.reload(); await expect(page.locator('.gm-bar').first()).toHaveText(/Asha6/);
    await click('Next question'); await expect(button("I'm Asha, let me vote")).toBeVisible();
  });
  await check('Trivia keeps the same question and revealed answer through reload',async()=>{
    await start('trivia');const question=await page.locator('.gm-q').textContent();await click('Reveal answer');const answer=await page.locator('.gm-answer').textContent();await page.reload();await expect(page.locator('.gm-q')).toHaveText(question);await expect(page.locator('.gm-answer')).toHaveText(answer);await click('Nobody');const next=await page.locator('.gm-q').textContent();await page.reload();await expect(page.locator('.gm-q')).toHaveText(next);await expect(button('Reveal answer')).toBeVisible();
  });
  for(const id of ['taboo','dumb-charades'])await check(`${id}: reload preserves the current word and next-card sequence`,async()=>{
    await start(id);if(!global.gameClockInstalled){await page.clock.install();global.gameClockInstalled=true;}await page.getByRole('button',{name:/Team A: start/}).click();
    const seen=[];for(let i=0;i<4;i++){await expect(page.locator('.gm-word')).toBeVisible();seen.push(await page.locator('.gm-word').textContent());await click('✅ Got it');}
    const current=await page.locator('.gm-word').textContent();await page.reload();await expect(page.locator('.gm-word')).toHaveText(current);const saved=await page.evaluate(id=>JSON.parse(sessionStorage.getItem(`minglos-round:v1:${id}:engine.TeamRound.position`)).value,id);expect(saved).toBe(4);await click('⏭ Skip / buzz');const cursor=await page.evaluate(id=>JSON.parse(sessionStorage.getItem(`minglos-round:v1:${id}:engine.TeamRound.position`)).value,id);expect(cursor).toBe(5);expect(seen).not.toContain(await page.locator('.gm-word').textContent());await page.clock.resume();
  });
  await check('Table Trivia: scoring, first to seven, winner survives reload and rematch', async () => {
    await start('trivia');
    for(let i=0;i<7;i++){await click('Reveal answer'); await click('Team A ✓');}
    await expect(page.getByRole('heading', {name:/Team A wins 7–0/})).toBeVisible(); await page.reload(); await expect(page.getByRole('heading',{name:/Team A wins 7–0/})).toBeVisible();
    await click('Play again'); await expect(page.locator('.gm-score')).toHaveText('Team A0Team B0');
  });
  await check('Story Chain: two turns each, full story, refresh and new story', async () => {
    await start('story-chain');
    for(let i=0;i<12;i++){ await page.locator('textarea').fill(`Story line ${i+1}`); await click('Add & pass →'); }
    await expect(page.getByRole('heading',{name:'The whole story 📜'})).toBeVisible(); await expect(page.locator('.gm-script li')).toHaveCount(13);
    await page.reload(); await expect(page.locator('.gm-script li')).toHaveCount(13); await click('New story'); await expect(page.locator('textarea')).toHaveValue('');
  });
  await check('Speed Friending: all pairs meet once, end screen and restart', async () => {
    await start('speed-friending'); const pairs=[];
    for(let i=0;i<5;i++){ pairs.push(...await page.locator('.gm-pairs .tag').allTextContents()); await click('Next round →'); }
    expect(new Set(pairs.map(p=>p.split(' ↔ ').sort().join('|'))).size).toBe(15);
    await expect(page.getByRole('heading',{name:'Everyone has met everyone 🎉'})).toBeVisible(); await click('Start over'); await expect(page.getByText('Round 1 of 5',{exact:true})).toBeVisible();
  });
  await check('Word Chain: wrong letter, repeat elimination, deadline elimination and replay', async () => {
    await start('word-chain',names.slice(0,3)); await page.locator('.gm-themes button').first().click();
    await page.getByLabel('Your word').fill('apple'); await click('Next →');
    await page.getByLabel('Your word').fill('banana'); await click('Next →'); await expect(page.getByRole('status')).toContainText('start with E');
    await page.getByLabel('Your word').fill('elephant'); await click('Next →');
    await page.getByLabel('Your word').fill('tuna'); await click('Next →');
    await page.getByLabel('Your word').fill('apple'); await click('Next →'); await expect(page.getByRole('status')).toContainText('already said');
    await page.waitForTimeout(10500); await expect(page.getByRole('heading',{name:/wins!/})).toBeVisible();
    await click('Play again'); await expect(page.getByRole('heading',{name:'Pick a theme'})).toBeVisible();
  });
  await check('Secret Santa: complete private draw, same assignments after refresh and guarded redraw', async () => {
    await start('secret-santa'); await click('🎁 Draw names for 6'); const recipients=[];
    for(const n of names){ await page.locator('.ss-name',{hasText:n}).click(); await click(`I'm ${n}, show me`); const to=await page.locator('.ss-reveal .gm-word').innerText(); expect(to).not.toBe(n); recipients.push(to); await click('Got it, hide'); await expect(page.locator('.ss-reveal')).toHaveCount(0); }
    expect(new Set(recipients).size).toBe(6); await page.reload(); await expect(page.getByRole('heading',{name:'Everyone knows their person 🎉'})).toBeVisible();
    await click('🔀 New draw'); await click('Keep this draw'); await expect(page.locator('.ss-name')).toHaveCount(6);
  });
  await check('Round reset confirmation, fresh scores and offline local play', async()=>{
    await start('trivia'); await click('Reveal answer'); await click('Team A ✓');
    page.once('dialog',d=>d.dismiss()); await page.locator('.gm-mini-head .pill').click(); await expect(page.locator('.gm-play')).toBeVisible();
    page.once('dialog',d=>d.accept()); await page.locator('.gm-mini-head .pill').click(); await expect(page.locator('.gm-setup')).toBeVisible();
    await click('▶ Start'); await expect(page.locator('.gm-score')).toHaveText('Team A0Team B0');
    await context.setOffline(true); await click('Reveal answer'); await click('Team B ✓'); await expect(page.locator('.gm-score')).toHaveText('Team A0Team B1'); await context.setOffline(false);
  });
  for(const id of ['heads-up','hot-seat','taboo','dumb-charades','antakshari']) await check(`${id}: timer expiry, no late scores, next turn`, async()=>{
    await start(id); if (!global.gameClockInstalled) { await page.clock.install(); global.gameClockInstalled=true; }
    if(id==='heads-up'){await page.locator('.gm-cats button').first().click(); await page.clock.fastForward(3000); await expect(page.locator('.gm-ring')).toBeVisible(); await click('✅ Got it');}
    if(id==='hot-seat'){await click('🔥 Start 60 seconds'); await click('Next question →');}
    if(id==='taboo'||id==='dumb-charades'){await page.getByRole('button',{name:/Team A: start/}).click(); await click('✅ Got it');}
    if(id==='antakshari'){await click('Start 30s'); await page.getByLabel('Next starting letter').fill('म'); await click('🎶 Sang it!'); await expect(page.locator('.gm-letter')).toHaveText('म'); await click('Start 30s');}
    await page.clock.fastForward(100000);
    if(id==='heads-up')await expect(button('Next player')).toBeVisible();
    if(id==='hot-seat')await expect(button('Next question →')).toBeDisabled();
    if(id==='taboo'||id==='dumb-charades'){await expect(button('✅ Got it')).toHaveCount(0); await page.getByRole('button',{name:/Time! Switch to Team B/}).click(); await page.getByRole('button',{name:/Team B: start/}).click();}
    if(id==='antakshari'){await expect(button('🎶 Sang it!')).toBeDisabled(); await click('✕ Missed'); await expect(button('Start 30s')).toBeVisible();}
    await page.clock.resume();
  });
  for(const id of ['would-you-rather','emoji-charades','two-truths','spin']) await check(`${id}: advance and recovery`, async()=>{
    await start(id);
    if(id==='would-you-rather')await click('Next →');
    if(id==='emoji-charades'){await click('Reveal answer'); await click('Next →');}
    if(id==='two-truths'){const who=await page.locator('.gm-card-in h2').innerText();await click('Next player →');await expect(page.locator('.gm-card-in h2')).not.toHaveText(who);}
    if(id==='spin'){await page.getByRole('button',{name:'Spin the bottle',exact:true}).click();await expect(button('Spin again')).toBeVisible();}
    await page.reload(); await expect(page.locator('.gm-play')).toBeVisible(); await noOverflow();
  });
  await check('320px layout with long names, tablet and desktop; unknown game recovers',async()=>{
    for(const width of [320,768,1440]){await page.setViewportSize({width,height:900});await open('spin',names.map(n=>n+'VeryLongNickname'));await click('▶ Start');await noOverflow(); if(width===320) { fs.mkdirSync(path.join(__dirname,'../../test-results/games'),{recursive:true}); await page.screenshot({path:path.join(__dirname,'../../test-results/games/phone-320.png'),fullPage:true}); }}
    await page.goto(`${base}/game/?id=unknown`);await expect(page.getByRole('link',{name:'All games →'}).first()).toBeVisible();
    await page.goto(`${base}/santa/`);await expect(page.getByRole('link',{name:'Log in to continue'})).toBeVisible();
  });
  await check('Online Santa: host creates, two separate accounts join, private draw and reconnect (mock API)', async()=>{
    const roomId='10000000-0000-4000-8000-000000000001';
    const ids=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003'];
    let room=null; const players=[]; let pairs=[]; let draws=0;
    async function actor(index){
      const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
      const uid=ids[index]; const display=['Host','Pia','Raj'][index];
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
        else if(op==='santa_create'){room={id:roomId,code:'ABC234',host_id:uid,title:body.p_title,budget:body.p_budget,theme:body.p_theme,reveal_at:body.p_reveal_at,drawn_at:null,created_at:new Date().toISOString(),current_round:1,join_open:false,join_until:null};players.push(player());data='ABC234';}
        else if(op==='santa_join'){
          if(body.p_code==='ABC234'){if(!players.some(p=>p.user_id===uid))players.push(player());data=roomId;}
          else{status=400;data={message:'Game not found',code:'P0001'};}
        }
        else if(op==='santa_draw'){draws++;room.drawn_at=new Date().toISOString();pairs=ids.map((id,i)=>({giver_id:id,receiver_id:ids[(i+1)%3]}));data=null;}
        else if(op==='santa_games')data=room?[room]:[];
        else if(op==='santa_players')data=players;
        else if(op==='santa_pairs')data=index===0?pairs:pairs.filter(p=>p.giver_id===uid);
        else if(op==='santa_status')data=[{revealed:false,server_now:new Date().toISOString(),current_round:1,draw_status:room?.drawn_at?'in_progress':'not_started',join_open:false,pending_requests:0,my_request_status:null}];
        else if(op==='santa_heartbeat')data=null;
        return route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
      });
      const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(`${base}/santa/`);return{ctx,p};
    }
    const host=await actor(0);await host.p.getByLabel('Game name',{exact:true}).fill('Tomorrow friends');await host.p.getByRole('button',{name:'Create game',exact:true}).click();
    await expect(host.p.getByRole('heading',{name:'1 player joined'})).toBeVisible();
    const guests=[];
    for(let i=1;i<3;i++){const g=await actor(i);await g.p.getByLabel('Game code',{exact:true}).fill('BAD234');await g.p.getByRole('button',{name:'Join',exact:true}).click();await expect(g.p.getByRole('alert').filter({hasText:'Game not found'})).toBeVisible();await g.p.getByLabel('Game code',{exact:true}).fill('ABC234');await g.p.getByRole('button',{name:'Join',exact:true}).click();await expect(g.p.getByText('The host draws names once everyone has joined.',{exact:true})).toBeVisible();await expect(g.p.getByRole('button',{name:/Draw names for/})).toHaveCount(0);guests.push(g);}
    await host.p.reload();await host.p.getByRole('button',{name:'Draw names for 3',exact:true}).dblclick();await expect(host.p.getByRole('button',{name:'Show who I gift',exact:true})).toBeVisible();expect(draws).toBe(1);
    const guest=guests[0];await guest.p.reload();await guest.p.getByRole('button',{name:'Show who I gift',exact:true}).click();await expect(guest.p.locator('.santa-name')).toHaveText('Raj');await guest.p.getByRole('button',{name:'Hide',exact:true}).click();await expect(guest.p.locator('.santa-name')).toHaveCount(0);
    await expect(guest.p.getByRole('button',{name:/Show all.*pairs/})).toHaveCount(0);await guest.p.reload();await expect(guest.p.locator('.santa-name')).toHaveCount(0);await guest.p.getByRole('button',{name:'Show who I gift',exact:true}).click();await expect(guest.p.locator('.santa-name')).toHaveText('Raj');
    for(const a of[host,...guests])await a.ctx.close();
  });

  expect(errors).toEqual([]);
  console.log(`${checks} production-browser checks passed; all external traffic mocked`);
  await browser.close(); server.close();
})().catch(e=>{console.error(e);process.exit(1)});
