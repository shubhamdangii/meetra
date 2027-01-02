// Read-only live user UI/link audit against the currently published staging build.
// The only allowed stateful auth request is password login of the synthetic QA user.
import {chromium,request} from '@playwright/test';
import pg from 'pg';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const base='https://shubhamdangii.github.io/meetra-staging/';
const root=new URL(base);const prefix=root.pathname;const origin=root.origin;
const ref='xzpujadspyhrtassekkd',api='https://'+ref+'.supabase.co';
const pw=process.env.STAGING_QA_PASSWORD, key=process.env.STAGING_SUPABASE_ANON_KEY;
assert.equal(process.env.STAGING_SUPABASE_URL,api);assert.ok(pw&&key&&process.env.STAGING_DB_PASSWORD);
const expected=process.env.EXPECTED_PUBLISHED_SOURCE;assert.match(expected,/^[0-9a-f]{40}$/);
const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true}});
const allowed=new Set(['me','my_team_access','my_host','admin_security_status','my_notifications','my_push_sub_registered','my_event_photo_albums','my_saved_event_watches','my_invites','my_discover_swipes','my_familiar_faces','my_familiar_faces_enabled','my_tribes','my_community_blocks','community_rooms']);
let browser, http; const pages=[],issues=[],links=new Map(),external=new Map(),blocked=new Set(),authResults=[],navResults=[],hashChecks=[];
const out='user-ui-audit-artifacts';
const gameSlugs=['antakshari','deep-end','dumb-charades','emoji-charades','first-table','heads-up','hot-seat','house-party','housie','mafia','memory-match','never-have-i-ever','secret-santa','secret-vote','sketch-bot','speed-friending','spin','spot-the-switch','story-chain','taboo','this-or-that','trivia','truth-or-dare','two-truths','undercover','word-chain','word-scramble','would-you-rather'];
const guides=['board-game-meetups','booking-prices-and-cancellations','christmas-new-year-meetup-ideas','date-night-ideas','find-local-events','first-solo-meetup','free-and-affordable-meetups','host-a-meetup','make-new-friends','meetup-safety','speed-friending'];
const publicCore=['','events/','swipe/','past/','games/','play/','host/','hosts/','meetups/','guides/','about/','contact/','partners/','safety/','privacy/','terms/','refunds/','delivery/','login/','saved/','profile/','chat/','ticket/','event/','host-profile/','event-photos/','game/','santa/','playlab/'];
const signedCore=['','events/','swipe/','saved/','profile/','profile/?welcome=1','host/','past/','games/','play/','chat/','hosts/','meetups/','guides/','about/','contact/','partners/','safety/','privacy/','terms/','refunds/','delivery/','ticket/'];
const screenshotCore=new Set(['','events/','swipe/','saved/','profile/','host/','past/','games/','play/','chat/','login/','host-profile/','event/','hosts/','about/','contact/']);
const sanitizedPath=u=>{try{const x=new URL(u,base);let path=x.pathname.startsWith(prefix)?'/'+x.pathname.slice(prefix.length):x.pathname;path=path.replace(/\/[a-f0-9]{8}-[a-f0-9-]{27,}/ig,'/[id]');return path+(x.search?'?'+[...x.searchParams.keys()].sort().map(k=>k+'=[value]').join('&'):'')+(x.hash?x.hash.slice(0,100):'');}catch{return '[invalid URL]';}};
const safeText=s=>String(s??'').replaceAll(pw,'[REDACTED]').replaceAll(key,'[REDACTED]').replace(/\S+@\S+\.\S+/g,'[EMAIL]').replace(/eyJ[A-Za-z0-9_.-]+/g,'[TOKEN]').replace(/[a-f0-9]{8}-[a-f0-9-]{27,}/ig,'[ID]').replace(/\s+/g,' ').slice(0,190);
const issue=(kind,lane,path,note)=>{const item={kind,lane,path,note:safeText(note)};issues.push(item);console.log('ISSUE '+JSON.stringify(item));};
const note=(kind,x)=>console.log(kind+' '+JSON.stringify(x));
function recordLinks(list,lane,from){
 for(const a of list){
  if(!a.href)continue;
  let u;try{u=new URL(a.href,base)}catch{issue('invalid-link',lane,from,a.label);continue;}
  if(u.origin===origin&&u.pathname.startsWith(prefix)){
   // Sensitive QR/invite values are never returned in logs; clicking them is not needed.
   const k=u.href;if(!links.has(k))links.set(k,{url:k,label:safeText(a.label),sources:new Set()});
   links.get(k).sources.add(lane+':'+from);
   if(u.pathname.startsWith(prefix+'design/')||u.pathname.startsWith(prefix+'design1/'))issue('legacy-preview-link',lane,from,safeText(a.label)+' -> '+sanitizedPath(u));
   if(u.pathname.startsWith(prefix+'admin/')||u.pathname.startsWith(prefix+'host/shared/'))issue('staff-link-visible',lane,from,safeText(a.label)+' -> '+sanitizedPath(u));
  }else if(u.origin===origin){
   issue('leaves-staging-base',lane,from,safeText(a.label)+' -> '+u.pathname);
  }else{
   const domain=u.protocol==='mailto:'?'mailto':u.protocol==='tel:'?'tel':u.host||u.protocol;
   const kind=['https:','http:','mailto:','tel:','whatsapp:','sms:'].includes(u.protocol)?'external':'unusual';
   const key=domain+' '+safeText(a.label);external.set(key,{domain,label:safeText(a.label),kind});
   if(kind==='unusual')issue('unusual-link-protocol',lane,from,domain+' '+a.label);
  }
 }
}
async function visibleData(p){
 return p.evaluate(()=>{
  const vis=e=>{const c=getComputedStyle(e);return e.getClientRects().length>0&&c.display!=='none'&&c.visibility!=='hidden'&&Number(c.opacity)>0.01};
  const txt=e=>(e?.innerText||e?.getAttribute('aria-label')||'').trim().replace(/\s+/g,' ').slice(0,100);
  const h=document.querySelector('header.site-header');
  const tabs=document.querySelector('nav[aria-label="Main (mobile)"]');
  const nav=h?.querySelector('nav[aria-label="Main"]');
  const visibleLinks=[...document.querySelectorAll('a[href]')].filter(vis).map(a=>({href:a.href,label:txt(a)||a.getAttribute('aria-label')||'[image/link]'}));
  const mobileW=innerWidth,scrollW=Math.max(document.documentElement.scrollWidth,document.body?.scrollWidth||0);
  const headings=[...document.querySelectorAll('h1,h2')].filter(vis).map(txt).filter(Boolean).slice(0,8);
  const text=document.body.innerText||'';
  const clipped=[...document.querySelectorAll('main h1,main h2,main h3,main label,main button,header button,header a,nav a')].filter(e=>vis(e)&&e.getBoundingClientRect().width>0&&e.scrollWidth>e.clientWidth+7&&getComputedStyle(e).overflowX!=='visible').map(e=>({tag:e.tagName,txt:txt(e),diff:e.scrollWidth-e.clientWidth})).slice(0,8);
  const imageFailures=[...document.images].filter(i=>vis(i)&&i.complete&&i.naturalWidth===0&&i.currentSrc&&new URL(i.currentSrc,location.href).origin===location.origin).map(i=>({alt:(i.alt||'').slice(0,80),path:new URL(i.currentSrc,location.href).pathname.split('/').slice(-2).join('/')})).slice(0,8);
  const missingNames=[...document.querySelectorAll('a[href],button')].filter(e=>vis(e)&&!txt(e)&&!e.getAttribute('title')&&!e.querySelector('img[alt]')&&!e.hasAttribute('aria-labelledby')).length;
  return {headings,links:visibleLinks,header:h?{classes:h.className,theme:h.getAttribute('data-customer-theme'),customer:h.hasAttribute('data-customer-ui'),nav:nav?vis(nav)?txt(nav):'hidden':null}:null,tabs:tabs&&vis(tabs)?txt(tabs):null,width:mobileW,scrollW,clipped,imageFailures,missingNames,legacyBrand:/\bmeetra\b/i.test(text),oldLanding:['Start here','Coming up plans','More from Minglos'].filter(x=>text.includes(x)),loading:!!document.querySelector('[data-page-pending="true"]'),bodyLength:text.trim().length,notFound:/^(404|Page not found|Meetup not found)$/im.test(text),errors:/Something went wrong|Could not load (your|the|events|plans)|Failed to load/i.test(text),footer:!!document.querySelector('footer'),fonts:document.body?getComputedStyle(document.body).fontFamily:null};
 });
}
async function openMenus(p,lane,from){
 const selectors=['button.avatar-btn','button[aria-label="More"][aria-haspopup="menu"]','button[aria-label="Menu"][aria-haspopup="dialog"]'];
 for(const sel of selectors){
  const target=p.locator(sel).filter({visible:true}).first();if(!await target.count())continue;
  try{await target.click({timeout:2500});await p.waitForTimeout(180);recordLinks((await visibleData(p)).links,lane,from+' (menu)');await p.keyboard.press('Escape');const close=p.getByRole('button',{name:'Close menu',exact:true}).filter({visible:true}).first();if(await close.count())await close.click({timeout:1000}).catch(()=>{});await p.waitForTimeout(120);}catch{issue('menu-unverified',lane,from,sel);}
 }
}
async function createLane(name,width,signed){
 const mobile=width<600;
 const ctx=await browser.newContext({viewport:{width,height:mobile?844:900},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.routeWebSocket('**/*',socket=>socket.close());
 await ctx.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!==api&&url.origin!==origin)return route.abort();
  if(url.origin===origin&&!url.pathname.startsWith(prefix))return route.abort();
  if(url.origin===api&&!['GET','HEAD','OPTIONS'].includes(req.method())){
   const n=url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
   if(url.pathname!=='/auth/v1/token'&&!(req.method()==='POST'&&n&&allowed.has(n))){blocked.add(n?'rpc:'+n: req.method()+' '+url.pathname.replace(/\/[a-f0-9-]{32,}/ig,'/[id]'));return route.abort();}
  }
  return route.continue();
 });
 const p=await ctx.newPage();const state={errors:[],assetErrors:[]};
 p.on('pageerror',e=>state.errors.push(safeText(e.message)));
 p.on('response',r=>{try{const u=new URL(r.url());if(r.status()>=400&&u.origin===origin&&u.pathname.startsWith(prefix)&&['script','stylesheet','image','font'].includes(r.request().resourceType()))state.assetErrors.push(r.status()+' '+sanitizedPath(u));}catch{}});
 if(signed){
  try{
   await p.goto(base+'login/',{waitUntil:'domcontentloaded',timeout:25000});const toggle=p.getByRole('button',{name:'Log in with email instead',exact:true});const email=p.locator('#em');await email.or(toggle).first().waitFor({state:'visible',timeout:20000});if(!await email.isVisible())await toggle.click({timeout:15000});
   await email.fill('qa-u@example.invalid');await p.locator('#pw').fill(pw);await p.locator('form').filter({has:email}).locator('button[type=submit]').click({timeout:15000});
   await p.waitForFunction(k=>{try{return !!JSON.parse(localStorage.getItem(k)||'null')?.access_token&&JSON.parse(localStorage.getItem(k)).user.email==='qa-u@example.invalid'}catch{return false}},'sb-'+ref+'-auth-token',{timeout:25000});
   authResults.push({lane:name,pass:true});note('AUTH',{lane:name,pass:true});
  }catch{authResults.push({lane:name,pass:false});issue('login-blocker',name,'/login/','Synthetic normal user login did not produce a session');await ctx.close();return null;}
 }
 return {name,width,signed,mobile,ctx,p,state};
}
async function inspect(lane,path,options={}){
 const {p,name,state,mobile,signed}=lane;const url=new URL(path,base);
 if(url.origin!==origin||!url.pathname.startsWith(prefix))return;
 if(/\/(admin|host\/shared)(\/|$)/.test(url.pathname))return;
 const start=Date.now();state.errors=[];state.assetErrors=[];
 try{
  const r=await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:25000});await p.waitForTimeout(options.fast?400:750);
  // Allow the actual client page and account chrome to hydrate.
  await p.waitForFunction(()=>!document.querySelector('[data-page-pending="true"]')&&!!document.body&&document.body.innerText.trim().length>30,null,{timeout:9000}).catch(()=>{});
  await p.waitForTimeout(options.fast?120:250);
  const d=await visibleData(p);const route=sanitizedPath(url),resolved=sanitizedPath(p.url());
  const item={lane:name,path:route,resolved,http:r?.status()??null,headings:d.headings,header:d.header,tabs:d.tabs,width:d.width,scrollW:d.scrollW,loading:d.loading,notFound:d.notFound,bodyLength:d.bodyLength,clipped:d.clipped,missingNames:d.missingNames,imageFailures:d.imageFailures,legacyBrand:d.legacyBrand,oldLanding:d.oldLanding,errors:state.errors.slice(0,3),assetErrors:state.assetErrors.slice(0,5),footer:d.footer,fonts:d.fonts,visibleLinkCount:d.links.length,ms:Date.now()-start};
  pages.push(item);note('PAGE',{lane:name,path:route,http:item.http,resolved,head:d.headings[0]||'',chrome:d.header?.classes??null,theme:d.header?.theme??null,scrollWidth:d.scrollW,links:d.links.length,loading:d.loading});
  recordLinks(d.links,name,route);
  if(d.scrollW>d.width+4)issue('horizontal-overflow',name,route,'viewport '+d.width+' content '+d.scrollW);
  if(state.errors.length)issue('javascript-error',name,route,state.errors[0]);
  if(state.assetErrors.length)issue('same-origin-asset-error',name,route,state.assetErrors[0]);
  if(d.imageFailures.length)issue('broken-same-origin-image',name,route,d.imageFailures[0].path);
  if(d.loading)issue('loading-not-resolved',name,route,'A page loading marker stayed active');
  if(d.bodyLength<25)issue('empty-screen',name,route,'Very little visible content');
  if(d.legacyBrand)issue('legacy-visible-brand',name,route,'Meetra text appears in visible page content');
  if(route==='/'&&d.oldLanding.length)issue('old-home-content',name,route,d.oldLanding.join(', '));
  if(d.notFound&&!/\/(event|host-profile|game|ticket|event-photos)\/$/.test(route))issue('rendered-not-found',name,route,'Page appears not found');
  if(d.clipped.length)issue('possible-clipped-control',name,route,d.clipped.map(x=>x.tag+' '+x.txt+' ('+x.diff+'px)').join('; '));
  if(url.hash){
   const target=await p.evaluate(hash=>{const id=decodeURIComponent(hash.slice(1));const e=document.getElementById(id)||[...document.getElementsByName(id)][0];return {exists:!!e,visible:!!e&&e.getClientRects().length>0};},url.hash);
   hashChecks.push({lane:name,path:route,...target});if(!target.visible)issue('missing-anchor-target',name,route,'Hash target is missing or hidden on the rendered page');
  }
  if(options.menus)await openMenus(p,name,route);
  if(options.screenshot&&screenshotCore.has(path)){
   const nameFile=name+'-'+(path||'home').replace(/[^a-zA-Z0-9]+/g,'-')+'.png';
   await p.screenshot({path:out+'/'+nameFile,animations:'disabled',timeout:8000,mask:[p.locator('input,textarea')]}).catch(()=>{});
   if(path===''){await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await p.waitForTimeout(200);await p.screenshot({path:out+'/'+name+'-footer.png',animations:'disabled',timeout:8000,mask:[p.locator('input,textarea')]}).catch(()=>{});}
  }
 }catch(e){issue('route-unverified',name,sanitizedPath(url),safeText(e.message));}
}
async function navJourney(lane){
 if(!lane.signed)return;
 const {p,name,mobile}=lane;await p.goto(base,{waitUntil:'domcontentloaded'});await p.waitForTimeout(700);
 for(const [label,path] of [['Explore','events/'],['Discover','swipe/'],['Your plans','saved/'],['Account','profile/'],['Home','']]){
  try{
   let target=mobile?p.locator('nav[aria-label="Main (mobile)"]').getByRole('link',{name:label,exact:true}):p.locator('header.site-header').getByRole('link',{name:label,exact:true});
   if(!mobile&&label==='Your plans')target=p.locator('header.site-header').getByRole('link',{name:/My plans|Your plans/i});
   if(!mobile&&label==='Account')continue;
   if(!mobile&&label==='Home')target=p.locator('header.site-header').getByRole('link',{name:/minglos home/i});
   target=target.filter({visible:true}).first();if(!await target.count()){navResults.push({lane:name,label,pass:false,reason:'Link not directly available'});continue;}
   await target.click({timeout:5000});await p.waitForURL(u=>u.origin===origin&&u.pathname===prefix+path,{timeout:10000});
   await p.waitForTimeout(250);
   const d=await visibleData(p);navResults.push({lane:name,label,pass:true,header:d.header?.classes??null,tabs:d.tabs});recordLinks(d.links,name,'nav:'+label);
  }catch(e){navResults.push({lane:name,label,pass:false,reason:'Click/route did not verify'});}
 }
 note('NAV',navResults.filter(x=>x.lane===name));
}
async function checkLinks(){
 const items=[...links.values()].filter(a=>{const u=new URL(a.url);return ![...u.searchParams.keys()].some(k=>/token|secret|invite|code|pass|key/i.test(k))&&!/\/(admin|host\/shared)\//.test(u.pathname)});
 const unique=new Map();for(const a of items){const u=new URL(a.url);u.hash='';if(!unique.has(u.href))unique.set(u.href,a);}
 const result=[];const queue=[...unique.entries()];const working=Array.from({length:6},async()=>{while(queue.length){
  const [url,a]=queue.shift();try{const r=await http.get(url,{timeout:12000,maxRedirects:4,failOnStatusCode:false});const row={path:sanitizedPath(url),status:r.status(),final:sanitizedPath(r.url()),label:a.label,sources:[...a.sources].slice(0,5)};result.push(row);if(r.status()>=400)issue('internal-link-http', 'link-crawl',row.path,row.status+' '+a.label+' from '+row.sources[0]);await r.dispose();}catch{result.push({path:sanitizedPath(url),status:'unverified',label:a.label});issue('internal-link-unverified','link-crawl',sanitizedPath(url),a.label);}
 }});
 await Promise.all(working);return {result,unique:unique.size,excluded:links.size-items.length};
}
try{
 await mkdir(out,{recursive:true});
 await db.connect();await db.query('begin read only');
 const guard=(await db.query("select to_regclass('staging_provisioning.applied') is not null marker,private.host_promotion_channel_on('email') email_on,private.host_promotion_channel_on('whatsapp') wa_on,private.subadmin_email_on() sub_on,(select count(*) from auth.users a join public.users u on a.id=u.auth_id where a.email='qa-u@example.invalid' and not u.is_banned) as qa")).rows[0];
 assert.ok(guard.marker&&!guard.email_on&&!guard.wa_on&&!guard.sub_on&&Number(guard.qa)===1);
 const stable=(await db.query("select p.proname name from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' group by p.proname having bool_and(p.provolatile in ('s','i'))")).rows;stable.forEach(x=>allowed.add(x.name));await db.query('rollback');await db.end();
 http=await request.newContext();const before=await http.get(base+'ui-version.txt');assert.ok(before.ok());assert.equal((await before.text()).trim(),expected);note('VERSION',{published:expected});
 browser=await chromium.launch({headless:true});
 const lanes=await Promise.all([createLane('guest-desktop',1366,false),createLane('guest-mobile',390,false),createLane('user-desktop',1366,true),createLane('user-mobile',390,true)]);
 await Promise.all(lanes.filter(Boolean).map(async lane=>{
  const list=lane.signed?signedCore:[...publicCore,...(lane.mobile?gameSlugs.filter((_,i)=>i%2===0):gameSlugs.filter((_,i)=>i%2===1)).map(x=>'games/'+x+'/'),...(lane.mobile?guides.filter((_,i)=>i%2===0):guides.filter((_,i)=>i%2===1)).map(x=>'guides/'+x+'/')];
  for(const path of list)await inspect(lane,path,{screenshot:true,menus:path==='',fast:!screenshotCore.has(path)});
  await navJourney(lane);
 }));
 // Exercise real event, diary and public host detail links discovered from the catalogue.
 const dynamic=[...links.keys()].filter(h=>{const u=new URL(h);return ![...u.searchParams.keys()].some(k=>/token|secret|invite|code|pass|key/i.test(k))&&(/\/(event|host-profile|event-photos|ticket|game)\/$/.test(u.pathname)&&!!u.search||/\/(e|hosts|past|meetups)\/[^/]+/.test(u.pathname)&&!u.pathname.includes('_empty'));});
 const byType=new Map();for(const h of dynamic){const u=new URL(h);const type=u.pathname.slice(prefix.length).split('/')[0];if(!byType.has(type))byType.set(type,[]);if(byType.get(type).length<4)byType.get(type).push(h);}
 const selected=[...byType.values()].flat();note('DYNAMIC',{discovered:dynamic.length,selected:selected.length});
 await Promise.all(lanes.filter(l=>l?.signed).map(async lane=>{for(const h of selected)await inspect(lane,h,{screenshot:false,fast:true});}));
 const hashes=[...links.keys()].filter(h=>new URL(h).hash&&!/\/(admin|host\/shared)\//.test(new URL(h).pathname)).slice(0,20);
 const guest=lanes[0];if(guest)for(const h of hashes)await inspect(guest,h,{fast:true});
 const checked=await checkLinks();const after=await http.get(base+'ui-version.txt');assert.equal((await after.text()).trim(),expected);
 const summary={version:expected,pageVisits:pages.length,uniquePagePaths:new Set(pages.map(x=>x.path)).size,visibleLinkTargets:links.size,internalHttpChecked:checked.unique,internalHttpOk:checked.result.filter(x=>typeof x.status==='number'&&x.status<400).length,internalHttpFailed:checked.result.filter(x=>typeof x.status==='number'&&x.status>=400).length,internalExcludedSensitive:checked.excluded,externalUniqueLabelTargets:external.size,authResults,navResults,hashChecks,blockedMutations:[...blocked],issues:issues.reduce((a,r)=>(a[r.kind]=(a[r.kind]??0)+1,a),{})};
 await writeFile(out+'/audit.json',JSON.stringify({summary,pages,issues,internal:checked.result,external:[...external.values()]},null,2));
 note('SUMMARY',summary);if(authResults.some(x=>!x.pass))process.exitCode=1;
}finally{await browser?.close().catch(()=>{});await http?.dispose().catch(()=>{});await db.end().catch(()=>{});}
