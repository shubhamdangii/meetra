// No real provider calls. Run from repository root: node web/tests/audit/payment-regression.cjs
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),crypto=require('node:crypto').webcrypto;
const root=path.resolve(__dirname,'../../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const compile=s=>ts.transpile(s.replace(/^import .*;\r?\n/gm,''),{target:ts.ScriptTarget.ES2022});
const json=(req,data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
const signature=async msg=>{const k=await crypto.subtle.importKey('raw',new TextEncoder().encode('test-secret'),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Buffer.from(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(msg))).toString('hex')};
async function edgeTests(){
 let handler,orders=0,settles=0,validUser=true,phase='captured',priceMissing=false,providerFailure=false,refundMode=false,refundDispatches=0;
 let pay={id:1,user_id:'internal-user',plan_ref:'x123-test',amount:19900,party_size:1,status:'created',rzp_order_id:'pending_test'};
 const db={functions:{invoke:async(name,args)=>{assert.equal(name,'pay-refund');assert.equal(args.body.refund_id,999);refundDispatches++;return {data:{ok:1},error:null}}},from(table){let filters={};let q={select:()=>q,eq:(k,v)=>(filters[k]=v,q),single:async()=>({data:table==='users'?{id:'internal-user',display_name:'Test'}:table==='payments'&&filters.user_id==='internal-user'&&filters.rzp_order_id===pay.rzp_order_id?pay:null}),maybeSingle:async()=>({data:null})};return q;},rpc:async(name,args)=>{
  if(name==='payment_reserve_checkout')return priceMissing?{error:{message:'Event not open'}}:{data:{...pay}};
  if(name==='payment_attach_order'){pay.rzp_order_id=args.p_order;return {data:pay};}
  if(name==='payment_finalize_capture'){settles++;if(refundMode)return {data:{payment_status:'refund_pending',request:null,refund_id:999}};return {data:{payment_status:'paid',request:{id:7,status:'approved',party_size:1,paid_at:'2026-12-06'}}};}
  throw Error(name);
 }};
 const fetchMock=async(url,options={})=>{
  if(url.endsWith('/orders')&&options.method==='POST'){
   const b=JSON.parse(options.body);assert.equal(b.amount,19900);assert.equal(b.receipt,'mt_1');
   if(orders++)return new Response(JSON.stringify({error:'duplicate'}),{status:400});
   return new Response(JSON.stringify({id:'order_Test',amount:19900,currency:'INR',receipt:'mt_1'}));
  }
  if(url.includes('/orders?receipt='))return new Response(JSON.stringify({items:[{id:'order_Test',receipt:'mt_1',amount:19900,currency:'INR'}]}));
  const payment={id:'pay_Test',order_id:'order_Test',amount:19900,currency:'INR',status:phase};
  if(url.endsWith('/payments/pay_Test/capture'))return new Response('{}',{status:providerFailure?500:200});
  if(url.endsWith('/payments/pay_Test'))return new Response(JSON.stringify(payment));
  if(url.endsWith('/orders/order_Test/payments'))return new Response(JSON.stringify({items:phase==='captured'?[payment]:[]}));
  throw Error('Unexpected provider URL '+url);
 };
 const deno={env:{get:k=>k==='RAZORPAY_KEY_ID'?'test-key':'test-secret'},serve:h=>handler=h};
 new Function('admin','anonClient','cors','json','Deno','fetch','crypto',compile(read('supabase/functions/payments/index.ts')))(db,()=>({auth:{getUser:async()=>({data:{user:validUser?{id:'auth-user'}:null}})}}),()=>({}),json,deno,fetchMock,crypto);
 const call=async b=>{let r=await handler(new Request('https://local.invalid',{method:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify(b)}));return {status:r.status,data:await r.json()}};
 validUser=false;assert.equal((await call({action:'order',plan_ref:'x123-test'})).status,401);validUser=true;
 assert.equal((await call({action:'order',plan_ref:'x123-test',party_size:1.5})).status,400);
 assert.equal((await call({action:'order',plan_ref:'x123-test'})).status,409);assert.equal(orders,0);
 priceMissing=true;assert.equal((await call({action:'order',plan_ref:'x123-test',request_id:7,price_hint:1})).status,409);assert.equal(orders,0);priceMissing=false;
 const pair=await Promise.all([call({action:'order',plan_ref:'x123-test',request_id:7,price_hint:1}),call({action:'order',plan_ref:'x123-test',request_id:7,price_hint:1})]);assert(pair.every(r=>r.status===200&&r.data.order_id==='order_Test'&&r.data.amount===19900));
 assert.equal((await call({action:'verify',order_id:'order_Test',payment_id:'pay_Test',signature:'bad'})).status,400);assert.equal(settles,0);
 phase='authorized';providerFailure=true;assert.equal((await call({action:'verify',order_id:'order_Test',payment_id:'pay_Test',signature:await signature('order_Test|pay_Test')})).status,409);assert.equal(settles,0);
 phase='captured';providerFailure=false;assert.equal((await call({action:'verify',order_id:'order_Test',payment_id:'pay_Test',signature:await signature('order_Test|pay_Test')})).data.request.id,7);
 assert.equal((await call({action:'status',order_id:'order_Test'})).data.request.id,7);
 refundMode=true;assert.equal((await call({action:'verify',order_id:'order_Test',payment_id:'pay_Test',signature:await signature('order_Test|pay_Test')})).data.payment_status,'refund_pending');assert.equal(refundDispatches,1);refundMode=false;pay.status='refund_pending';const n=settles;assert.equal((await call({action:'status',order_id:'order_Test'})).data.payment_status,'refund_pending');assert.equal(settles,n);
 console.log('PASS payment authentication, server amount, concurrent order reuse, signature, capture failure, recovery and refund status');
}
async function clientTests(){
 const source=compile(read('web/src/lib/razorpay.ts').replace(/export /g,''));
 for(const mode of ['retry-success','lost-callback','dismiss','refund']){
  let options,events={},storage=new Map(),verified=0,statuses=0;
  const seat={id:7,status:'approved',party_size:1,paid_at:'2026-12-06'};
  const client={auth:{getUser:async()=>({data:{user:{id:'auth-user'}}})},functions:{invoke:async(_,v)=>{
   if(v.body.action==='order')return {data:{order_id:'order_Test',amount:19900,currency:'INR'}};
   if(v.body.action==='verify'){verified++;return mode==='lost-callback'?{error:Error('lost')}:{data:{request:seat,payment_status:'paid'}};}
   if(v.body.action==='status'){statuses++;return {data:statuses===1?{payment_status:'created'}:mode==='refund'?{payment_status:'refund_pending'}:mode==='dismiss'?{payment_status:'created'}:{payment_status:'paid',request:seat}};}
   throw Error(v.body.action);
  }}};
  class Razorpay{constructor(o){options=o}on(k,f){events[k]=f}open(){queueMicrotask(()=>{if(mode==='dismiss'||mode==='refund')options.modal.ondismiss();else{events['payment.failed']?.({error:{description:'first attempt failed'}});options.handler({razorpay_order_id:'order_Test',razorpay_payment_id:'pay_Test',razorpay_signature:'synthetic'})}})}}
  const storageApi={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  const pay=new Function('window','sessionStorage','document',source+';return payForSeat')({Razorpay},storageApi,{});
  if(mode==='refund')await assert.rejects(pay(client,{plan_ref:'x123-test',request_id:7}),/refund/);
  else {const result=await pay(client,{plan_ref:'x123-test',request_id:7});assert.equal(result?.seat?.id??null,mode==='dismiss'?null:7);}
  if(mode==='retry-success')assert.equal(verified,1);
 }
 console.log('PASS checkout failed-attempt retry, lost callback recovery, dismissal and pending refund UX');
}
(async()=>{await edgeTests();await clientTests()})().catch(e=>{console.error(e);process.exitCode=1});
