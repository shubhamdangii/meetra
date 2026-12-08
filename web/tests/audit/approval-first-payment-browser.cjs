// Browser-only isolated regression. Build web/ first; all external network calls are intercepted.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium,expect}=require('@playwright/test');
const root=path.resolve(__dirname,'../../out'),origin='http://127.0.0.1:3138',base=origin+'/meetra';
const id='00000000-0000-4000-8000-000000000001',ref='x-payment-test';
const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const authUser={id,aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString()};
const authSession={access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:authUser};
const start=Date.now()+3*86400000;
const event={id:100,plan_ref:ref,title:'Coffee Meetup',city_slug:'jaipur',category:'other',status:'approved',is_active:true,deleted_at:null,host_id:null,starts_on:new Date(start).toISOString().slice(0,10),starts_at:new Date(start).toISOString(),ends_at:new Date(start+7200000).toISOString(),booking_closes_at:new Date(start-3600000).toISOString(),time_label:'5 PM',end_label:'7 PM',price:499,price_type:'reservation',seats:12,area:'City café',blurb:'A friendly meetup.',steps:['Meet','Play'],tags:['Hosted'],image_url:null};
(async()=>{
 const server=http.createServer((req,res)=>{let name=new URL(req.url,origin).pathname.replace(/^\/meetra/,'');if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'.'+decodeURIComponent(name));if(!file.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Missing':d)})});
 await new Promise(r=>server.listen(3138,'127.0.0.1',r));
 let browser;
 try{
 const c=(await import(process.env.CHROMIUM_MODULE)).default;browser=await chromium.launch({executablePath:await c.executablePath(),args:c.args});
 for(const width of [390,1366]){
  let booking=null,links=0,statusChecks=0,requests=0;
  const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.routeWebSocket('**/*',s=>s.close());
  await ctx.addInitScript(session=>{localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(session))},authSession);
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.origin===origin)return route.continue();
   if(url.hostname==='rzp.io')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<h1>Razorpay · ₹998</h1>'});
   if(!url.hostname.endsWith('.supabase.co'))return route.abort();
   let data=[],status=200,body={};try{body=req.postDataJSON()||{}}catch{}
   const op=url.pathname.split('/').pop();
   if(url.pathname.endsWith('/auth/v1/user'))data=authUser;
   else if(op==='me')data={id,display_name:'Fixture Member',avatar_url:null,city_slug:'jaipur',role:'member',is_host:false,profile_score:100,profile_complete:true,phone_verified:true,email_verified:true};
   else if(op==='users')data=[{id,display_name:'Fixture Member',city_slug:'jaipur',role:'member',profile_score:100}];
   else if(op==='user_private')data=[{user_id:id,full_name:'Fixture Member',email:'fixture@example.invalid',phone:'+919000000001'}];
   else if(op==='my_team_access')data={is_super:false,cities:[]};
   else if(op==='cities')data=[{slug:'jaipur',name:'Jaipur',is_live:true}];
   else if(op==='custom_plans')data=[event];
   else if(op==='plan_counts')data=[{plan_ref:ref,approved_seats:booking?.status==='approved'?2:0,waitlisted:0,interested:0}];
   else if(op==='plan_requests'){
    if(req.method()==='POST'){assert.equal(body.status,'pending');assert.equal(body.party_size,2);requests++;booking={id:7,plan_ref:ref,user_id:id,status:'pending',party_size:2,paid_at:null,created_at:new Date().toISOString()};}
    data=booking?[booking]:[];
   }else if(op==='payments'){
    if(body.action==='link'){assert.equal(booking.status,'approved');assert.deepEqual(body,{action:'link',plan_ref:ref,request_id:7});links++;data={payment_url:'https://rzp.io/i/fixture',amount:99800};}
    else if(body.action==='link_status'){assert.equal(body.link_id,'plink_Fixture');statusChecks++;booking={...booking,paid_at:new Date().toISOString(),paid_amount:99800};data={payment_status:'paid',request:booking};}
    else throw Error('Unexpected payment action');
   }else if(op==='community_rooms')data=booking?.paid_at?[{plan_ref:ref,title:'Coffee Meetup',closes_at:new Date(start+7*86400000).toISOString(),can_send:true,unread:0}]:[];
   const accept=req.headers().accept||'';if(accept.includes('vnd.pgrst.object')&&Array.isArray(data))data=data[0]||null;
   return route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  });
  const page=await ctx.newPage();await page.goto(base+'/event/?id='+ref);
  const book=page.locator('#book');await expect(book).toContainText('Booking as Fixture Member',{timeout:20000});
  await book.getByText('I’m bringing a friend').click();
  await expect(book).toContainText('₹998');await expect(book).toContainText('No payment now.');
  await book.getByRole('button',{name:/Request a seat/}).click();
  await expect(book).toContainText(/Requested|Request sent|Request received/i);assert.equal(requests,1);assert.equal(links,0);
  booking={...booking,status:'approved'};
  await page.reload();await expect(book).toContainText('Request approved · payment pending');
  await expect(book.getByRole('link',{name:/My door pass/})).toHaveCount(0);
  await book.getByRole('button',{name:/Pay ₹998 & confirm my seat/}).click();
  await expect(page.getByRole('heading',{name:'Razorpay · ₹998'})).toBeVisible();assert.equal(links,1);
  await page.goto(base+'/saved/?razorpay_payment_link_id=plink_Fixture&razorpay_payment_link_status=paid');
  await expect(page.getByText('Paid ₹998')).toBeVisible({timeout:20000});
  await expect(page.getByRole('link',{name:/My door pass/})).toBeVisible();
  await expect(page.getByRole('link',{name:/Community chat/}).filter({hasText:'Community chat'}).first()).toBeVisible();
  assert.equal(statusChecks,1);await ctx.close();console.log('PASS browser request → approved → ₹998 hosted link → verified return → door pass and community chat at '+width+'px');
 }
 }finally{await browser?.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
