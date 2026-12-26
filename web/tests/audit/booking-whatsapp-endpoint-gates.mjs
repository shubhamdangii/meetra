import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
// Synthetic endpoint-gate test: no network or real database credentials.
import { createHmac } from 'node:crypto';
const helper=new URL('../../../supabase/functions/_shared/booking-whatsapp.ts',import.meta.url).href;
let seq=0;
async function load(name, mode, url, cfg={}) {
 let handler;
 let env={WA_BOOKING_MODE:mode,WA_BOOKING_ALLOWED_RECIPIENTS:'919000000001',...cfg};
 globalThis.Deno={env:{get:k=>env[k]},serve:fn=>{handler=fn}};
 const common='data:text/javascript,'+encodeURIComponent(`export const SUPABASE_URL=${JSON.stringify(url)};export const safeEqual=(a,b)=>a===b;export const admin={rpc(){throw Error('Unexpected database mutation')}};`);
 const code=await readFile(new URL(`../../../supabase/functions/booking-whatsapp-${name}/index.ts`,import.meta.url),'utf8');
 const compiled=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 assert.equal(compiled.diagnostics?.length,0);
 const src=compiled.outputText.replace('../_shared/common.ts',common).replace('../_shared/booking-whatsapp.ts',helper);
 await import('data:text/javascript,'+encodeURIComponent(src+'\n// case '+(++seq)));assert.equal(typeof handler,'function');return handler;
}
const prod='https://eqzwolwhecotwiphmjrd.supabase.co', stage='https://xzpujadspyhrtassekkd.supabase.co';
for(const name of ['worker','webhook']) {
 for(const [m,u] of [['production',prod],['staging',prod],['production',stage],['','https://incorrect.example']]) {
  const f=await load(name,m,u);assert.equal((await f(new Request('https://mock.example'))).status,503);
 }
}
const secret='a'.repeat(32);let f=await load('worker','staging',stage,{WA_BOOKING_HOOK_SECRET:secret});
assert.equal((await f(new Request('https://mock.example',{method:'POST'}))).status,403);
assert.equal((await f(new Request('https://mock.example',{method:'POST',headers:{'X-Booking-WhatsApp-Secret':secret}}))).status,503);
f=await load('webhook','staging',stage,{WA_BOOKING_VERIFY_TOKEN:secret,WA_BOOKING_APP_SECRET:secret,WA_BOOKING_PHONE_NUMBER_ID:'12345'});
assert.equal((await f(new Request('https://mock.example/?hub.mode=subscribe&hub.verify_token=no&hub.challenge=x'))).status,403);
let v=await f(new Request(`https://mock.example/?hub.mode=subscribe&hub.verify_token=${secret}&hub.challenge=abc`));assert.equal(v.status,200);assert.equal(await v.text(),'abc');
assert.equal((await f(new Request('https://mock.example',{method:'POST',body:'{}'}))).status,403);
const raw=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'12345'},statuses:[{id:'fake',recipient_id:'919000000002',status:'delivered'}]}}]}]});
const sig='sha256='+createHmac('sha256',secret).update(raw).digest('hex');
assert.equal((await f(new Request('https://mock.example',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':sig}}))).status,200);
console.log('PASS: production/unknown project denied, missing sender config denied, hook auth, webhook challenge, invalid signature, non-allowlisted status ignored; zero external calls or DB mutations');
