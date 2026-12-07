const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../../public/sw.js'),'utf8');
function worker(base='',shared=new Map()){
 const handlers={},shown=[],opened=[],navigated=[],focused=[];
 const cache={open:async name=>{if(!shared.has(name))shared.set(name,new Map());const m=shared.get(name);return{match:async key=>m.get(String(key)),put:async(key,value)=>m.set(String(key),value),keys:async()=>[...m.keys()],delete:async key=>m.delete(String(key))}},keys:async()=>[...shared.keys()],delete:async name=>shared.delete(name)};
 const clients={matchAll:async()=>[],openWindow:async url=>opened.push(url),claim:async()=>{}};
 const self={location:{origin:'https://minglos.in'},registration:{scope:`https://minglos.in${base}/`,showNotification:async(t,o)=>shown.push({t,o})},clients,addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:()=>{}};
 vm.runInNewContext(source,{self,caches:cache,URL,Response,fetch:()=>{},console});
 async function push(d){let promise;handlers.push({data:{json:()=>d,text:()=>String(d)},waitUntil:p=>promise=p});await promise}
 async function click(raw){let promise;handlers.notificationclick({notification:{data:{url:raw},close:()=>{}},waitUntil:p=>promise=p});await promise}
 return{push,click,shown,opened,clients,shared};
}
(async()=>{
 let w=worker();await Promise.all([w.push({title:'Seat',tag:'minglos-1',url:'/event/?id=1'}),w.push({title:'Seat',tag:'minglos-1',url:'/event/?id=1'})]);assert.equal(w.shown.length,1);assert.equal(w.shown[0].o.renotify,false);
 let next=worker('',w.shared);await next.push({title:'Seat',tag:'minglos-1'});assert.equal(next.shown.length,0);console.log('PASS concurrent and replayed push tags show only once, including worker restart');
 for(const raw of ['https://evil.example/','//evil.example/','javascript:alert(1)','/\\evil.example/','https://minglos.in@evil.example/']){w=worker();await w.click(raw);assert.equal(w.opened[0],'https://minglos.in/saved/')}console.log('PASS external and unsafe notification targets stay on this site');
 for(const base of['','/meetra']){w=worker(base);await w.click('/meetra/event/?id=2');assert.equal(w.opened[0],`https://minglos.in${base}/event/?id=2`)}console.log('PASS old links and subdirectory deployments use one base path');
 w=worker();w.clients.matchAll=async()=>[{url:'https://other.example/',navigate:async()=>{throw Error('Wrong tab')}}];await w.click('/saved/');assert.equal(w.opened.length,1);
 w=worker();w.clients.matchAll=async()=>[{url:'https://minglos.in/events/',navigate:async()=>null}];await w.click('/event/?id=3');assert.equal(w.opened[0],'https://minglos.in/event/?id=3');console.log('PASS unusable existing tabs fall back to opening the correct page');
 w=worker();await w.push(null);assert.equal(w.shown.length,1);for(let i=0;i<205;i++)await w.push({tag:`note-${i}`});assert.equal(w.shared.get('minglos-notification-receipts').size,200);console.log('PASS malformed payload is safe and duplicate receipt storage is bounded');
})().catch(e=>{console.error(e);process.exit(1)});
