// Exercise the real shared subscription implementation without live credentials or timers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const path = require('node:path');
const file = path.resolve(__dirname, '../../src/components/chat/CommunityChatLink.tsx');
const source = fs.readFileSync(file, 'utf8') + '\nexport { subscribeRooms };';
const {outputText} = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS, jsx:ts.JsxEmit.ReactJSX, target:ts.ScriptTarget.ES2022}});
const callbacks = new Map(), timers = new Map();
let timerId = 0;
const doc = {hidden:false, addEventListener:(_,fn)=>callbacks.set(fn,fn), removeEventListener:(_,fn)=>callbacks.delete(fn)};
const sandbox = {exports:{}, require:()=>({}), document:doc, setInterval:fn=>{timers.set(++timerId,fn);return timerId;},clearInterval:id=>timers.delete(id)};
vm.runInNewContext(outputText,sandbox);
const subscribe = sandbox.exports.subscribeRooms;
const tick = ()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  let calls=0, next = [{plan_ref:'a',unread:4},{plan_ref:'b',unread:0}];
  const client={rpc:async(name)=>{assert.equal(name,'community_rooms');calls++;return {data:next,error:null};}};
  const seen=[];const releases=Array.from({length:20},(_,i)=>subscribe(client,'member-a',rooms=>seen[i]=rooms));
  await tick();assert.equal(calls,1);assert.equal(timers.size,1);assert.equal(seen[19][0].unread,4);
  next=[];for(const poll of timers.values())await poll();assert.equal(calls,2);assert.equal(seen[0].length,0);
  doc.hidden=true;for(const poll of timers.values())await poll();assert.equal(calls,2);
  releases.forEach(fn=>fn());assert.equal(timers.size,0);assert.equal(callbacks.size,0);
  doc.hidden=false;let other;const release=subscribe(client,'member-b',rooms=>other=rooms);await tick();assert.equal(calls,3);assert.equal(other.length,0);release();
  let finish;const stale={rpc:()=>new Promise(resolve=>finish=resolve)};
  let count=0;const remove=subscribe(stale,'member-a',()=>count++);remove();finish({data:[{plan_ref:'private'}],error:null});await tick();assert.equal(count,1);
  console.log('PASS shared chat room request, polling, permission revocation, background pause, session cleanup and stale response suppression');
})().catch(e=>{console.error(e);process.exitCode=1});
