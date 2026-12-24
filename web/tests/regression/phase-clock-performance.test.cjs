const fs=require('node:fs'),ts=require('typescript'),assert=require('node:assert/strict');
const source=fs.readFileSync('src/components/Home.tsx','utf8');
const code=ts.transpileModule(source.slice(source.indexOf('function useEventPhaseClock'),source.indexOf('const WHENS:')),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
let current=1000,value=current,scheduled,updates=0,visibility,cleanup;
const clock=new Function('useState','useEffect','Date','window','document','startsAt','endsAt','bookingClosesAt',code+'\nreturn useEventPhaseClock')(
 initial=>[value,fn=>{const next=typeof fn==='function'?fn(value):fn;if(next!==value){updates++;value=next}}],
 fn=>{cleanup=fn()}, {now:()=>current}, {setTimeout:(fn,delay)=>{scheduled={fn,delay};return 1},clearTimeout:()=>{}},
 {hidden:false,addEventListener:(n,f)=>{visibility=f},removeEventListener:()=>{}},
 e=>new Date(e.start),e=>new Date(e.end),e=>new Date(e.close));
clock([{start:1500,end:2000,close:1400},{start:1e10,end:1e10+1000,close:1e10-1000}]);
assert.equal(scheduled.delay,480);
current=1300;visibility();assert.equal(updates,0,'same phase does not trigger render');
current=1480;scheduled.fn();assert.equal(value,current);assert.equal(updates,1,'booking phase boundary updates');
current=1580;scheduled.fn();assert.equal(updates,2,'start boundary updates');
current=2080;scheduled.fn();assert.equal(updates,3,'end boundary updates');
assert.equal(scheduled.delay,2147483647,'long timer bounded');
cleanup();
console.log('PASS event phase boundary, unchanged phases, long timers');
