const fs=require('fs'), ts=require('typescript'),path=require('path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {webpack}=require('next/dist/compiled/webpack/webpack');
const web=process.cwd();
const dir=fs.mkdtempSync(path.join(web,'.attendee-test-'));
const eventPage=fs.readFileSync(path.join(web,'src/components/pages/EventPage.tsx'),'utf8');
assert.match(eventPage,/<WhoComing planRef=\{e.id\} \/>/);
assert.doesNotMatch(eventPage,/representative=|offlineGuests:|CommunityIllustration/);
const src=fs.readFileSync(path.join(web,'src/components/EventBits.tsx'),'utf8');
const part=src.slice(src.indexOf('/* ---------- who\'s coming'),src.indexOf('/* ---------- exact location'));
const fixture=`import React from "react"; import {createRoot} from "react-dom/client";
const picture="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><rect width="36" height="36" fill="orange"/></svg>');
const params=new URLSearchParams(location.search);
const total=Number(params.get('count')||60);
const photos=Array.from({length:Number(params.get("photos") ?? total)},(_,i)=>i%3===1?null:i===2?'missing.png':picture);
function useAttendees(){return {attendees:params.has('loading') ? null : {count:total,photos},error:params.has('error'),reload(){document.body.dataset.retried='yes'}}}
${part}
createRoot(document.getElementById("root")).render(<WhoComing planRef="fixture" compact={params.has("compact")}/>);`;
process.chdir(dir);
fs.writeFileSync('fixture.js',ts.transpileModule(fixture,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
const base=fs.readFileSync(path.join(web,'src/app/globals.css'),'utf8').split('\n').filter(l=>/^\.faces-row|^\.who-coming|^\.who-compact/.test(l)).join('\n');
fs.writeFileSync('index.html','<meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{margin:14px;font-family:Arial;--bd:#ddd;--paper:white;--ink:#333}'+base+fs.readFileSync(path.join(web,'src/components/attendee-avatars.css'),'utf8')+'</style><div id="root"></div><script src="bundle.js"></script>');
(async()=>{
await new Promise((res,rej)=>webpack({mode:'production',optimization:{minimize:false},entry:path.resolve('fixture.js'),output:{path:process.cwd(),filename:'bundle.js'}},(e,s)=>e||s.hasErrors()?rej(e||s.toString()):res()));
const b=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const width of [320,390,768,1440]){
 const p=await b.newPage({viewport:{width,height:800}});const url='file://'+path.resolve('index.html');
 for(const [count,photos] of [[1,1],[7,7],[60,60],[60,3],[3,0],[150,150]]){
   await p.goto(url+'?count='+count+'&photos='+photos);
   const card=p.locator('.who-coming');await card.waitFor();
   assert.match(await card.innerText(),new RegExp(count+' '+(count===1?'person is':'people are')+' going'));
   assert.equal(await card.locator('.guest-face').count(),photos);
   assert.equal(await card.locator('.guest-face svg').count(),photos);
   assert.match(await card.innerText(),/Only profile photos are shown, never names/);
   assert.equal(await card.locator('.faces-row').getAttribute('aria-label'),'Profile photos of '+photos+' confirmed guests');
   // Each row may wrap; every thumbnail stays in the viewport horizontally.
   const fits=await card.locator('.guest-face').evaluateAll(xs=>xs.every(x=>x.getBoundingClientRect().left>=0&&x.getBoundingClientRect().right<=innerWidth));
   assert.ok(fits);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await p.goto(url+'?count=7'); await p.locator('.guest-face').nth(2).locator('img[hidden]').waitFor({state:'attached'});
 await p.goto(url+'?count=0'); await p.getByText('Nobody confirmed yet. Be one of the first!').waitFor();assert.equal(await p.locator('.guest-face').count(),0);
 await p.goto(url+'?error'); await p.getByRole('alert').waitFor();await p.getByRole('button',{name:'Retry'}).click();assert.equal(await p.locator('body').getAttribute('data-retried'),'yes');
 await p.goto(url+'?count=3&compact');await p.locator('.who-compact').waitFor();assert.match(await p.locator('.who-compact').innerText(),/3 going/);
 await p.goto(url+'?loading');await p.locator('.skeleton').waitFor({state:'attached'});
 await p.close();console.log('PASS '+width+'px: real confirmed photos/count, wrap, fallbacks, empty/loading/error and compact');
}}finally{await b.close();process.chdir(web);fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
