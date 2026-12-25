const fs=require('fs'), ts=require('typescript'),path=require('path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {webpack}=require('next/dist/compiled/webpack/webpack');
const web=process.cwd();
const dir=fs.mkdtempSync(path.join(web,'.attendee-test-'));
const eventPage=fs.readFileSync(path.join(web,'src/components/pages/EventPage.tsx'),'utf8');
assert.doesNotMatch(eventPage,/CommunityIllustration|community-avatar-illustrations/);
const src=fs.readFileSync(path.join(web,'src/components/EventBits.tsx'),'utf8');
const part=src.slice(src.indexOf('const AVATAR_COLORS'),src.indexOf('/* ---------- exact location'));
const fixture=`import React,{useState,useId} from "react"; import {createRoot} from "react-dom/client";
const picture="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><rect width="36" height="36" fill="orange"/></svg>');
const params=new URLSearchParams(location.search);
const total=Number(params.get('count')||60);
const photos=Array.from({length:total},(_,i)=>i%3===1?null:i===2?'missing.png':picture);
function useAttendees(){return {attendees:{count:total,photos},error:false,reload(){}}}
${part}
createRoot(document.getElementById("root")).render(<WhoComing planRef="fixture"/>);`;
process.chdir(dir);
fs.writeFileSync('fixture.js',ts.transpileModule(fixture,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
const base=fs.readFileSync(path.join(web,'src/app/globals.css'),'utf8').split('\n').filter(l=>/^\.faces-row|^\.who-coming/.test(l)).join('\n');
fs.writeFileSync('index.html', '<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:14px;font-family:Arial;--bd:#ddd;--paper:white;--ink:#333}.linkish{border:0;background:none;color:#304020}'+base+fs.readFileSync(path.join(web,'src/components/attendee-avatars.css'),'utf8')+'</style><div id="root"></div><script src="bundle.js"></script>');
(async()=>{
await new Promise((res,rej)=>webpack({mode:'production',optimization:{minimize:false},entry:path.resolve('fixture.js'),output:{path:process.cwd(),filename:'bundle.js'}},(e,s)=>e||s.hasErrors()?rej(e||s.toString()):res()));
const b=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for (const width of [320,390,768,1440]){
 const p=await b.newPage({viewport:{width,height:800}});
 await p.goto('file://'+path.resolve('index.html'));
 await p.getByRole('button',{name:'Show all 60 profiles'}).waitFor();
 assert.equal(await p.locator('.who-coming').count(),1);
 assert.equal(await p.locator('.guest-face').count(),11);
 assert.equal(await p.locator('.guest-face-more').innerText(),'+50');
 assert.equal(await p.locator('.who-coming p').innerText(),'60 people are going');
 await p.locator('.guest-face img[hidden]').waitFor({state:'attached'}); assert.equal(await p.locator('.guest-face img[hidden]').count(),1);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const boxes=await p.locator('.guest-face').evaluateAll(xs=>xs.slice(0,2).map(x=>({left:x.getBoundingClientRect().left,right:x.getBoundingClientRect().right})));assert.ok(boxes[0].right>boxes[1].left);
 await p.getByRole('button',{name:'Show all 60 profiles'}).click();assert.equal(await p.locator('.guest-face').count(),60);assert.equal(await p.locator('.guest-face-more').count(),0);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await p.getByRole('button',{name:'Show fewer profiles'}).click();assert.equal(await p.locator('.guest-face').count(),11);
 await p.goto('file://'+path.resolve('index.html')+'?count=0');await p.getByText('Nobody confirmed yet. Be one of the first!').waitFor();assert.equal(await p.locator('.guest-face').count(),0);
 console.log('PASS '+width+'px: actual component, overlap, fallback, expand/collapse, count, zero state, no overflow');
 await p.close();
}}finally{await b.close(); process.chdir(web);fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
