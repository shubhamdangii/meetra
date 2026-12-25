const fs=require('fs'), ts=require('typescript'),path=require('path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {webpack}=require('next/dist/compiled/webpack/webpack');
const web=process.cwd();
const dir=fs.mkdtempSync(path.join(web,'.attendee-test-'));
const eventPage=fs.readFileSync(path.join(web,'src/components/pages/EventPage.tsx'),'utf8');
assert.doesNotMatch(eventPage,/CommunityIllustration|community-avatar-illustrations/);
const src=fs.readFileSync(path.join(web,'src/components/EventBits.tsx'),'utf8');
const part=src.slice(src.indexOf('const AVATAR_COLORS'),src.indexOf('/* ---------- exact location'));
const fixture=`import {motion,useReducedMotion} from "framer-motion"; import React,{useState,useId} from "react"; import {createRoot} from "react-dom/client";
const picture="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><rect width="36" height="36" fill="orange"/></svg>');
const params=new URLSearchParams(location.search);
document.body.dataset.ready="yes"; const total=Number(params.get('count')||60);
const photos=Array.from({length:Number(params.get("photos") ?? total)},(_,i)=>i%3===1?null:i===2?'missing.png':picture);
function useAttendees(){return {attendees:params.has('empty') ? {} : {count:total,photos:params.has('missing') ? undefined : photos},error:false,reload(){}}}
${part.replace('process.env.NEXT_PUBLIC_BASE_PATH','""')}
createRoot(document.getElementById("root")).render(<WhoComing planRef="fixture" seats={Number(params.get("seats")||150)} representative={params.has("bolly")||params.has("event")?{avatarStrip:"avatars.svg",offlineGuests:params.has("bolly")?60:0}:undefined}/>);`;
process.chdir(dir);
const avatars=fs.readFileSync(path.join(web,'public/images/events/bollytech-bhilwara-20261226/avatars.svg'),'utf8');
assert.equal(avatars.match(/<image /g).length,10);
assert.equal(avatars.match(/<text /g).length,4);
assert.equal([...avatars.matchAll(/>([A-Z])<\/text>/g)].map(m=>m[1]).sort().join(''),'AMST');
assert.match(eventPage,/seats=\{e.seats\} representative=/);
assert.match(eventPage,/offlineGuests: bolly \? 60 : 0/);
fs.writeFileSync('avatars.svg',avatars);
fs.writeFileSync('fixture.js',ts.transpileModule(fixture,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
const base=fs.readFileSync(path.join(web,'src/app/globals.css'),'utf8').split('\n').filter(l=>/^\.faces-row|^\.who-coming/.test(l)).join('\n');
fs.writeFileSync('index.html', '<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:14px;font-family:Arial;--bd:#ddd;--paper:white;--ink:#333}.linkish{border:0;background:none;color:#304020}'+base+fs.readFileSync(path.join(web,'src/components/attendee-avatars.css'),'utf8')+'</style><div id="root"></div><script src="bundle.js"></script>');
(async()=>{
await new Promise((res,rej)=>webpack({mode:'production',optimization:{minimize:false},entry:path.resolve('fixture.js'),output:{path:process.cwd(),filename:'bundle.js'}},(e,s)=>e||s.hasErrors()?rej(e||s.toString()):res()));
const b=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for (const width of [320,390,768,1440]){
 const p=await b.newPage({viewport:{width,height:800}});
 await p.goto('file://'+path.resolve('index.html'));
 const url='file://'+path.resolve('index.html');
 const card=p.locator('.event-guest-preview');
 await card.locator('h3').waitFor();
 assert.equal(await card.innerText().then(s=>s.replace(/\s+/g,' ')), "Who's coming +53");
 await p.waitForFunction(()=>Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0));
 assert.equal(await card.locator('img').count(),7);
 const boxes=await card.locator('.event-guest-row > *').evaluateAll(xs=>xs.map(x=>x.getBoundingClientRect().toJSON()));
 assert.equal(boxes.length,8);
 assert.ok(boxes.every((box,i)=>box.top===boxes[0].top && (!i || box.left<boxes[i-1].right)));
 assert.ok(boxes.at(-1).right<=width);
 for(const [count,photos,shown,more] of [[7,15,7,''],[8,15,7,'+1'],[60,3,1,'+59'],[3,0,0,'+3'],[150,150,7,'+143']]){
   await p.goto(url+'?count='+count+'&photos='+photos);
   await card.locator('h3').waitFor();
   await p.waitForFunction(()=>Array.from(document.images).every(i=>i.complete&&i.naturalWidth>0));
   assert.equal(await card.locator('img').count(),shown);
   assert.equal(await card.locator('.event-guest-row').textContent(),more);
 }
 await p.goto(url+'?count=6&missing');
 assert.equal(await card.locator('span').innerText(),'+6');
 await p.goto(url+'?empty');
 await p.waitForSelector('body[data-ready=yes]');
 assert.equal(await card.count(),0);
 await p.goto(url+'?count=0');
 await p.waitForSelector('body[data-ready=yes]');
 assert.equal(await card.count(),0);
 console.log('PASS '+width+'px: overlap, overflow count, missing photos, empty event');
 for(const [seats,count,shown,extra] of [[20,0,6,0],[20,1,6,0],[20,5,6,0],[20,6,6,0],[20,7,7,0],[2,0,1,0],[150,0,14,0],[20,8,8,0],[20,9,8,1],[20,10,8,2],[12,6,4,2],[2,2,1,1],[150,61,14,47],[20,6,6,0]]){
   await p.goto(url+'?event&count='+count+'&seats='+seats);
   await card.locator('h3').waitFor();
   assert.equal(await card.locator('img').count(),shown);
   assert.equal(await card.locator('strong').count(),extra?1:0);
   if(extra) assert.equal(await card.locator('strong').innerText(),'+'+extra);
   assert.doesNotMatch(await card.innerText(),/Be the first/);
   assert.equal((await card.locator('h3').innerText()).trim(), "Who's coming");
   assert.doesNotMatch(await card.innerText(), /Illustrative avatars/i);
   assert.equal(await card.locator('.guest-preview-note').isVisible(),false);
   await card.getByRole('button').click();
   assert.ok((await card.innerText()).includes(count+(count===1?' guest is':' guests are')+' confirmed'));
   assert.doesNotMatch(await card.innerText(),/offline bookings/);
   assert.match(await card.innerText(),/avatars are fictional/);
   await card.getByRole('button').click();
   assert.equal(await card.locator('.guest-preview-note').isVisible(),false);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 for(const count of [0,1,2,60,90]){
   await p.goto(url+'?bolly&count='+count);
   assert.equal(await card.locator('strong').innerText(),'+'+(count+60-14));
   await p.waitForFunction(()=>document.images[0]?.naturalWidth>0);
   const row = card.locator('.guest-preview-line');
   const stats = await row.evaluate(el=>{
     const imgs = Array.from(el.querySelectorAll('img'));
     const last = el.querySelector('strong');
     return [imgs.length, imgs.every(i=>i.complete && i.naturalWidth===1736 && i.offsetWidth>=18),
       imgs[0].offsetLeft, last.offsetLeft + last.offsetWidth - el.clientWidth,
       Math.abs(imgs[0].offsetTop - imgs[13].offsetTop)];
   });
   assert.equal(stats[0],14);
   assert.ok(stats[1]);
   assert.ok(Math.abs(stats[2])<=1 && Math.abs(stats[3])<=1 && stats[4]<=1);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const info=card.getByRole('button',{name:'About representative avatars'});
   await info.click();
   assert.match(await card.innerText(),/avatars are fictional/);
   assert.ok((await card.innerText()).includes((count+60)+' guests are confirmed'));
   assert.equal(await card.locator('a').getAttribute('href'),'/privacy/#event-avatars');
   await info.click();
   assert.equal(await card.locator('a').isVisible(),false);
 }
 await p.close();
}}finally{await b.close(); process.chdir(web);fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
