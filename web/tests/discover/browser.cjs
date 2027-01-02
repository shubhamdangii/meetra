const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || '/tmp/chromium',args:['--no-sandbox']});
 try{for(const width of [320,390,1366]){
  const context=await browser.newContext({viewport:{width,height:844},hasTouch:width<600,serviceWorkers:'block'});
  const page=await context.newPage(); page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const choices=new Map();let writes=0,fail=false,extra=0;
  const types=['Open Mic','Boards & Chai','Run & Coffee','Home Cinema','Sketch Walk','Quiz Night'];
  const plans=types.map((type,i)=>({id:i+8000,plan_ref:`x${i+8000}-ahmedabad-20261220`,title:type,category:'other',city_slug:'ahmedabad',starts_on:'2026-12-20',starts_at:'2026-12-20T16:00:00+05:30',ends_at:'2026-12-20T18:00:00+05:30',time_label:'4 PM',end_label:'6 PM',booking_closes_at:'2026-12-20T14:00:00+05:30',status:'approved',is_active:true,seats:12,price:199,price_type:'reservation',area:'City centre',event_type:type,blurb:'Meet new people over a relaxed afternoon. Everyone is welcome. '+('Explore the plan together. '.repeat(8)),steps:['Meet your host and get comfortable.','Enjoy the activity together.','Wrap up and exchange contacts if you like.'],tags:['Coming solo','Hosted']}));
  await page.route('**/rest/v1/**',async route=>{
   const req=route.request(),name=new URL(req.url()).pathname.split('/').pop(),body=req.postDataJSON()||{};let data=[];
   if(name==='cities')data=[{name:'Ahmedabad',slug:'ahmedabad',is_live:true},{name:'Jaipur',slug:'jaipur',is_live:true}];
   if(name==='custom_plans')data=plans;
   if(name==='my_discover_swipes')data=[...choices].filter(([,v])=>v).map(([plan_ref,direction])=>({plan_ref,direction}));
   if(name==='record_discover_swipe'){writes++;if(fail)return route.fulfill({status:500,json:{message:'Test interruption'}});choices.set(body.p_plan_ref,body.p_direction)}
   if(name==='discover_swipe_counts')data=body.p_refs.map((ref,i)=>({plan_ref:ref,positive_votes:(plans.findIndex(p=>p.plan_ref===ref)>=0?15-plans.findIndex(p=>p.plan_ref===ref):0)+(choices.get(ref)==='right'?1:0)+(ref===plans[0].plan_ref?extra:0)}));
   await route.fulfill({json:data});
  });
  await page.goto((process.env.TEST_BASE_URL || 'http://127.0.0.1:4198')+'/swipe/',{waitUntil:'domcontentloaded'});
  const card=page.getByRole('article'), rank=page.getByRole('region',{name:'Most Wanted'});
  await card.waitFor();await rank.locator('ol li').first().waitFor();await page.waitForTimeout(400);
  assert.equal(await card.count(),1);assert.equal(await rank.locator('ol li').count(),5);
  assert.equal(await rank.locator('ol li img').count(),5);
  let r=await card.boundingBox();assert(r.height>r.width);assert(r.x>=0&&r.x+r.width<=width+1);
  const controls=page.getByRole('button',{name:'Undo last choice'});const cb=await controls.boundingBox(),rb=await rank.boundingBox();assert(cb.y>=r.y+r.height);assert(rb.y>cb.y+cb.height);
  await page.screenshot({path:`/tmp/discover-front-${width}.png`});
  const title=await card.getAttribute('aria-label');await page.getByRole('button',{name:'The Plan'}).click();
  await page.getByRole('button',{name:'Back',exact:false}).waitFor();await page.waitForTimeout(450);assert.equal(writes,0);
  await page.screenshot({path:`/tmp/discover-back-${width}.png`});
  await page.getByRole('button',{name:'Back',exact:false}).click();await page.waitForTimeout(450);assert.equal(writes,0);
  await page.getByRole('button',{name:/Save (plan|interest) and next/}).click();await page.waitForTimeout(450);assert.equal(writes,0);
  await controls.click();await page.waitForTimeout(450);assert.equal(writes,0);assert.equal(await card.getAttribute('aria-label'),title);
  async function drag(dx){await card.scrollIntoViewIfNeeded();r=await card.boundingBox();const x=r.x+r.width/2,y=r.y+100;
   if(width<600){const c=await context.newCDPSession(page);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});for(let i=1;i<=12;i++){await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/12,y}]});await page.waitForTimeout(16)}await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await c.detach()}
   else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y,{steps:14});await page.mouse.up()}}
  await drag(width===320?115:140);await page.getByRole('status').filter({hasText:'Right swipe saved'}).waitFor();await page.waitForTimeout(450);assert.equal(writes,1);assert.equal(choices.get(plans[0].plan_ref),'right');
  await rank.getByText('16 swipes',{exact:true}).waitFor();
  await page.reload();await card.waitFor();assert.notEqual(await card.getAttribute('aria-label'),title);assert.equal(writes,1);
  await drag(-115);await page.getByRole('status').filter({hasText:'Passed. No positive'}).waitFor();assert.equal(writes,2);
  await page.waitForTimeout(450);await controls.click();await page.waitForTimeout(450);assert.equal(writes,3);
  fail=true;const before=await card.getAttribute('aria-label');await drag(115);await page.getByRole('status').filter({hasText:'Couldn’t save'}).waitFor();assert.equal(await card.getAttribute('aria-label'),before);fail=false;
  extra=2;await rank.getByText('18 swipes',{exact:true}).waitFor({timeout:12000});
  await page.getByRole('link',{name:'Create This'}).click();await page.waitForURL('**/host/?new=1');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('minglos-discover-create')),plans[1].event_type);
  assert.deepEqual(errors,[]);console.log(width,'PASS: portrait, bounds, no overlap, flip, button exclusion, touch/mouse, refresh, undo, failures, live ranking, Create This');
  await context.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
