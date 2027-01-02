const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
(async()=>{
 const root=path.resolve(__dirname,'../../out');
 const server=http.createServer((req,res)=>{let name=new URL(req.url,'http://127.0.0.1:4198').pathname;if(name.startsWith('/meetra/'))name=name.slice(7);if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'.'+decodeURIComponent(name));if(!file.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Not found':d)})});
 if(!process.env.TEST_BASE_URL)await new Promise(r=>server.listen(4198,'127.0.0.1',r));
 const c=process.env.HOST_CHROMIUM_PATH?null:(await import(process.env.CHROMIUM_MODULE)).default;
 const browser=await chromium.launch({executablePath:process.env.HOST_CHROMIUM_PATH||await c.executablePath(),args:c?.args||['--no-sandbox']});
 try{for(const width of process.env.DISCOVER_WIDTHS?process.env.DISCOVER_WIDTHS.split(",").map(Number):[320,390,1366]){
  const context=await browser.newContext({viewport:{width,height:844},hasTouch:width<600,serviceWorkers:'block'});
  await context.routeWebSocket('**/*',s=>s.close());
  await context.route('**/*',r=>r.request().url().startsWith(process.env.TEST_BASE_URL || 'http://127.0.0.1:4198')?r.continue():r.fulfill({json:[]}));
  const page=await context.newPage(); page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const choices=new Map();let writes=0,fail=false,extra=0,rankFail=false,badRows=false,zero=false,delay=0;const actors=new Map(),guests=new Map();let guestDevice,ideaRefs=[];
  const types=['Open Mic','Boards & Chai','Run & Coffee','Home Cinema','Sketch Walk','Quiz Night'];
  const plans=types.map((type,i)=>({id:i+8000,plan_ref:`x${i+8000}-ahmedabad-20261220`,title:type,category:'other',city_slug:'ahmedabad',starts_on:'2026-12-20',starts_at:'2026-12-20T16:00:00+05:30',ends_at:'2026-12-20T18:00:00+05:30',time_label:'4 PM',end_label:'6 PM',booking_closes_at:'2026-12-20T14:00:00+05:30',status:'approved',is_active:true,seats:12,price:199,price_type:'reservation',area:'City centre',event_type:type,blurb:'Meet new people over a relaxed afternoon. Everyone is welcome. '+('Explore the plan together. '.repeat(8)),steps:['Meet your host and get comfortable.','Enjoy the activity together.','Wrap up and exchange contacts if you like.'],tags:['Coming solo','Hosted']}));
  await page.route('**/rest/v1/**',async route=>{
   const req=route.request(),name=new URL(req.url()).pathname.split('/').pop(),body=req.postDataJSON()||{};let data=[];
   let actor='';try{actor=JSON.parse(Buffer.from((req.headers().authorization||'').split('.')[1],'base64url').toString()).sub||''}catch{}
   if(!guestDevice&&body.p_device)guestDevice=body.p_device;
   let votes=choices;if(actor){if(!actors.has(actor))actors.set(actor,new Map());votes=actors.get(actor);if(name==='my_discover_swipes'&&body.p_device===guestDevice){for(const [r,d]of choices)votes.set(r,d)}}else if(body.p_device&&body.p_device!==guestDevice){if(!guests.has(body.p_device))guests.set(body.p_device,new Map());votes=guests.get(body.p_device)}
   if(name==='me')data=[];
   if(name==='cities')data=[{name:'Ahmedabad',slug:'ahmedabad',is_live:true},{name:'Jaipur',slug:'jaipur',is_live:true}];
   if(name==='custom_plans')data=plans;
   if(name==='event_catalog_verification')data=plans.map(p=>({plan_ref:p.plan_ref,ready:true,completed:false}));
   if(name==='my_discover_swipes')data=[...votes].filter(([,v])=>v).map(([plan_ref,direction])=>({plan_ref,direction}));
   if(name==='record_discover_swipe'){writes++;if(delay)await new Promise(r=>setTimeout(r,delay));if(fail)return route.fulfill({status:500,json:{message:'Test interruption'}});votes.set(body.p_plan_ref,body.p_direction)}
   if(name==='discover_swipe_counts'&&rankFail)return route.fulfill({status:500,json:{message:'Ranking unavailable'}});
   if(name==='discover_swipe_counts'){ideaRefs=body.p_refs;data=body.p_refs.map((ref,i)=>({plan_ref:ref,positive_votes:(i<6?15-i:0)+(choices.get(ref)==='right'?1:0)+(i===0?extra:0)}));}
   if(name==='discover_swipe_counts'){if(zero)data=data.map(r=>({...r,positive_votes:0}));if(badRows)data.push({plan_ref:'unknown-ref',positive_votes:100000},{plan_ref:plans[1].plan_ref,positive_votes:'oops'},{plan_ref:plans[2].plan_ref,positive_votes:-3})}
   await route.fulfill({json:data});
  });
  await page.goto((process.env.TEST_BASE_URL || 'http://127.0.0.1:4198')+(process.env.DISCOVER_BASE_PATH||'')+'/swipe/',{waitUntil:'domcontentloaded'});
  const card=page.getByRole('article',{name:/ plan card$/}), rank=page.getByRole('region',{name:'Most Wanted'});
  await card.waitFor();await card.locator('img').first().waitFor();await rank.locator('ol li').first().waitFor();await page.waitForTimeout(400);
  assert.equal(await card.count(),1);assert.equal(await rank.locator('ol li').count(),5);
  assert.equal(await rank.locator('ol li img').count(),5);
  let r=await card.boundingBox();assert(r.x>=0&&r.x+r.width<=width+1);
  async function checkDeck(w,h){
   await page.setViewportSize({width:w,height:h});await page.waitForTimeout(250);
   const geometry=await card.evaluate(el=>{
    const image=el.querySelector('img'),photo=image?.parentElement;
    const buttons=Array.from(document.querySelectorAll('button[aria-label="Undo last choice"],button[aria-label="Pass this plan"],button[aria-label="Save interest and next"],button[aria-label="Save plan and next"]'));
    const nav=document.querySelector('.tabbar'), nr=nav?.getBoundingClientRect();
    return {fit:image&&getComputedStyle(image).objectFit,imageHeight:image?.getBoundingClientRect().height,photoHeight:photo?.getBoundingClientRect().height,naturalWidth:image?.naturalWidth,imageWidth:image?.getBoundingClientRect().width,photoWidth:photo?.getBoundingClientRect().width,card:el.getBoundingClientRect().toJSON(),buttons:buttons.map(b=>b.getBoundingClientRect().toJSON()),status:document.querySelector('[role=status][class*=_status]')?.getBoundingClientRect().toJSON(),bottom:nr&&nr.height&&getComputedStyle(nav).display!=='none'?Math.min(innerHeight,nr.top):innerHeight,scrollWidth:document.documentElement.scrollWidth};
   });
   console.log('deck',w,h,JSON.stringify(geometry));
   assert.equal(geometry.fit,'cover','cover artwork must fill the photo without blank bars');
   assert(geometry.naturalWidth>0&&Math.abs(geometry.imageWidth-geometry.photoWidth)<2,'artwork is loaded and fills the card width');
   assert(geometry.photoHeight>70,'artwork must remain visible');
   assert(Math.abs(geometry.imageHeight-geometry.photoHeight)<2,'image must fill the whole photo area');
   assert(geometry.buttons.length===3&&geometry.buttons.every(b=>b.height>=44&&b.bottom<=geometry.bottom-2&&b.top>=geometry.card.bottom),'swipe controls fit above mobile navigation or desktop viewport');
   if(geometry.status)assert(geometry.status.bottom<=geometry.bottom+1,'voting note fits above the fixed navigation');
   assert(geometry.scrollWidth<=w+1,'no horizontal overflow');
   await page.screenshot({path:`/tmp/discover-layout-${w}x${h}.png`});
  }
  if(width===320){for(const [w,h] of [[320,568],[360,640],[393,667],[393,844],[430,740],[390,844]])await checkDeck(w,h);}
  if(width===1366){await checkDeck(1366,768);await checkDeck(1024,768);}
  await page.setViewportSize({width,height:844});await page.waitForTimeout(250);
  if(process.env.DISCOVER_LAYOUT_ONLY){assert.deepEqual(errors,[]);await context.close();continue;}
  r=await card.boundingBox();
  const controls=page.getByRole('button',{name:'Undo last choice'});const cb=await controls.boundingBox(),rb=await rank.boundingBox();assert(cb.y>=r.y+r.height);if(width>=900){
   assert(rb.x>=r.x+r.width+20,'desktop ranking should appear beside the card');
   assert(rb.y<=r.y+10,'ranking should start near the top of the swipe card');
   assert(rb.y+rb.height<=844,'all five ranks should fit in the initial viewport');
   await page.setViewportSize({width:1024,height:768});
   const compactCard=await card.boundingBox(),compactRank=await rank.boundingBox();
   assert(compactRank.x>compactCard.x+compactCard.width && compactRank.y+compactRank.height<=768,'compact laptop should fit both card and top five');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');
   await page.setViewportSize({width,height:844});
  }else assert(rb.y>cb.y+cb.height,'mobile ranking should stay below the controls');
  await page.screenshot({path:`/tmp/discover-front-${width}.png`});
  const title=await card.getAttribute('aria-label');await page.getByRole('button',{name:'The Plan'}).click();
  await card.getByRole('button',{name:'← Back',exact:true}).waitFor();await page.waitForTimeout(450);assert.equal(writes,0);
  await page.screenshot({path:`/tmp/discover-back-${width}.png`});
  await card.getByRole('button',{name:'← Back',exact:true}).click();await page.waitForTimeout(450);assert.equal(writes,0);
  await page.getByRole('button',{name:/Save (plan|interest) and next/}).click();await page.waitForTimeout(450);assert.equal(writes,0);
  await controls.click();await page.waitForTimeout(450);assert.equal(writes,0);assert.equal(await card.getAttribute('aria-label'),title);
  async function drag(dx){await card.scrollIntoViewIfNeeded();r=await card.boundingBox();const x=r.x+r.width/2,y=r.y+100;
   if(width<600){const c=await context.newCDPSession(page);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});for(let i=1;i<=12;i++){await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/12,y}]});await page.waitForTimeout(16)}await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await c.detach()}
   else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y,{steps:14});await page.mouse.up()}}
  await drag(width===320?115:140);await page.getByRole('status').filter({hasText:'Right swipe saved'}).waitFor();await page.waitForTimeout(450);assert.equal(writes,1);assert.equal(choices.get(ideaRefs[0]),'right');
  await rank.getByText(/ · 16 swipes$/).waitFor();
  if(width>=900){const next=await rank.boundingBox(); assert(next.y>=0&&next.y<844&&next.x>r.x+r.width,"updated ranking remains beside the deck");}
  await page.reload();await card.waitFor();assert.notEqual(await card.getAttribute('aria-label'),title);assert.equal(writes,1);
  await drag(-115);await page.getByRole('status').filter({hasText:'Passed. No positive'}).waitFor();assert.equal(writes,2);
  await page.waitForTimeout(450);await controls.click();await page.waitForTimeout(450);assert.equal(writes,3);
  fail=true;const before=await card.getAttribute('aria-label');await drag(115);await page.getByRole('status').filter({hasText:'Couldn’t save'}).waitFor();assert.equal(await card.getAttribute('aria-label'),before);fail=false;
  extra=2;await rank.getByText(/ · 18 swipes$/).waitFor({timeout:12000});
  await page.getByRole('link',{name:'Create This'}).click();await page.waitForURL('**/host/?new=1');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('minglos-discover-create')),before.replace(/ plan card$/,''));
  if(width===390){
   const base=(process.env.TEST_BASE_URL || 'http://127.0.0.1:4198')+(process.env.DISCOVER_BASE_PATH||'');
   await page.goto(base+'/swipe/');await card.waitFor();
   await page.evaluate(()=>localStorage.setItem('minglos-discover-choices-v2-visitor','null'));await page.reload();await card.waitFor();assert.equal(await card.count(),1);
   badRows=true;await page.waitForTimeout(5500);assert.equal(await rank.locator('ol li').count(),5);assert.equal(await rank.getByText('unknown-ref').count(),0);badRows=false;
   rankFail=true;await rank.getByRole('alert').waitFor({timeout:12000});rankFail=false;await rank.getByRole('button',{name:'Retry',exact:true}).click();await rank.locator('ol li').first().waitFor();
   zero=true;await rank.getByText('No right swipes in the last 30 days.',{exact:false}).waitFor({timeout:12000});assert.equal(await rank.getByText(/● Top \d/).count(),0,'Empty ranking must not show a live top badge');zero=false;
   await page.getByRole('tab',{name:'Add Idea',exact:false}).click();await page.getByRole('button',{name:'Send my idea',exact:true}).click();await page.getByRole('alert').filter({hasText:'title'}).waitFor();
   let ideaCalls=0;await page.route('**/rest/v1/rpc/submit_plan_idea',async r=>{ideaCalls++;await new Promise(ok=>setTimeout(ok,300));await r.fulfill({json:null})});
   await page.getByRole('button',{name:'Sunrise trek and chai',exact:true}).click();await page.getByRole('button',{name:'Send my idea',exact:true}).dblclick();await page.getByRole('heading',{name:'Idea sent for Ahmedabad',exact:true}).waitFor();assert.equal(ideaCalls,1);
   await page.getByRole('button',{name:'Back to swiping',exact:true}).click();await card.waitFor();
   delay=500;await drag(115);await page.getByRole('button',{name:'Ahmedabad',exact:true}).click();await page.getByRole('dialog',{name:'Choose your city'}).getByRole('button',{name:/Jaipur/}).click();await page.waitForTimeout(800);delay=0;await page.goto(base+'/swipe/');await card.waitFor();assert((await card.textContent()).includes('Jaipur'));assert.equal(await page.getByRole('status').filter({hasText:'Right swipe saved'}).count(),0);
   const fake=(id)=>{const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'test-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id,aud:'authenticated',role:'authenticated',email:'swipe@example.invalid',user_metadata:{},app_metadata:{provider:'email'},created_at:new Date().toISOString()}}};
   const account=fake('10000000-0000-4000-8000-000000000001');
   await page.evaluate(s=>{localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s));const c=new BroadcastChannel('sb-eqzwolwhecotwiphmjrd-auth-token');c.postMessage({event:'SIGNED_IN',session:s});c.close()},account);await page.waitForTimeout(500);await card.waitFor();
   await page.getByRole('button',{name:/Save (plan|interest) and next/}).click();await page.waitForTimeout(400);
   await page.evaluate(()=>{localStorage.removeItem('sb-eqzwolwhecotwiphmjrd-auth-token');const c=new BroadcastChannel('sb-eqzwolwhecotwiphmjrd-auth-token');c.postMessage({event:'SIGNED_OUT',session:null});c.close()});await page.waitForTimeout(500);await card.waitFor();
   const guestChoices=await page.evaluate(()=>JSON.parse(localStorage.getItem('minglos-discover-choices-v2-visitor')));assert.equal(Object.keys(guestChoices).length,0);
   console.log('PASS corrupt cache, malformed/failed/empty rankings, idea validation and double-submit, pending city switch, signed-out guest isolation');
  }
  assert.deepEqual(errors,[]);console.log(width,'PASS: portrait, bounds, no overlap, flip, button exclusion, touch/mouse, refresh, undo, failures, live ranking, Create This');
  await context.close();
 }}finally{await browser.close();if(server.listening)server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
