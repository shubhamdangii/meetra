const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const read=p=>fs.readFileSync(p,'utf8');
const swiper=read('src/components/pages/SwipePage.tsx'),images=read('scripts/mobile-images.mjs');
assert.match(swiper,/setInterval\(refresh,10000\)/);
assert.match(swiper,/setRevision\(v=>v\+1\)/,'own vote refresh remains immediate');
assert.doesNotMatch(swiper,/className=\{\`\$\{styles.ghost\}[\s\S]{0,250}<img/);
assert.match(images,/\[96,160,224,320,480,720,960\]/);
assert.match(images,/\[96,128,160,192\]/);
assert.match(read('src/components/CityCarousel.tsx'),/min\(297px, calc\(92vw - 45px\)\)/);
assert.match(read('src/components/Home.tsx'),/lazy\(\(\) => import\(".\/vendor\/reactbits\/CircularCarousel"\)\)/);
const home=read('src/components/Home.tsx');
assert.match(home,/const \[deckRef, near\] = useNearby<HTMLElement>\(80\)/);
assert.match(home,/const cards = useMemo\(\(\) => near && ready && customLoaded && !catalogError \? landingCards\(list, now\) : \[\], \[near, ready, customLoaded, catalogError, list, now\]\)/);
assert.match(home,/<section id="deck" className="feed-deck" ref=\{deckRef\} data-season=\{feedMonth\?\?undefined\} style=\{feedMonth\?colors\(feedMonth\):undefined\}>/);
assert.match(home,/!ready \|\| !customLoaded \|\| !near \? <div className="skeleton deck-skel"/);
for(const f of ['src/components/plans.tsx','src/components/pages/LoginPage.tsx']){
 assert.doesNotMatch(read(f),/^import QRCode from/m);assert.match(read(f),/import\("qrcode"\)/);
}
// Route styles must arrive with the static route, including for visitors without JavaScript.
function exportedCss(route){
 const html=read(`out/${route}index.html`);
 return [...html.matchAll(/<link rel="stylesheet" href="[^"]*\/(_next\/static\/chunks\/[^"]+\.css)"/g)]
  .map(([,file])=>read(`out/${file}`)).join("");
}
const homeCss=read('out/site.css')+exportedCss('');
for(const [route,selector] of [
 ['admin/','.adm-tabs'],['host/','.creator-live-stats'],['host/shared/','.ci-frame'],
 ['host-profile/','.hp2-verified'],['games/trivia/','.gm-stage'],
 ['santa/','.santa-room-metrics'],
]){
 assert.ok(!homeCss.includes(selector+'{'),`${selector} stays off the homepage`);
 assert.ok(exportedCss(route).includes(selector+'{'),`${route} exports ${selector}`);
}
console.log('Route styles load with their static page and stay out of the homepage: PASS');

async function run(){
 const src=read('src/components/CommunityDiscovery.tsx');
 const fn=ts.transpileModule(src.slice(src.indexOf('const privateReads'),src.indexOf('export function useTribes')), {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 const shared=new Function(fn+'\nreturn concurrentRead')();
 const client={},other={},calls=[];let release;
 const loader=()=>{calls.push(1);return new Promise(r=>release=r);};
 const a=shared(client,'tribes:1',loader),b=shared(client,'tribes:1',loader);
 assert.equal(a,b);assert.equal(calls.length,1);
 assert.notEqual(shared(client,'tribes:2',()=>Promise.resolve([])),a);
 assert.notEqual(shared(other,'tribes:1',()=>Promise.resolve([])),a);
 release(['x']);assert.deepEqual(await a,['x']);
 assert.deepEqual(await shared(client,'tribes:1',()=>Promise.resolve(['fresh'])),['fresh']);
 await assert.rejects(shared(client,'tribes:1',()=>Promise.reject(Error('network'))));
 assert.equal(await shared(client,'tribes:1',()=>Promise.resolve(5)),5);
 console.log('Concurrent private reads deduplicate, isolate users/clients and retry after failure: PASS');
 const listeners={},fetches=[],cache=new Map();
 const context={self:{registration:{scope:'https://minglos.test/'},location:{origin:'https://minglos.test'},addEventListener:(n,f)=>listeners[n]=f},URL,Response,fetch:async req=>{fetches.push(req.url);return new Response('network');},caches:{match:async req=>cache.get(req.url),open:async()=>({put:async(req,r)=>cache.set(req.url,r),match:async req=>cache.get(req.url)})}};
 vm.runInNewContext(read('public/sw.js'),context);
 async function request(url){let promise;listeners.fetch({request:{url,method:'GET',mode:'cors'},respondWith:p=>promise=p,waitUntil:()=>{}});return promise?await promise:null;}
 const v='https://minglos.test/site.css?v=012345abcdef',newv='https://minglos.test/site.css?v=012345abcdee';
 assert.equal(await (await request(v)).text(),'network');await new Promise(r=>setImmediate(r));
 assert.equal(await (await request(v)).text(),'network');assert.equal(fetches.length,1,'same deployment CSS cached');
 await request(newv);assert.equal(fetches.length,2,'new release requests new CSS');
 assert.equal(await request('https://minglos.test/site.css'),null,'unversioned stylesheet uses normal browser behavior');
 assert.equal(await request('https://api.example.test/rest/v1/custom_plans'),null,'no API or personal data cached');
 console.log('Versioned CSS cache reuse, fresh release and uncached API requests: PASS');
 // The two-release PWA regression must pass before production publishing.
 const {execFileSync}=require('node:child_process');
 execFileSync(process.execPath,['tests/regression/pwa-release-update.test.cjs','--export'],{stdio:'inherit'});
 execFileSync(process.execPath,['tests/regression/pwa-release-update.test.cjs','--export'],{stdio:'inherit',env:{...process.env,PWA_BROWSER:'webkit',PWA_TEST_BASE:'/meetra'}});
}
run().catch(e=>{console.error(e);process.exitCode=1;});
