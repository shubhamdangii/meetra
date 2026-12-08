// Isolated static export and mocked HTTP/WebSocket; no production network calls.
const {chromium,webkit,expect,devices}=require('@playwright/test');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const base='http://127.0.0.1:3137',root=path.resolve(__dirname,'../../out');
const uid=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const names=['Asha','Bilal'];const ref='fixture-chat';const old='fixture-old';
const token=i=>{const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:b({alg:'HS256',typ:'JWT'})+'.'+b({sub:uid[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.test',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:uid[i],aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}}};
const member=(i)=>({user_id:uid[i],display_name:names[i],avatar_url:null,is_host:false});
const message=(id,i,body,plan_ref=ref)=>({id,sender_id:uid[i],sender_name:names[i],sender_avatar:null,body,plan_ref,created_at:new Date().toISOString()});
const messages=Array.from({length:55},(_,i)=>message(i+1,0,'History '+(i+1)));messages.push(message(56,0,'Old event history',old));
const groups=[{plan_ref:ref,title:'Fixture Meetup',can_send:true,closes_at:new Date(Date.now()+864e5).toISOString(),unread:2},{plan_ref:old,title:'Old Meetup',can_send:false,closes_at:new Date(Date.now()-864e5).toISOString(),unread:0}];
let writes=0,reports=0,reads=0;const sockets=new Set();
const server=http.createServer((req,res)=>{let p=new URL(req.url,base).pathname.replace(/^\/meetra/,'');if(p.endsWith('/'))p+='index.html';const file=path.resolve(root,'.'+p);if(!file.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain'})[path.extname(file)]||'application/octet-stream'}).end(e?'Missing':d))});
(async()=>{await new Promise(r=>server.listen(3137,'127.0.0.1',r));const isWebkit=process.env.CHAT_BROWSER==='webkit';const browser=isWebkit?await webkit.launch():await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});let passed=0;const errors=[];
async function fixture(i,viewport){const ctx=await browser.newContext({...((viewport.width<=393)?(isWebkit?devices['iPhone 13']:devices['Pixel 7']):{}),viewport,serviceWorkers:'block',reducedMotion:'reduce'});if(i!==null)await ctx.addInitScript(s=>localStorage.setItem('sb-127-auth-token',JSON.stringify(s)),token(i));
await ctx.routeWebSocket('**/*',ws=>{let join;ws.onMessage(raw=>{let m=JSON.parse(raw);const v2=Array.isArray(m);if(v2){const [join_ref,ref,topic,event,payload]=m;m={join_ref,ref,topic,event,payload};}const reply=(payload)=>ws.send(JSON.stringify(v2?[m.join_ref,m.ref,m.topic,'phx_reply',payload]:{topic:m.topic,event:'phx_reply',ref:m.ref,payload}));if(m.event==='phx_join'){join=m;sockets.add({ws,join,v2});reply({status:'ok',response:{postgres_changes:(m.payload.config.postgres_changes||[]).map((x,j)=>({...x,id:j+1}))}});}else if(m.event==='heartbeat')reply({status:'ok',response:{}});});});
await ctx.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());if(u.origin===base)return r.continue();if(u.origin!=='http://127.0.0.1:54321')return r.abort();let body={};try{body=req.postDataJSON()||{}}catch{}const op=u.pathname.split('/').pop();let data=[],status=200;
if(op==='me')data={id:uid[i],display_name:names[i],avatar_url:null,city_slug:'jaipur',role:'member',is_host:false,profile_score:100,profile_complete:true,phone_verified:true,email_verified:true};
else if(op==='my_team_access')data={is_super:false,cities:[]};
else if(op==='user_private')data={full_name:names[i],phone:'0000000000'};
else if(op==='community_rooms')data=groups;
else if(op==='community_room'){const g=groups.find(x=>x.plan_ref===body.p_ref);data=g?{...g,members:[member(0),member(1)]}:null;}
else if(op==='community_messages'){const p=u.searchParams;data=messages.filter(m=>'eq.'+m.plan_ref===p.get('plan_ref')).filter(m=>p.getAll('id').every(f=>f.startsWith('lt.')?m.id<+f.slice(3):m.id>=+f.slice(4))).sort((a,b)=>b.id-a.id).slice(0,+(p.get('limit')||50));}
else if(op==='community_send'){writes++;const m=message(Math.max(...messages.map(x=>x.id))+1,i,body.p_body);messages.push(m);data=m.id;for(const {ws,join,v2} of sockets){if(join.topic.includes(ref))try{const payload={ids:[1],data:{schema:'public',table:'community_messages',type:'INSERT',record:m,old_record:{},commit_timestamp:new Date().toISOString(),columns:[]}};ws.send(JSON.stringify(v2?[join.ref,null,join.topic,'postgres_changes',payload]:{topic:join.topic,event:'postgres_changes',payload}));}catch{}}}
else if(op==='community_mark_read'){reads++;data=null;}
else if(op==='community_report'){reports++;data=null;}
else if(op==='user')data=token(i??0).user;
else if(op==='cities')data=[{slug:'jaipur',name:'Jaipur',is_live:true}];
return r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});});
const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));return{ctx,page};}
const check=async(name,fn)=>{await fn();passed++;console.log('PASS',name)};
try{
const a=await fixture(0,{width:1366,height:900}),b=await fixture(1,{width:393,height:852});
await a.page.goto(base+'/meetra/chat/');await check('inbox shows active/read-only and unread',async()=>{await expect(a.page.getByText('Fixture Meetup')).toBeVisible();await expect(a.page.getByText('2 unread')).toBeVisible();await expect(a.page.getByText('Read-only',{exact:true})).toBeVisible();});
await a.page.getByText('Fixture Meetup').click();await b.page.goto(base+'/meetra/chat/?id='+ref);
await check('desktop and mobile see same group',async()=>{for(const p of[a.page,b.page])await expect(p.getByRole('heading',{name:'Fixture Meetup'})).toBeVisible();});
await check('mobile composer fits on a single row and is touch accessible',async()=>{
  const input=b.page.getByRole('textbox',{name:'Message'}),send=b.page.getByRole('button',{name:'Send',exact:true});
  const a=await input.boundingBox(),c=await send.boundingBox();
  if(!a||!c||c.x<a.x+a.width-1||c.y>=a.y+a.height||c.height<44)throw Error('Composer and Send are not aligned in a usable mobile row');
  const nav=await b.page.getByRole("navigation",{name:"Main (mobile)"}).boundingBox();
  if(nav && c.y+c.height>nav.y)throw Error("Send overlaps mobile navigation");
  await input.focus();await expect(input).toBeInViewport();
  await input.blur();
});
await check('full history pagination',async()=>{await a.page.getByRole('button',{name:'Load earlier messages'}).click();await expect(a.page.getByText('History 1',{exact:true})).toBeVisible();});
await check('member list',async()=>{await a.page.getByText('2 members').click();await expect(a.page.getByText('Bilal',{exact:true})).toBeVisible();});
await check('send and receive across sessions',async()=>{const start=Date.now();await a.page.getByRole('textbox',{name:'Message'}).fill('Hello from desktop 👋');await a.page.getByRole('button',{name:'Send',exact:true}).click();await expect(a.page.getByText('Hello from desktop 👋')).toBeVisible();await expect(b.page.getByText('Hello from desktop 👋')).toBeVisible({timeout:5000});if(Date.now()-start>=5000)throw Error('Realtime delivery exceeded 5s');if(writes!==1)throw Error('Duplicate write');});
if(process.env.CHAT_SCREENSHOTS){
  fs.mkdirSync(process.env.CHAT_SCREENSHOTS,{recursive:true});
  await a.page.screenshot({path:path.join(process.env.CHAT_SCREENSHOTS,'chat-desktop.png')});
  await b.page.screenshot({path:path.join(process.env.CHAT_SCREENSHOTS,'chat-mobile.png')});
}
await check('long message stays inside chat and does not widen site',async()=>{
  const text='x'.repeat(700);
  await a.page.getByRole('textbox',{name:'Message'}).fill(text);
  await a.page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(b.page.getByText(text,{exact:true})).toBeVisible({timeout:5000});
  const overflow=await b.page.getByRole('log').evaluate(el=>el.scrollWidth>el.clientWidth+1);
  if(overflow || await b.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Long message widened chat');
});
await check('report message',async()=>{await b.page.getByRole('article').filter({hasText:'Hello from desktop'}).getByRole('button',{name:'Report'}).click();await b.page.getByLabel('Why are you reporting this message?').fill('Fixture reason');await b.page.getByRole('button',{name:'Submit report'}).click();await expect(b.page.getByText('Report sent to the moderation team.')).toBeVisible();if(reports!==1)throw Error('Report not submitted');});
await check('read-only chat and history',async()=>{await b.page.goto(base+'/meetra/chat/?id='+old);await expect(b.page.getByText('Old event history')).toBeVisible();await expect(b.page.getByRole('textbox',{name:'Message'})).toHaveCount(0);});
await check('direct link to inaccessible group denied',async()=>{await b.page.goto(base+'/meetra/chat/?id=private-other');await expect(b.page.getByText('This group is only available',{exact:false})).toBeVisible();});
await check('My plans and chat navigation remain usable',async()=>{
  await b.page.goto(base+'/meetra/saved/');
  await expect(b.page.getByRole('heading',{name:'Your little calendar.'})).toBeVisible();
  const link=b.page.getByRole('link',{name:'All community chats'});
  await expect(link).toBeVisible();
  if(await b.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('My plans horizontal overflow');
  await link.click();await expect(b.page.getByRole('heading',{name:'Community chats'})).toBeVisible();
  await b.page.getByRole('link',{name:'Your plans'}).first().click();
  await expect(b.page.getByRole('heading',{name:'Your little calendar.'})).toBeVisible();
});
const anon=await fixture(null,{width:320,height:740});await check('logged out access blocked',async()=>{await anon.page.goto(base+'/meetra/chat/?id='+ref);await expect(anon.page.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();});
await check('mobile no horizontal overflow',async()=>{await b.page.goto(base+'/meetra/chat/?id='+ref);await expect(b.page.getByRole('heading',{name:'Fixture Meetup'})).toBeVisible();if(await b.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Horizontal overflow');});
await check('no page errors',async()=>{if(errors.length)throw Error(errors.join('\n'));});
for(const f of[a,b,anon])await f.ctx.close();console.log(passed+' browser scenarios passed; mocked transport, read calls='+reads);
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
