// Run with node tests/audit/admin-state-regression.cjs from web/.
// Deferred RPC mocks exercise production hooks and handlers without real admin writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const read = p => fs.readFileSync(path.join(root, 'src/components/admin', p), 'utf8');
const compile = s => ts.transpile(s, {target:ts.ScriptTarget.ES2020});
const deferred = () => { let resolve, reject; const promise = new Promise((a,b)=>{resolve=a;reject=b;}); return {promise,resolve,reject}; };
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
function harness(auth) {
  let index=0, slots=[], effects=[], pending=[];
  const changed=(a,b)=>!a||a.length!==b.length||a.some((v,i)=>!Object.is(v,b[i]));
  const hooks={
    useAuth:()=>auth,
    useState:initial=>{const i=index++;if(!slots[i])slots[i]={value:typeof initial==='function'?initial():initial};return [slots[i].value,v=>{slots[i].value=typeof v==='function'?v(slots[i].value):v;}];},
    useRef:initial=>{const i=index++;return slots[i]??(slots[i]={current:initial});},
    useCallback:(fn,deps)=>{const i=index++;if(!slots[i]||changed(slots[i].deps,deps))slots[i]={fn,deps};return slots[i].fn;},
    useEffect:(fn,deps)=>{const i=index++;if(!effects[i]||changed(effects[i].deps,deps)){const old=effects[i];pending.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:fn()};});}}
  };
  const source=read('shared.tsx');
  const body=compile(source.slice(source.indexOf('export function useRpc'),source.indexOf('/** Run an RPC')).replace('export function','function'));
  const hook=new Function(...Object.keys(hooks),body+';return useRpc')(...Object.values(hooks));
  return {render:(enabled=true,commit=true)=>{index=0;const out=hook('list',{},enabled);if(commit){const todo=pending;pending=[];todo.forEach(f=>f());}return out;},unmount:()=>effects.forEach(e=>e?.cleanup?.())};
}
async function main(){
  const requests=[];const auth={me:{id:'A'},team:{is_super:true},client:{rpc:()=>{const d=deferred();requests.push(d);return d.promise;}}};
  const h=harness(auth);h.render();requests[0].resolve({data:['A private'],error:null});await flush();assert.deepEqual(h.render().data,['A private']);
  auth.me={id:'B'};assert.equal(h.render(true,false).data,null,'old account must be hidden before effects');h.render();
  requests.at(-1).reject(Error('offline'));await flush();let out=h.render();assert.equal(out.loading,false);assert.match(out.error,/retry/);
  const retry=out.reload();const stale=requests.at(-1);auth.team={is_super:false};assert.equal(h.render(true,false).data,null);h.render();
  stale.resolve({data:['old permissions'],error:null});await retry;assert.equal(h.render().data,null);
  requests.at(-1).resolve({data:['B allowed'],error:null});await flush();assert.deepEqual(h.render().data,['B allowed']);
  const old=h.render().reload();const late=requests.at(-1);assert.equal(h.render(false).data,null);late.resolve({data:['late'],error:null});await old;assert.equal(h.render(false).data,null);h.unmount();
  console.log('PASS admin account/permission isolation, disabled reads, stale response rejection and retry');
  const src=read('Approvals.tsx');let start=src.indexOf('  async function runAction(');let body=compile(src.slice(start,src.indexOf('  const decide',start)));
  let locked={current:false},pending=false,errors=[];const run=new Function('actionLock','setPending','setErr',body+';return runAction')(locked,v=>pending=v,v=>errors.push(v));
  let d=deferred(),n=0;const first=run(()=>{n++;return d.promise});await run(()=>{n++;});assert.equal(n,1);assert(pending);d.reject(Error('offline'));await first;assert(!pending&&!locked.current);assert.equal(errors.filter(Boolean).length,1);
  console.log('PASS approval double-click guard and rejection recovery');
  const pay=read('Payments.tsx');start=pay.indexOf('  async function send()');body=compile(pay.slice(start,pay.indexOf('\n  return (',start)));
  for(const result of ['throw','unknown','success']){
    const sending={current:false};let busy=false,err=null,done=0;
    const send=new Function('client','sending','problem','setErr','setBusy','call','pay','paise','reason','rs','onDone',body+';return send')({rpc:async()=>({data:{unlocked:true,recent:true},error:null})},sending,null,v=>err=v,v=>busy=v,async()=>{if(result==='throw')throw Error('offline');return result==='success'?'req-id':undefined;},{id:1},100,'test',v=>v,()=>done++);
    await send();assert(!busy&&!sending.current);assert.equal(done,result==='success'?1:0);if(result!=='success')assert.match(err,/unconfirmed/);
  }
  console.log('PASS refund throw, unconfirmed response and success cleanup');
}
main().catch(e=>{console.error(e);process.exitCode=1;});