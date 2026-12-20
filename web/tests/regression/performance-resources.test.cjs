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
assert.match(read('src/components/Home.tsx'),/near && ready && customLoaded \? landingCards/);
for(const f of ['src/components/plans.tsx','src/components/pages/LoginPage.tsx']){
 assert.doesNotMatch(read(f),/^import QRCode from/m);assert.match(read(f),/import\("qrcode"\)/);
}
// Verify date deduplication and alternating city order remain identical across IST midnight.
const cityPhotos=read('src/lib/cityPhotos.ts');
const source=cityPhotos.slice(cityPhotos.indexOf('let eventDayFormatter:'),cityPhotos.length);
const impl=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const fixture=[{key:'a1',src:'/a',caption:'Same meetup',day:'2026-12-19T18:29:00Z',city:'a'},
 {key:'a2',src:'/b',caption:'Same meetup',day:'2026-12-19T18:30:00Z',city:'a'},
 {key:'a3',src:'/c',caption:'Same meetup',day:'2026-12-20T00:00:00Z',city:'a'},
 {key:'a4',src:'/d',caption:'No date',day:null,city:'a'},
 {key:'b1',src:'/e',caption:'Other meetup',day:'2026-12-20',city:'b'}];
let created=0;
function CountingFormatter(...args){created++;return new Intl.DateTimeFormat(...args);}
const api={};
new Function('exports','snapshots','localShots','Intl',impl)(api,{},()=>[],{DateTimeFormat:CountingFormatter});
const actual=api.landingShots('a',['a','b'],fixture,[]);
assert.deepEqual(actual.map(p=>p.key),['a1','b1','a2','a4']);
assert.deepEqual(api.landingShots('a',['a','b'],fixture,[]),actual);
assert.equal(created,1,'one locale formatter shared across photos and renders');
console.log('IST event deduplication and carousel ordering unchanged: PASS');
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
}
run().catch(e=>{console.error(e);process.exitCode=1;});
