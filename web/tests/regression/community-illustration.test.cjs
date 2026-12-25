const fs=require('node:fs'), ts=require('typescript'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {webpack}=require('next/dist/compiled/webpack/webpack');
const web=process.cwd();
const dir=fs.mkdtempSync(path.join(web,'.community-test-'));
const source=fs.readFileSync(path.join(web,'src/components/CommunityIllustration.tsx'),'utf8');
const grid=source.slice(source.indexOf('const INITIAL_SLOTS'),source.indexOf('export function CommunityIllustration()'));
const attendees=fs.readFileSync(path.join(web,'src/components/EventBits.tsx'),'utf8');
const actual=attendees.slice(attendees.indexOf('const AVATAR_COLORS'),attendees.indexOf('/* ---------- exact location'));
const portraits=JSON.parse(fs.readFileSync(path.join(web,'public/community-avatar-illustrations.json'),'utf8'));
assert.equal(portraits.length,60); assert.equal(new Set(portraits).size,60);
const fixture=`import React,{useState,useId} from "react"; import {createRoot} from "react-dom/client";
const portraits=${JSON.stringify(portraits)};
let current=1;
function useAttendees(){return {attendees:{count:current,photos:Array(current).fill(null)},error:false,reload(){}}}
${actual}
${grid}
function Harness(){const [count,setCount]=useState(1);current=count;return <><WhoComing planRef="test"/><IllustrativeAvatarGrid portraits={portraits}/><button type="button" onClick={()=>setCount(c=>c+1)}>Fixture: next confirmed guest</button></>}
createRoot(document.getElementById("root")).render(<Harness/>);`;
process.chdir(dir);
fs.writeFileSync('fixture.js',ts.transpileModule(fixture,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText);
const base=fs.readFileSync(path.join(web,'src/app/globals.css'),'utf8').split('\n').filter(l=>/^\.faces-row|^\.who-coming/.test(l)).join('\n');
const css=['attendee-avatars.css','community-illustration.css'].map(name=>fs.readFileSync(path.join(web,'src/components',name),'utf8')).join('\n');
fs.writeFileSync('index.html','<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:14px;font-family:Arial;--bd:#ddd;--paper:white;--ink:#333}.linkish{border:0;background:none;color:#304020}'+base+css+'</style><div id="root"></div><script src="bundle.js"></script>');
(async()=>{
await new Promise((res,rej)=>webpack({mode:'production',optimization:{minimize:false},entry:path.resolve('fixture.js'),output:{path:process.cwd(),filename:'bundle.js'}},(e,s)=>e||s.hasErrors()?rej(e||s.toString()):res()));
const b=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const width of [320,390,768,1440]){
const p=await b.newPage({viewport:{width,height:900}});
await p.goto('file://'+path.resolve('index.html'));
const panel=p.locator('.community-illustration'), real=p.locator('.who-coming');
await panel.waitFor({state:'visible'});
assert.equal(await real.locator('p').innerText(),'1 person is going');
assert.equal(await panel.locator('img').count(),7);
assert.equal(await panel.locator('[data-sample-initial]').count(),3);
assert.equal(await panel.locator('.community-avatar-more').innerText(),'+50');
assert.ok((await panel.innerText()).includes('not event attendees or registrations'));
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
const boxes=await panel.locator('.community-avatar').evaluateAll(xs=>xs.slice(0,2).map(x=>({left:x.getBoundingClientRect().left,right:x.getBoundingClientRect().right})));
assert.ok(boxes[0].right>boxes[1].left);
await p.getByRole('button',{name:'View all 60 fictional examples'}).click();
await p.waitForFunction(()=>[...document.querySelectorAll('.community-illustration img')].every(img=>img.complete&&img.naturalWidth>0));
assert.equal(await panel.locator('img').count(),42);
assert.equal(await panel.locator('[data-sample-initial]').count(),18);
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
await p.getByRole('button',{name:'Show fewer illustrations'}).click();
await p.getByRole('button',{name:'Fixture: next confirmed guest'}).click();
assert.equal(await real.locator('p').innerText(),'2 people are going');
assert.equal(await panel.locator('.community-avatar-more').innerText(),'+50');
assert.equal(await real.locator('.guest-face').count(),2);
assert.equal(await real.locator('.community-avatar').count(),0);
console.log('PASS '+width+'px: illustration labeled, mixed grid, images, overlap, expand/collapse, actual guest count updates independently');
await p.close();
}}finally{await b.close();process.chdir(web);fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
