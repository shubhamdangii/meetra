// Read-only browser audit of the exact local static export.
// No requests can reach production, staging, payments, or a real user account.
import { chromium, webkit, devices } from '@playwright/test';
import { createServer } from 'node:http';
import { readdir, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { resolve, join, extname, relative, sep } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(process.env.SITEWIDE_EXPORT || 'out');
const prefix = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/$/, '');
const engine = process.env.SITEWIDE_ENGINE || 'chromium';
const widths = (process.env.SITEWIDE_WIDTHS || '390,768,1366').split(',').map(Number);
const baseline = process.argv.includes('--baseline');
const representatives = process.argv.includes('--representatives');
const evidence = resolve(process.env.SITEWIDE_EVIDENCE || 'test-results/sitewide-ui');
const roleOnly = process.argv.includes('--roles');
const checkMarker = !baseline;
const groups = {
  core: ['events','event','e','ticket','saved','swipe','login','profile','chat'],
  discovery: ['meetups','hosts','past','event-photos','guides','about'],
  support: ['games','contact','delivery','safety','privacy','refunds','terms','partners'],
  play: ['game','play','santa'],
  workspace: ['admin','host','host-profile'],
};
const routeKey = path => path.split('/').filter(Boolean)[0] || 'home';
const groupOf = path => routeKey(path)==='home'?'home':Object.keys(groups).find(k=>groups[k].includes(routeKey(path)))||'error';
const templateOf = path => {
  if(path==='/404.html'||path==='/404/')return '/404';
  const [top,...rest]=path.split('/').filter(Boolean);
  if(!top)return '/';
  if(top==='e')return rest.length===1?'/e/[id]':'/e/[id]/[slug]';
  if(top==='meetups')return ['/meetups','/meetups/[city]','/meetups/[city]/[filter]'][rest.length];
  if(['hosts','games','guides'].includes(top)&&rest.length)return '/'+top+(top==='games'?'/[id]':'/[slug]');
  if(top==='past'&&rest.length)return rest[0]==='goransh-live'?'/past/goransh-live':'/past/[id]';
  if(top==='host'&&rest.length)return '/host/shared';
  return '/'+top;
};
async function pages(dir) {
  const result=[];
  for(const e of await readdir(dir,{withFileTypes:true})){
    if(e.isDirectory() && !['_next','images','design','design1','payment-ocr','share','icons','audio'].includes(e.name)) result.push(...await pages(join(dir,e.name)));
    else if(e.isFile()&&e.name==='index.html') result.push('/'+relative(root,dir).split(sep).filter(Boolean).join('/')+(dir===root?'':'/'));
  }
  return result;
}
const all=(await pages(root)).filter(p=>!p.includes('/_not-found/')&&!p.includes('/_empty/')&&p!=='/404/'&&p!=='/playlab/').sort();
if(await stat(join(root,'404.html')).catch(()=>null))all.push('/404.html');
const representative=new Map();
for(const p of all){
  const key=templateOf(p);
  if(!representative.has(key)||p.includes('board-games-and-conversation'))representative.set(key,p);
}
const selected=representatives?[...representative.values()]:all;
const routeFilter=process.env.SITEWIDE_ROUTE_FILTER?new RegExp(process.env.SITEWIDE_ROUTE_FILTER):null;
const chosen=selected.filter(p=>!routeFilter||routeFilter.test(p));
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.txt':'text/plain','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.woff2':'font/woff2','.woff':'font/woff','.ico':'image/x-icon','.wasm':'application/wasm'};
const server=createServer(async(req,res)=>{
  try {
    let p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(prefix){if(!p.startsWith(prefix+'/'))return res.writeHead(404).end();p=p.slice(prefix.length);}
    const f=resolve(root,'.'+p+(p.endsWith('/')?'index.html':''));
    if(!f.startsWith(root+sep))return res.writeHead(403).end();
    const bytes=await readFile(f); const type=extname(f);
    res.writeHead(200,{'Content-Type':mime[type]||'application/octet-stream'});
    res.end(type==='.html'?bytes.toString().replaceAll('; upgrade-insecure-requests',''):bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await (engine==='webkit'?webkit:chromium).launch(engine==='chromium'&&process.env.HOST_CHROMIUM_PATH?{executablePath:process.env.HOST_CHROMIUM_PATH}:{}).catch(e=>{server.close();throw e;});
await mkdir(evidence,{recursive:true});
const day=d=>new Date(Date.now()+d*86400000).toISOString().slice(0,10);
const eventRef='x985-ahmedabad-'+day(5).replaceAll('-','');
const userId='10000000-0000-4000-8000-000000000001', profileId='20000000-0000-4000-8000-000000000001';
const plan={id:985,plan_ref:eventRef,title:'Board games and conversation',city_slug:'ahmedabad',category:'games',status:'approved',is_active:true,deleted_at:null,starts_on:day(5),starts_at:day(5)+'T12:00:00Z',ends_at:day(5)+'T14:00:00Z',area:'Riverfront',price:0,price_type:'free',seats:14,capacity:14,blurb:'A relaxed evening of board games and conversation with new friends.',event_type:'Board games',time_label:'5:30 PM',end_label:'7:30 PM',starts_time:'17:30',image_url:prefix+'/images/brand/host-cover.webp',steps:[],tags:[],host_id:null};
const city={slug:'ahmedabad',name:'Ahmedabad / Gandhinagar',is_live:true,timezone:'Asia/Kolkata'};
// Recreate disposable fixture rows for the route IDs embedded in this export.
// Published event dates, paths and titles are not modified by this audit.
const fixturePlans=new Map([[eventRef,plan]]);
for(const path of all.filter(p=>p.startsWith('/e/'))){
  const html=await readFile(join(root,path,'index.html'),'utf8');
  const ref=html.match(/\\"eventId\\":\\"([^"\\]+)/)?.[1];
  const parts=ref?.match(/^x(\d+)-(.+)-(\d{4})(\d{2})(\d{2})$/);
  if(!parts||fixturePlans.has(ref))continue;
  const starts=parts[3]+'-'+parts[4]+'-'+parts[5];
  fixturePlans.set(ref,{...plan,id:Number(parts[1]),plan_ref:ref,city_slug:parts[2],starts_on:starts,starts_at:starts+'T12:00:00Z',ends_at:starts+'T14:00:00Z',title:'Fixture meetup '+parts[1]});
}
const fixtureCities=[city,...[...new Set([...fixturePlans.values()].map(p=>p.city_slug).concat(all.filter(p=>/^\/meetups\/[^/]+\/$/.test(p)).map(p=>p.split('/')[2])))].filter(slug=>slug!==city.slug).map(slug=>({...city,slug,name:slug.replaceAll('-',' ')}))];
const asList=[...fixturePlans.values()];
const adminRange={from:day(0),to:day(6),events:{live:1,upcoming:1,completed:0,hidden:0,no_host:0,seats:14,booked:4},requests:{total:3,pending:1,confirmed:2,waitlisted:0,declined:0,expired:0,cancelled:0},per_day:[{day:day(0),events:1,requests:3}],next:[{id:985,title:plan.title,city:city.slug,starts_at:plan.starts_at,seats:14,booked:4,host:'Test host'}],hosts:[]};
const audience={totals:{unique_visitors:8,returning_visitors:2,visits:10,page_views:14},groups:[],events:[],signups:2};
const cityOperations={pending:1,waitlisted:0,host_applications:0,host_calls:0,check_ins_today:0,checked_in_today:0,upcoming_total:1,upcoming:[],activity:[],escalations:[]};
const user={id:userId,email:'ui-fixture@example.invalid',aud:'authenticated',role:'authenticated',created_at:'2024-01-01T00:00:00Z',app_metadata:{provider:'email'},user_metadata:{full_name:'Test member'},email_confirmed_at:'2024-01-01T00:00:00Z'};
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const token=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:userId,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600,session_id:'10000000-0000-4000-8000-000000000002',aal:'aal2'})+'.fixture';
const session={access_token:token,refresh_token:'isolated-fixture-token',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user};
const me={id:profileId,display_name:'Test member',city_slug:'ahmedabad',avatar_url:prefix+'/images/brand/host-cover.webp',bio:'I like board games and conversations.',role:'member',is_host:false,profile_score:90,profile_complete:true,phone_verified:true,email_verified:true,setup:{name:true,photo:true,phone:true,city:true},occupation:'Designer',three_words:[],prompt_q:null,prompt_a:null};
const apiHost=process.env.SITEWIDE_API_HOST||'localfixture.supabase.co';
const gameId=all.find(p=>p.startsWith('/games/')&&p!=='/games/')?.split('/')[2]||'would-you-rather';
async function mockContext(width,role='guest') {
  const device=width<600?devices[engine==='webkit'?'iPhone 13':'Pixel 5']:width<=1024?devices['iPad (gen 7)']:{};
  const ctx=await browser.newContext({...device,viewport:{width,height:width<600?844:900},hasTouch:width<=1024,deviceScaleFactor:1,reducedMotion:'reduce',serviceWorkers:'block'});
  await ctx.addInitScript(({key,role,session,profileId})=>{
    localStorage.setItem('mt-browsing-city',JSON.stringify('ahmedabad'));
    sessionStorage.setItem('mt-weekend-scroll-card','1');
    if(role!=='guest'){
      localStorage.setItem(key,JSON.stringify(session));
      localStorage.setItem('minglos-notify-dismissed:'+profileId,'1');
    }
  },{key:'sb-'+apiHost.split('.')[0]+'-auth-token',role,session,profileId});
  await ctx.routeWebSocket('**/*',socket=>socket.close());
  await ctx.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin===origin)return r.continue();
    if(url.hostname==='localfixture.invalid'&&url.pathname.startsWith('/images/')){
      try{return r.fulfill({body:await readFile(join(root,url.pathname)),contentType:mime[extname(url.pathname)]||'application/octet-stream'});}catch{return r.abort();}
    }
    if(!url.hostname.endsWith('.supabase.co'))return r.abort();
    const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':req.headers()['access-control-request-headers']||'*','Access-Control-Allow-Methods':'GET,POST,PATCH,PUT,DELETE,OPTIONS'};
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
    const op=url.pathname.split('/').pop();
    const host=role==='host';
    const data={
      cities:fixtureCities,custom_plans:asList,homepage_theme:{mode:'default',month:null,revision:0},
      plan_counts:asList.map(p=>({plan_ref:p.plan_ref,approved_seats:4,waitlisted:0,interested:1,skipped:0})),
      host_profiles:[{id:42,name:'Test host',city_slug:'ahmedabad',bio:'A welcoming meetup host',photo_url:plan.image_url,status:'active'}],
      event_catalog_verification:asList.map(p=>({plan_ref:p.plan_ref,ready:false,completed:p.starts_on<day(0)})),
      me:role==='guest'?null:{...me,is_host:host},
      my_team_access:role==='admin'?{is_super:true,cities:['ahmedabad']}:role==='city-admin'?{is_super:false,cities:['ahmedabad']}:null,
      users:[me],admin_dashboard_range:adminRange,admin_dashboard:{approvals:{waiting_for_me:0}},audience_report:audience,city_admin_operations:cityOperations,admin_payments_summary:{pending_refunds:0,pending_amount:0},host_my_events:[],user_private:[{user_id:profileId,full_name:'Test member',phone:'+919876543210',email:user.email,date_of_birth:'1998-01-01',gender:'woman',accepted_rules_at:'2024-01-01T00:00:00Z'}],
      my_host:host?{id:42,host_id:42,user_id:profileId,name:'Test host',status:'active',city_slug:'ahmedabad',reviews:0,avg_rating:null,bio:'Welcome to our meetup.',gallery:[],photo_url:plan.image_url}:null,
      public_host:{id:42,name:'Test host',city:'ahmedabad',bio:'Welcome to our meetup.',photo_url:plan.image_url,gallery:[],avg_rating:null,reviews:[],events:[]},
      admin_security_status:{eligible:true,unlocked:true,enforced:true,recent:true,expires_at:new Date(Date.now()+3600000).toISOString()},
      user,token:session,event_signup_mode:'review',my_waitlist_position:0,
      plan_requests:role==='guest'?[]:[{id:77,plan_ref:eventRef,user_id:profileId,status:'approved',party_size:1,created_at:day(-2)+'T10:00:00Z',decided_at:day(-1)+'T10:00:00Z',paid_at:null,refund_status:null,reconfirmed_at:null,is_complimentary:false}],my_door_token:'isolated-visual-fixture-pass',community_rooms:[],notifications:[],event_public_links:[{plan_id:985,slug:'board-games-and-conversation'}],
    };
    let payload=data[op]??[];
    if(op==='plan_counts'&&req.method()==='POST'){
      const refs=req.postDataJSON()?.p_refs||[];
      payload=payload.filter(p=>refs.includes(p.plan_ref));
    }
    if(req.headers().accept?.includes('vnd.pgrst.object')&&Array.isArray(payload))payload=payload[0]||null;
    return r.fulfill({status:200,headers:cors,json:payload});
  });
  return ctx;
}
const results=[];
const referenceFile=process.env.SITEWIDE_BASELINE_FILE;
const previous=referenceFile?JSON.parse(await readFile(referenceFile,'utf8')).results:[];
const prior=new Map(previous.map(x=>[x.route+'|'+x.width+'|'+x.role,x]));
const queue=[];
for(const width of widths){
  if(roleOnly)for(const [route,role] of [['/profile/','member'],['/saved/','member'],['/ticket/','member'],['/chat/','member'],['/play/','member'],['/santa/','member'],['/host/','host'],['/host/shared/','host'],['/host-profile/','host'],['/admin/','admin'],['/admin/','city-admin']])queue.push({route,width,role});
  else for(const route of chosen)queue.push({route,width,role:'guest'});
}
function target(route){
  if(route==='/event/'||route==='/ticket/')return origin+prefix+route+'?id='+eventRef;
  if(route==='/host-profile/')return origin+prefix+route+'?id=42';
  if(route==='/game/')return origin+prefix+route+'?id='+gameId;
  if(route==='/play/')return origin+prefix+route+'?game='+gameId;
  return origin+prefix+route;
}
async function perform(entry){
  const {route,width,role}=entry;
  const ctx=await mockContext(width,role);
  const p=await ctx.newPage();
  const errors=[],consoleErrors=[];
  p.on('pageerror',e=>errors.push(e.message.slice(0,200)));
  p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|net::ERR_|WebSocket|Fetch API cannot load|Load failed|CORS|blocked by|Content Security Policy/i.test(m.text()))consoleErrors.push(m.text().slice(0,200));});
  const result={route,width,role,template:templateOf(route),errors:[],issues:[]};
  try{
    const response=await p.goto(target(route),{waitUntil:'domcontentloaded',timeout:25000});
    assert(response?.ok(),'HTTP '+response?.status());
    await p.waitForLoadState('load',{timeout:35000}).catch(()=>{});
    const allowedGuestRedirect=role==='guest'&&['/admin/','/profile/','/ticket/','/chat/'].includes(route);
    const eventDetail=route.startsWith('/e/')||route==='/event/';
    await p.waitForFunction(({mustHaveToken,eventDetail})=>{
      const main=document.querySelector('main#main'),marker=main?.querySelector('[data-mg-ui]');
      return !!main?.innerText.trim()&&!main.querySelector('.route-loading,[data-page-pending=true]')&&
        (!mustHaveToken||marker&&(marker.getAttribute('data-mg-ui')==='home'||getComputedStyle(marker).getPropertyValue('--mg-navy').trim()==='#234a85'))&&
        (!eventDetail||main.querySelector('[class*="eventPage"]'));
    },{mustHaveToken:checkMarker,eventDetail},{timeout:35000}).catch(()=>{});
    await p.evaluate(()=>document.fonts?.ready).catch(()=>{});
    await p.waitForTimeout(role==='guest'?500:1000);
    const expectedRole = role==='guest'?null:({ '/profile/':'.profile-wrap','/saved/':'.your-plans','/ticket/':'.ticket-wrap .qr svg','/chat/':'[class$="_shell"]','/play/':'.og-wrap','/santa/':'.santa-grid','/host/':'.hd-head','/host/shared/':'.hd','/host-profile/':'.hp2','/admin/':'.admin-v2' })[route];
    if(expectedRole) await p.locator(expectedRole).first().waitFor({state:'visible',timeout:25000}).catch(()=>result.issues.push('authenticated fixture did not reach '+expectedRole));
    const inspect=()=>p.evaluate(()=>{
      const main=document.querySelector('main#main')||document.querySelector('main');
      const marker=main?.querySelector('[data-mg-ui]');
      const h=main?.querySelector('h1:not(.visually-hidden)');
      const visible=el=>{const b=el.getBoundingClientRect(),s=getComputedStyle(el);return b.width>0&&b.height>0&&s.visibility==='visible'&&s.display!=='none'&&!el.closest('[aria-hidden=true]')};
      const clipped=[];
      for(const el of main?.querySelectorAll('h1,h2,.btn,button[role=tab],input:not([type=checkbox],[type=radio],[type=range],[type=hidden]),select,textarea')??[]){
        if(!visible(el)||el.closest(['[data-ticket-card]','[aria-hidden=true]'].join(',')))continue;
        const b=el.getBoundingClientRect();
        if(b.right>innerWidth+3||b.left<-3) {
          const parent=el.closest('[role=tablist]');
          if(parent&&getComputedStyle(parent).overflowX!=='visible')continue;
          if(clipped.length<30)clipped.push(el.tagName+':'+(el.getAttribute('aria-label')||el.textContent||el.getAttribute('placeholder')||'').trim().slice(0,70));
        }
      }
      return {heading:h?.innerText?.trim()||'',headingColor:h?getComputedStyle(h).color:'',content:(main?.innerText||'').trim().slice(0,1100),marker:marker?.getAttribute('data-mg-ui')||'',routeMarker:marker?.getAttribute('data-mg-route')||'',pending:!!main?.querySelector('[data-page-pending=true],.route-loading'),token:marker?getComputedStyle(marker).getPropertyValue('--mg-navy').trim():'',overflow:document.documentElement.scrollWidth-innerWidth,clipped,header:!!document.querySelector('.site-header'),footer:!!document.querySelector('.site-footer'),admin:!!main?.querySelector('.admin-v2'),bodyWidth:innerWidth};
    });
    // Next's authentication redirect may replace the page after the original
    // workspace placeholder first appears. Wait for the destination itself.
    if(allowedGuestRedirect&&new URL(p.url()).pathname.slice(prefix.length).startsWith('/login')){
      await p.locator('main input[type=email]').first().waitFor({state:'visible',timeout:20000}).catch(()=>{});
    }
    let data;try{data=await inspect();}catch(e){if(!String(e).includes('Execution context was destroyed'))throw e;await p.waitForLoadState('domcontentloaded');await p.waitForTimeout(800);data=await inspect();}
    if(!data.content||data.pending||(checkMarker&&data.marker!=='home'&&!data.token)){
      await p.waitForFunction(()=>{const m=document.querySelector('main#main');return !!m?.innerText.trim()&&!m.querySelector('.route-loading,[data-page-pending=true]');},{},{timeout:15000}).catch(()=>{});
      await p.waitForTimeout(500);
      data=await inspect();
    }
    result.finalRoute=new URL(p.url()).pathname.slice(prefix.length);
    if(eventDetail&&!await p.locator('main [class*="eventPage"]').count())result.issues.push('event detail did not hydrate');
    Object.assign(result,data);result.errors=[...new Set(errors)];result.consoleErrors=[...new Set(consoleErrors)];
    if(!data.content)result.issues.push('empty main');
    if(data.pending)result.issues.push('page pending after wait');
    if(data.overflow>3)result.issues.push('document overflow '+data.overflow);
    if(data.clipped.length)result.issues.push(...data.clipped.map(x=>'out-of-bounds '+x));
    if(result.errors.length)result.issues.push(...result.errors.map(x=>'page error '+x));
    if(result.consoleErrors.length)result.issues.push(...result.consoleErrors.map(x=>'console error '+x));
    if(checkMarker){
      const expectedGroup=allowedGuestRedirect&&result.finalRoute.startsWith('/login')?'core':groupOf(route);
      if(data.marker!==expectedGroup)result.issues.push('route scope '+JSON.stringify(data.marker)+' expected '+expectedGroup);
      if(groupOf(route)!=='home'&&data.token!=='#234a85')result.issues.push('missing approved sapphire token');
    }else if(groupOf(route)!=='home'&&data.token!=='#234a85')result.baselineDesignMismatch=true;
    if(role==='admin'||role==='city-admin')if(!data.admin)result.issues.push('authenticated workspace not reached');
    if(/^(Loading|Preparing)( your)?\b/i.test(data.content)&&data.content.length<120)result.issues.push('loading state did not settle');
    const take=representative.get(templateOf(route))===route||role!=='guest'||result.issues.length;
    if(take&&!process.env.SITEWIDE_NO_SCREENSHOTS){
      const name=route.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')||'home';
      result.screenshot=join(evidence,engine+'-'+width+'-'+role+'-'+name+'.jpg');
      await p.screenshot({path:result.screenshot,type:'jpeg',quality:80,animations:'disabled',timeout:15000});
    }
  }catch(e){result.issues.push(String(e.message).slice(0,250));}
  finally{await ctx.close();}
  const prev=prior.get(route+'|'+width+'|'+role);
  result.newIssues=result.issues.filter(x=>!prev?.issues?.includes(x));
  results.push(result);
  if(result.issues.length)console.log('ISSUE',width,role,route,result.issues.join(' | '));
  else if(results.length%20===0)console.log('CHECKED',results.length);
}
try{
  const workers=Math.max(1,Math.min(5,Number(process.env.SITEWIDE_WORKERS||4)));
  await Promise.all(Array.from({length:workers},async()=>{let row;while(row=queue.shift())await perform(row);}));
  // Real client navigation must replace the route scope; the home stays unstyled.
  if(!baseline&&!roleOnly&&!process.env.SITEWIDE_SKIP_NAV){
    const ctx=await mockContext(1366);
    try {
      const p=await ctx.newPage();
      await p.goto(origin+prefix+'/events/',{waitUntil:'domcontentloaded'});
      await p.locator('main [data-mg-route="events"]').waitFor();
      const home=p.locator('.site-header a[href="'+prefix+'/"]').first();
      await home.click({timeout:10000});
      await p.locator('main [data-mg-ui="home"]').waitFor({timeout:15000});
      await p.goBack({waitUntil:'domcontentloaded'});
      await p.locator('main [data-mg-route="events"]').waitFor({timeout:15000});
      console.log('PASS client navigation route scope and browser back');
    }finally{await ctx.close();}
  }
} finally {
  await browser.close();server.close();
  const report={engine,baseline,exportRoot:root,routeCount:all.length,templateCount:representative.size,checked:results.length,passed:results.filter(x=>!x.issues.length).length,known:results.filter(x=>x.issues.length&&!x.newIssues.length).length,failed:results.filter(x=>x.newIssues.length).length,baselineDesignMismatches:results.filter(x=>x.baselineDesignMismatch).length,results};
  const path=join(evidence,engine+'-'+(baseline?'baseline':roleOnly?'roles':representatives?'representatives':'all')+'.json');
  await writeFile(path,JSON.stringify(report,null,2));
  console.log('SITEWIDE SUMMARY',JSON.stringify({...report,results:undefined}),path);
  if(!baseline&&report.failed)process.exitCode=1;
}
