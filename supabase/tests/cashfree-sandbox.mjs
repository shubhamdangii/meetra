import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const source=readFileSync('supabase/functions/cashfree-sandbox/index.ts','utf8').replace(/^import .*;/,'');
let handler, final, order, attempt, row, stage;
const me={id:'abc'};
const admin={
 from(table){return {select(){return this},eq(){return this},single(){return {data:table==='users'?me:row}}}},
 rpc(name,p){
  if(name==='payment_reserve_checkout')return {data:row};
  if(name==='payment_attach_order'){row.rzp_order_id=p.p_order;return {data:row}}
  assert.equal(name,'payment_finalize_capture');final=p;
  return {data:{payment_status:'paid',request:{id:3,paid_at:'now',status:'approved'}}}
 }
};
const id='order_CFSTG7';
const mock=async(url,opts)=>{
 assert.ok(url.startsWith('https://sandbox.cashfree.com/pg/orders'));
 if(opts.body)assert.equal(JSON.parse(opts.body).order_amount,50);
 return Response.json(url.endsWith('/payments')?[attempt]:order);
};
const init=url=>Function('admin','anonClient','Deno','fetch','SUPABASE_URL',stripTypeScriptTypes(source))(admin,()=>({auth:{getUser:()=>({data:{user:me}})}}),{env:{get:()=> 'test'},serve:f=>handler=f},mock,url);
const call=(action='status',auth=true)=>handler(new Request('https://example.test',{method:'POST',headers:{origin:'https://shubhamdangii.github.io',authorization:auth?'Bearer test':''},body:JSON.stringify({action,request_id:3,plan_ref:'evt',order_id:id,amount:1})}));
init('https://other.supabase.co');
assert.equal((await call()).status,403);
init('https://xzpujadspyhrtassekkd.supabase.co');
assert.equal((await call('order',false)).status,401);
row={user_id:'abc',plan_ref:'evt',request_id:3,id:7,amount:5000,rzp_order_id:'pending_1'};
order={order_id:id,order_status:'ACTIVE',customer_details:{customer_id:'abc'},order_amount:50,order_currency:'INR',payment_session_id:'sandbox'};
assert.equal((await (await call('order')).json()).session,'sandbox');
assert.equal(row.rzp_order_id,id);
assert.equal((await (await call()).json()).request,undefined);
order.order_status='PAID';
attempt={order_id:id,payment_status:'SUCCESS',payment_amount:50,payment_currency:'INR',cf_payment_id:'42'};
for(const [target,key,bad] of [[row,'user_id','other'],[row,'request_id',9],[order,'order_amount',5],[order,'order_currency','USD'],[order,'order_id','other'],[attempt,'order_id','other'],[attempt,'payment_status','FAILED'],[attempt,'payment_amount',1],[attempt,'payment_currency','USD']]){
 const saved=target[key];target[key]=bad;assert.equal((await call()).status,409);assert.equal(final,undefined);target[key]=saved;
}
assert.equal((await (await call()).json()).request.id,3);
assert.equal(final.p_amount,5000);
assert.equal(final.p_payment,'pay_CFSTG42');
console.log('Sandbox isolation, auth, order creation, active order, 9 invalid payments and verified capture passed');
const clientCode=readFileSync('web/src/lib/cashfreeTest.ts','utf8').replace(/^import .*;/gm,'').replace('export async','async');
let calls=0;
const run=Function('IS_STAGING','CONFIG','window',stripTypeScriptTypes(clientCode)+';return cashfreeTest')(true,{supabaseUrl:'https://xzpujadspyhrtassekkd.supabase.co'},{Cashfree:({mode})=>({checkout:async options=>{
 assert.equal(mode,'sandbox');assert.equal(options.paymentSessionId,'sid');return {paymentDetails:{}};}})});
const seat=await run({functions:{invoke:async(name,{body})=>{
 assert.equal(name,'cashfree-sandbox');assert.equal(body.price_hint,undefined);calls++;
 return {data:body.action==='order'?{order_id:id,session:'sid'}:{request:{paid_at:'now',id:3}}};
}}},{plan_ref:'evt',request_id:3,price_hint:1});
assert.equal(calls,2);assert.equal(seat.seat.id,3);
console.log('Sandbox client checkout and server status check passed');
