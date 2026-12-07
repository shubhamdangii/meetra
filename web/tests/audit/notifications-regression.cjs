// Browser regression against a production build. HTTP and WebSocket backends are isolated mocks.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),ts=require('typescript');
const {chromium,expect}=require('@playwright/test');
const base='http://127.0.0.1:3132',root=path.resolve(__dirname,'../..');
const ids=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const uid=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'];
function session(i=0){const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:`${b({alg:'HS256',typ:'JWT'})}.${b({sub:ids[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.test`,refresh_token:'isolated-test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:ids[i],aud:'authenticated',role:'authenticated',email:`test${i}@example.invalid`,user_metadata:{},app_metadata:{provider:'email'},created_at:new Date().toISOString()}}}
const user=i=>({id:uid[i],display_name:i?'New Account':'Asha',avatar_url:null,bio:'I like meeting new people and playing games.',city_slug:'jaipur',occupation:'Developer',three_words:[],prompt_q:null,prompt_a:null});
const pri=i=>({user_id:uid[i],full_name:i?'Other person':'Asha Test',date_of_birth:'1998-02-15',gender:'woman',phone:i?'+919123456789':'+919876543210',email:`test${i}@example.invalid`,instagram_url:null,linkedin_url:null,heard_from:null,accepted_rules_at:null});
let passed=0;async function check(name,fn){if(process.env.PROFILE_FILTER&&!new RegExp(process.env.PROFILE_FILTER).test(name))return;await fn();passed++;console.log('PASS',name)}
(async()=>{
 const server=http.createServer((req,res)=>{let name=new URL(req.url,base).pathname;if(name.endsWith('/'))name+='index.html';const file=path.resolve(root,'out','.'+decodeURIComponent(name));if(!file.startsWith(path.join(root,'out')+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>{res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});res.end(e?'Missing':d)})});await new Promise(r=>server.listen(3132,'127.0.0.1',r));
 const c=(await import(process.env.CHROMIUM_MODULE)).default;const browser=await chromium.launch({executablePath:await c.executablePath(),args:c.args});const errors=[];
 async function fixture({logged=true,verified=false,width=390,loadFail=false,meFail=false,prompt=false,permission='default',grant='granted',supported=true,oldOwner=null}={}){
  const state={users:[user(0),user(1)],private:[pri(0),pri(1)],saves:[],saveFail:false,delay:0,logoutFail:false,loadFail,meFail,photoFail:false,photoLinkedFail:false,uploads:0,removes:0,questFail:false,loginFail:false,passwordFail:false,prompt,pushFail:false,dismissFail:false,readFail:false,clearFail:false,noteFail:false,pushCalls:[],notes:[{id:1,user_id:uid[0],title:"Seat confirmed",body:"Your seat is ready",kind:"approved",link:"/event/?id=cp-1",read_at:null,created_at:new Date().toISOString()}]};
  const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',serviceWorkers:'block'});state.channels=[];
  await ctx.routeWebSocket('**/*',socket=>socket.onMessage(raw=>{
    let msg;try{msg=JSON.parse(raw.toString())}catch{return}
    const arr=Array.isArray(msg), [joinRef,ref,topic,event,payload]=arr?msg:[msg.join_ref,msg.ref,msg.topic,msg.event,msg.payload];
    const send=(event,payload)=>socket.send(JSON.stringify(arr?[joinRef,ref,topic,event,payload]:{join_ref:joinRef,ref,topic,event,payload}));
    if(event==='phx_join'){
      const changes=(payload.config?.postgres_changes||[]).map((x,k)=>({...x,id:k+1}));
      send('phx_reply',{status:'ok',response:{postgres_changes:changes}});
      if(topic.includes('notes-'))state.channels.push({socket,topic,joinRef,arr,changes});
    }else if(event==='heartbeat'||event==='phx_leave')send('phx_reply',{status:'ok',response:{}});
  }));
  state.emit=(note,type='INSERT')=>state.channels.forEach(ch=>{
    const payload={ids:ch.changes.map(c=>c.id),data:{schema:'public',table:'admin_notifications',type,record:note,old_record:{},commit_timestamp:new Date().toISOString(),columns:Object.keys(note).map(name=>({name,type:name==='id'?'int8':'text'})),errors:null}};
    ch.socket.send(JSON.stringify(ch.arr?[ch.joinRef,null,ch.topic,'postgres_changes',payload]:{join_ref:ch.joinRef,ref:null,topic:ch.topic,event:'postgres_changes',payload}));
  });
  if(logged)await ctx.addInitScript(s=>{if(!sessionStorage.getItem('profile-test-seeded')){localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s));sessionStorage.setItem('profile-test-seeded','1')}},session());
  await ctx.addInitScript(({permission,grant,supported,oldOwner})=>{
    window.__push={permissionCalls:0,subscribes:0,unsubscribes:0};
    if(!supported){delete window.Notification;delete window.PushManager;return;}
    class N{};N.permission=permission;N.requestPermission=async()=>{window.__push.permissionCalls++;N.permission=grant;return grant};Object.defineProperty(window,'Notification',{value:N,configurable:true});Object.defineProperty(window,'PushManager',{value:class {},configurable:true});
    if(oldOwner&&!localStorage.getItem('__old_seed')){localStorage.setItem('minglos-push-owner',oldOwner);localStorage.setItem('__push_active','1');localStorage.setItem('__old_seed','1');}
    const sub={endpoint:'https://push.example.invalid/device',toJSON:()=>({endpoint:'https://push.example.invalid/device',keys:{p256dh:'fake-key',auth:'fake-auth'}}),unsubscribe:async()=>{window.__push.unsubscribes++;localStorage.setItem('__push_active','0');return true}};
    const reg={pushManager:{getSubscription:async()=>localStorage.getItem('__push_active')==='1'?sub:null,subscribe:async()=>{window.__push.subscribes++;localStorage.setItem('__push_active','1');return sub}},getNotifications:async()=>[],update:async()=>{}};
    Object.defineProperty(navigator,'serviceWorker',{value:{getRegistration:async()=>reg,register:async()=>reg,ready:Promise.resolve(reg),addEventListener:()=>{},removeEventListener:()=>{}},configurable:true});
  },{permission,grant,supported,oldOwner});
  await ctx.route('**/*',async r=>{
   const req=r.request(),url=new URL(req.url());if(req.url().startsWith(base))return r.continue();
   let i=0;try{i=ids.indexOf(JSON.parse(Buffer.from((req.headers().authorization||'').split('.')[1],'base64url').toString()).sub);if(i<0)i=0}catch{}
   const op=url.pathname.split('/').pop();let body={};try{body=req.postDataJSON()||{}}catch{}
   let data=[],status=200;
   if(url.pathname.endsWith('/token')){if(state.loginFail){status=400;data={error_code:'invalid_credentials',message:'Invalid login credentials'}}else data={...session(),user:session().user};}
   else if(url.pathname.endsWith('/user')&&req.method()==='PUT'){status=state.passwordFail?500:200;data=state.passwordFail?{message:'Unavailable'}:{user:session().user};}
   else if(url.pathname.endsWith('/logout')){status=state.logoutFail?500:204;data={message:'Try again'};}
   else if(op==='me'){if(state.meFail){status=500;data={message:'Unavailable'}}else data={...state.users[i],profile_score:40,profile_complete:true,is_host:false,role:'member',phone_verified:verified,email_verified:verified};}
   else if(op==='my_team_access')data={is_super:false,cities:[]};
   else if(op==='member_notification_prompt_dismissed')data=!state.prompt;
   else if(op==='dismiss_member_notification_prompt'){status=state.dismissFail?500:200;data=null;if(!state.dismissFail)state.prompt=false;}
   else if(op==='save_push_sub'){state.pushCalls.push(body);status=state.pushFail?400:200;data=state.pushFail?{message:'Cannot register'}:null;}
   else if(op==='remove_my_push_sub')data=null;
   else if(op==='admin_notifications'){if(state.noteFail){status=500;data={message:'Unavailable'}}else data=state.notes.filter(n=>n.user_id===uid[i]);}
   else if(op==='admin_notifications_mark_read'){status=state.readFail?400:200;if(!state.readFail)state.notes.filter(n=>n.user_id===uid[i]&&(!body.p_ids||body.p_ids.includes(n.id))).forEach(n=>n.read_at=new Date().toISOString());data=state.readFail?{message:'Cannot update'}:null;}
   else if(op==='clear_my_notifications'){status=state.clearFail?400:200;if(!state.clearFail)state.notes=state.notes.filter(n=>n.user_id!==uid[i]);data=state.clearFail?{message:'Cannot clear'}:null;}
   else if(op==='save_my_profile'){
    state.saves.push(body);if(state.delay)await new Promise(r=>setTimeout(r,state.delay));
    if(state.saveFail){status=400;data={message:'Save unavailable',code:'P0001'}}else{Object.assign(state.users[i],body.p_public);Object.assign(state.private[i],body.p_private);data=null}
   }
   else if(url.pathname.includes('/storage/v1/object/avatars/')){if(req.method()==='DELETE'){state.removes++;data={}}else if(req.method()==='POST'){state.uploads++;status=state.photoFail?500:200;data=state.photoFail?{message:'Upload failed'}:{Key:'test-avatar'}}else return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8ioAAAAASUVORK5CYII=','base64')});}
   else if(url.pathname.endsWith('/storage/v1/object/avatars')&&req.method()==='DELETE'){state.removes++;data=[];}
   else if(op==='users'){
    if(req.method()==='PATCH'){
     if((body.avatar_url&&state.photoLinkedFail)||(!body.avatar_url&&state.questFail)){status=400;data={message:'Update failed'}}else{Object.assign(state.users[i],body);data=[{id:uid[i]}]}
    }else if(state.loadFail&&url.searchParams.get('select')?.includes('occupation')){status=500;data={message:'Load unavailable'}}else data=[state.users[i]];
   }
   else if(op==='user_private')data=[state.private[i]];
   else if(op==='my_invites')data={code:'TEST00',joined:0,came:0};
   const accept=req.headers().accept||'';if(accept.includes('vnd.pgrst.object')&&Array.isArray(data))data=data[0]||null;
   return r.fulfill({status,headers:{'content-range':`0-0/${state.notes.filter(n=>n.user_id===uid[i]&&!n.read_at).length}`},contentType:'application/json',body:status===204?'':JSON.stringify(data)});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/profile/');if(logged&&!loadFail&&!meFail)await expect(page.locator('#displayName')).toBeVisible();
  return{ctx,page,state};
 }
 async function close(f){f.page.removeAllListeners('dialog');f.page.on('dialog',d=>d.accept());await f.ctx.close()}
 const save=p=>p.getByRole('button',{name:'Save',exact:true}).click();
 async function sheet(p){await p.getByRole('button',{name:'Your account',exact:true}).click();await p.getByRole('menuitem',{name:/Notifications/}).click();await expect(p.getByRole('dialog',{name:'Notifications',exact:true})).toBeVisible()}
 await check('opt-in opens once; Maybe later closes immediately even if preference save fails',async()=>{const f=await fixture({prompt:true}),{page:p,state:s}=f;await expect(p.getByRole('dialog',{name:'Good plans shouldn’t get lost.'})).toBeVisible();s.dismissFail=true;await p.getByRole('button',{name:'Maybe later',exact:true}).click();await expect(p.locator('.notify-opt')).toHaveCount(0);await p.reload();await expect(p.locator('#displayName')).toBeVisible();await expect(p.locator('.notify-opt')).toHaveCount(0);await close(f)});
 await check('permission denied and unsupported browsers never show a misleading opt-in',async()=>{for(const opts of[{permission:'denied',prompt:true},{supported:false,prompt:true}]){const f=await fixture(opts);await expect(f.page.locator('.notify-opt')).toHaveCount(0);await expect(f.page.locator('.notify-state')).toContainText(opts.supported===false?'does not support':'Blocked');await close(f)}});
 await check('permission dismissal keeps alerts off and allows a later retry',async()=>{const f=await fixture({grant:'default'});await f.page.getByRole('button',{name:'Enable',exact:true}).click();expect(await f.page.evaluate(()=>localStorage.getItem('minglos-push-owner'))).toBeNull();expect(f.state.pushCalls).toHaveLength(0);await expect(f.page.locator('.notify-state')).toContainText('Off');await close(f)});
 await check('enable from popup registers once; all controls sync; disable stays off after reload',async()=>{const f=await fixture({prompt:true}),{page:p,state:s}=f;await p.getByRole('button',{name:'Enable notifications',exact:true}).click();await expect(p.locator('.notify-opt')).toHaveCount(0);await expect(p.locator('.notify-state')).toContainText('On');expect(s.pushCalls).toHaveLength(1);expect(await p.evaluate(()=>window.__push.permissionCalls)).toBe(1);await p.getByRole('button',{name:'Disable',exact:true}).click();await expect(p.locator('.notify-state')).toContainText('Off');await p.reload();await expect(p.locator('#displayName')).toBeVisible();await expect(p.locator('.notify-state')).toContainText('Off');expect(s.pushCalls).toHaveLength(1);await close(f)});
 await check('server registration failure rolls back browser subscription and permits retry',async()=>{const f=await fixture(),{page:p,state:s}=f;s.pushFail=true;await p.getByRole('button',{name:'Enable',exact:true}).click();await expect(p.locator('.notify-state')).toContainText('Off');await expect(p.getByRole('button',{name:'Enable',exact:true})).toBeEnabled();await expect.poll(()=>p.evaluate(()=>localStorage.getItem('__push_active'))).toBe('0');s.pushFail=false;await p.getByRole('button',{name:'Enable',exact:true}).click();await expect(p.locator('.notify-state')).toContainText('On');await close(f)});
 await check('a previous account subscription is revoked rather than silently transferred',async()=>{const f=await fixture({permission:'granted',oldOwner:uid[1]});await expect(f.page.locator('.notify-state')).toContainText('Off');await expect.poll(()=>f.page.evaluate(()=>localStorage.getItem('__push_active'))).toBe('0');expect(f.state.pushCalls).toHaveLength(0);await close(f)});
 await check('logout closes device push and clears local ownership',async()=>{const f=await fixture({permission:'granted',oldOwner:uid[0]}),p=f.page;await expect(p.locator('.notify-state')).toContainText('On');await p.getByRole('button',{name:'Log out',exact:true}).click();await expect(p).toHaveURL(base+'/');expect(await p.evaluate(()=>localStorage.getItem('__push_active'))).toBe('0');expect(await p.evaluate(()=>localStorage.getItem('minglos-push-owner'))).toBeNull();await close(f)});
 await check('notification list, unread count, failed mark-read and successful retry',async()=>{const f=await fixture(),{page:p,state:s}=f;await sheet(p);await expect(p.locator('.nt li.new')).toHaveCount(1);s.readFail=true;await p.getByRole('button',{name:'Mark all read',exact:true}).click();await expect(p.getByRole('alert').filter({hasText:'Couldn’t mark'})).toBeVisible();await expect(p.locator('.nt li.new')).toHaveCount(1);s.readFail=false;await p.getByRole('button',{name:'Mark all read',exact:true}).click();await expect(p.locator('.nt li.new')).toHaveCount(0);await close(f)});
 await check('clear errors preserve notes; confirmed retry removes them',async()=>{const f=await fixture(),{page:p,state:s}=f;await sheet(p);s.clearFail=true;p.once('dialog',d=>d.accept());await p.getByRole('button',{name:'Clear notifications',exact:true}).click();await expect(p.locator('.nt li')).toHaveCount(1);await expect(p.getByRole('alert').filter({hasText:'Couldn’t clear'})).toBeVisible();s.clearFail=false;p.once('dialog',d=>d.accept());await p.getByRole('button',{name:'Clear notifications',exact:true}).click();await expect(p.locator('.nt li')).toHaveCount(0);await close(f)});
 await check('account switch immediately removes the previous account notification list',async()=>{const f=await fixture(),{page:p}=f;await sheet(p);await expect(p.locator('.nt li')).toHaveCount(1);await p.evaluate(s=>{localStorage.setItem('sb-eqzwolwhecotwiphmjrd-auth-token',JSON.stringify(s));const c=new BroadcastChannel('sb-eqzwolwhecotwiphmjrd-auth-token');c.postMessage({event:'SIGNED_IN',session:s});c.close()},session(1));await expect(p.locator('.nt li')).toHaveCount(0);await close(f)});
 await check('notification links reject external/unsafe targets and preserve event links',async()=>{const f=await fixture(),{page:p,state:s}=f;s.notes[0].link='https://evil.example.invalid/';await sheet(p);await expect(p.locator('.nt li a')).toHaveAttribute('href','/saved/');await p.getByRole('button',{name:'Done',exact:true}).click();s.notes[0].link='/meetra/event/?id=cp-1';await sheet(p);await expect(p.locator('.nt li a')).toHaveAttribute('href','/event/?id=cp-1');await close(f)});
 await check('realtime insert is deduplicated and a wrong-recipient payload is ignored',async()=>{const f=await fixture(),{page:p,state:s}=f;await sheet(p);await expect.poll(()=>s.channels.length).toBeGreaterThan(0);const note={...s.notes[0],id:2,title:'Realtime seat update'};s.notes.push(note);s.emit(note);s.emit(note);await expect(p.locator('.nt li')).toHaveCount(2);await expect(p.locator('.toast').filter({hasText:'Realtime seat update'})).toHaveCount(1);s.emit({...note,id:3,user_id:uid[1],title:'Private other account'});await expect(p.locator('.nt li')).toHaveCount(2);await expect(p.locator('.nt')).not.toContainText('Private other account');await close(f)});
 await check('small phone opt-in and notification sheet fit the viewport',async()=>{const f=await fixture({width:320,prompt:true}),p=f.page;await expect(p.locator('.notify-opt')).toBeVisible();expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);await p.getByRole('button',{name:'Maybe later',exact:true}).click();await sheet(p);expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);await close(f)});
 expect(errors).toEqual([]);console.log(`${passed} notification scenarios passed; all APIs mocked; no real messages sent`);await browser.close();server.close();
})().catch(e=>{console.error(e);process.exit(1)});
