// Isolated static export and mocked HTTP/WebSocket; no production network calls.
const {chromium,webkit,expect,devices}=require('@playwright/test');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const base='http://127.0.0.1:3142',root=path.resolve(__dirname,'../../out'),sitePath=process.env.GAME_BASE_PATH??'/meetra';
const uid=['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'];
const names=['Asha','Bilal'];const code='ABCD1234';
const token=i=>{const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');return{access_token:b({alg:'HS256',typ:'JWT'})+'.'+b({sub:uid[i],role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})+'.test',refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user:{id:uid[i],aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}}};

let phase='lobby',epoch=0,revision=1,ready=false,oldBackend=false,maxReads=[0,0],reads=[0,0],writes=0;
const room=i=>({code,game:'trivia',mode:'guess',min:2,host:uid[0],me:uid[i],phase,round:phase==='lobby'?0:1,revision,
 ...(oldBackend?{}:{ready_epoch:epoch}),actor:null,result:phase==='finished'?'Match finished':'',question:'Fixture question',options:null,deadline:null,
 hint:null,avoid:null,secret:null,insight:null,partner:null,sent:false,lines:[],players:uid.map((id,j)=>({id,name:names[j],seat:j,alive:true,score:0,here:true,...(oldBackend?{}:{ready:j===0||ready})}))});
const server=http.createServer((req,res)=>{let p=new URL(req.url,base).pathname; if(sitePath&&p.startsWith(sitePath+'/'))p=p.slice(sitePath.length);if(p.endsWith('/'))p+='index.html';const file=path.resolve(root,'.'+p);if(!file.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(file,(e,d)=>res.writeHead(e?404:200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain'})[path.extname(file)]||'application/octet-stream'}).end(e?'Missing':file.endsWith('.html')?d.toString().replaceAll('; upgrade-insecure-requests',''):d))});
(async()=>{await new Promise(r=>server.listen(3142,'127.0.0.1',r));const isWebkit=process.env.GAME_BROWSER==='webkit';const browser=isWebkit?await webkit.launch():await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});let passed=0;const errors=[];
async function fixture(i,viewport){const ctx=await browser.newContext({...((viewport.width<=393)?(isWebkit?devices['iPhone 13']:devices['Pixel 7']):{}),viewport,serviceWorkers:'block',reducedMotion:'reduce'});if(i!==null)await ctx.addInitScript(s=>{for(const key of ['sb-127-auth-token','sb-eqzwolwhecotwiphmjrd-auth-token'])localStorage.setItem(key,JSON.stringify(s));localStorage.setItem('minglos-notify-dismissed:'+s.user.id,'1')},token(i));
await ctx.routeWebSocket('**/*',ws=>ws.close());
await ctx.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());if(u.origin===base)return r.continue();if(!['http://127.0.0.1:54321','https://eqzwolwhecotwiphmjrd.supabase.co'].includes(u.origin))return r.fulfill({json:[]});let body={};try{body=req.postDataJSON()||{}}catch{}const op=u.pathname.split('/').pop();let data=[],status=200;
if(op==='me')data={id:uid[i],display_name:names[i],avatar_url:null,city_slug:'jaipur',role:'member',is_host:false,profile_score:100,profile_complete:true,phone_verified:true,email_verified:true};
else if(op==='my_team_access')data={is_super:false,cities:[]};
else if(op==='user_private')data={full_name:names[i],phone:'0000000000'};

else if(op==='game_room_view'){reads[i]++;maxReads[i]=Math.max(maxReads[i],reads[i]);await new Promise(r=>setTimeout(r,180));data=room(i);reads[i]--;}
else if(op==='game_host_directory')data={listed:false,requests:[]};
else if(op==='set_game_room_ready'){if(body.p_epoch!==epoch)throw Error('stale ready');ready=body.p_ready;revision++;writes++;data=room(i);}
else if(op==='launch_game_room'){if(i!==0||!ready)throw Error('invalid launch');phase='play';revision++;writes++;data=room(i);}
else if(op==='game_room_act'){if(body.p_action==='end'){phase='finished';epoch++;ready=false;}else if(body.p_action==='start'){phase='play';}else if(body.p_action==='lobby'){phase='lobby';epoch++;ready=false;}revision++;writes++;data=room(i);}
else if(op==='user')data=token(i??0).user;
else if(op==='cities')data=[{slug:'jaipur',name:'Jaipur',is_live:true}];
return r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});});
const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));return{ctx,page};}
const check=async(name,fn)=>{await fn();passed++;console.log('PASS',name)};
try{
const a=await fixture(0,{width:1366,height:900}),b=await fixture(1,{width:393,height:852});
for(const f of [a,b])await f.page.goto(base+sitePath+'/play/?room='+code);
const start=a.page.getByRole('button',{name:'Start game',exact:true}),readyButton=b.page.getByRole('button',{name:'I’m ready'});
await check('ready controls and disabled host start',async()=>{await expect(start).toBeDisabled();await expect(readyButton).toBeVisible();});
await check('guest ready and unready update host',async()=>{await readyButton.click();await expect(start).toBeEnabled({timeout:12000});await readyButton.click();await expect(start).toBeDisabled({timeout:12000});await readyButton.click();await expect(start).toBeEnabled({timeout:12000});});
if(process.env.GAME_SCREENSHOTS){fs.mkdirSync(process.env.GAME_SCREENSHOTS,{recursive:true});for(const [label,f] of [['desktop',a],['mobile',b]])await f.page.screenshot({path:path.join(process.env.GAME_SCREENSHOTS,(isWebkit?'webkit-':'chromium-')+label+'.png')});}
await check('start same room on two sessions',async()=>{await start.click();await expect(b.page.getByText('Fixture question',{exact:true})).toBeVisible({timeout:12000});});
await check('end and same-room rematch',async()=>{a.page.once('dialog',d=>d.accept());await a.page.getByRole('button',{name:'End game'}).click();await expect(b.page.getByRole('heading',{name:'Game finished'})).toBeVisible({timeout:12000});const rematch=a.page.getByRole('button',{name:'Rematch',exact:true});await expect(rematch).toBeDisabled();await b.page.getByRole('button',{name:'Ready for rematch'}).click();await expect(rematch).toBeEnabled({timeout:12000});await rematch.click();await expect(b.page.getByText('Fixture question',{exact:true})).toBeVisible({timeout:12000});});
await check('no overflow on both devices',async()=>{for(const f of [a,b])expect(await f.page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);});
await check('legacy backend remains compatible',async()=>{oldBackend=true;phase='lobby';await a.page.reload();await expect(start).toBeEnabled();await expect(a.page.getByText('Not ready',{exact:true})).toHaveCount(0);await start.click();await expect(a.page.getByText('Fixture question',{exact:true})).toBeVisible();});
await check('room reads do not overlap per player',async()=>{expect(maxReads).toEqual([1,1]);});
await check('no page errors',async()=>{if(errors.length)throw Error(errors.join('\n'));});
for(const f of [a,b])await f.ctx.close();console.log(passed+' browser scenarios passed; mock RPC writes='+writes);
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
