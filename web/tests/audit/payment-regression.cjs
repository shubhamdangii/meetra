// Mock provider and server: no real payments or production traffic.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('typescript'),crypto=require('node:crypto').webcrypto;
const root=path.resolve(__dirname,'../../..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const compile=s=>ts.transpile(s.replace(/^import .*;\r?\n/gm,''),{target:ts.ScriptTarget.ES2022});
const json=(req,data,status=200)=>new Response(JSON.stringify(data),{status});
async function edge(){
 let handler,creates=0,settles=0,eligible=false,loggedIn=true,phase='created',badAmount=false,refund=false,dispatches=0;
 let pay={id:1,amount:99800,party_size:2,plan_ref:'x-paid',rzp_link_id:null,expire_by:2000000000};
 const link=()=>({id:'plink_Test',reference_id:'mtl_1',amount:badAmount?1:99800,currency:'INR',accept_partial:false,status:phase,amount_paid:phase==='paid'?99800:0,short_url:'https://rzp.io/i/test',payments:phase==='paid'?[{payment_id:'pay_Test'}]:null,order_id:'order_Test'});
 const db={functions:{invoke:async()=>{dispatches++;return {data:{ok:1}}}},from:()=>{let filters={};let q={select:()=>q,eq:(k,v)=>(filters[k]=v,q),single:async()=>({data:{id:'internal-user'}}),maybeSingle:async()=>({data:filters.rzp_link_id===pay.rzp_link_id&&filters.user_id==='internal-user'?pay:null})};return q},rpc:async(name,args)=>{
  if(name==='payment_reserve_link'){assert.equal(args.p_user,'internal-user');assert.equal(args.p_request,7);return eligible?{data:{...pay}}:{error:{message:'Seat is not eligible'}};}
  if(name==='payment_attach_link'){pay.rzp_link_id=args.p_link;return {data:pay};}
  if(name==='payment_finalize_link'){settles++;assert.equal(args.p_amount,99800);assert.equal(args.p_order,'order_Test');return refund?{data:{payment_status:'refund_pending',refund_id:9}}:{data:{payment_status:'paid',request:{id:7,status:'approved',paid_at:'2026-12-08'}}};}
  throw Error(name);
 }};
 const fetchMock=async(url,opts={})=>{
  if(url.endsWith('/payment_links')&&opts.method==='POST'){const b=JSON.parse(opts.body);assert.equal(b.amount,99800);assert.equal(b.reference_id,'mtl_1');assert.equal(b.accept_partial,false);assert.equal(b.expire_by,2000000000);assert.equal(b.callback_url,'https://minglos.in/saved/');if(creates++)return json(null,{error:'duplicate'},400);return json(null,link());}
  if(url.includes('/payment_links?reference_id='))return json(null,{payment_links:[link()]});
  if(url.endsWith('/payment_links/plink_Test'))return json(null,link());
  if(url.endsWith('/payments/pay_Test'))return json(null,{id:'pay_Test',order_id:'order_Test',amount:99800,currency:'INR',status:'captured'});
  throw Error(url);
 };
 new Function('admin','anonClient','cors','json','Deno','fetch','crypto',compile(read('supabase/functions/payments/index.ts')))(db,()=>({auth:{getUser:async()=>({data:{user:loggedIn?{id:'auth-user'}:null}})}}),()=>({}),json,{env:{get:()=> 'synthetic'},serve:h=>handler=h},fetchMock,crypto);
 const call=async body=>{const r=await handler(new Request('https://local.invalid',{method:'POST',body:JSON.stringify(body)}));return {status:r.status,data:await r.json()}};
 const arg={action:'link',plan_ref:'x-paid',request_id:7,amount:1,party_size:1};
 loggedIn=false;assert.equal((await call(arg)).status,401);loggedIn=true;
 assert.equal((await call({...arg,action:'order'})).status,409);
 assert.equal((await call({...arg,request_id:null})).status,400);
 assert.equal((await call(arg)).status,409);assert.equal(creates,0);
 eligible=true;const pair=await Promise.all([call(arg),call(arg)]);assert(pair.every(r=>r.status===200&&r.data.amount===99800&&r.data.payment_url==='https://rzp.io/i/test'));
 assert.equal((await call(arg)).status,200);assert.equal(creates,2);
 badAmount=true;assert.equal((await call(arg)).status,409);assert.equal(settles,0);badAmount=false;
 phase='paid';assert.equal((await call(arg)).data.request.id,7);assert.equal(settles,1);
 assert.equal((await call({action:'link_status',link_id:'plink_Other'})).status,404);
 assert.equal((await call({action:'link_status',link_id:'plink_Test'})).data.request.id,7);
 refund=true;assert.equal((await call(arg)).data.payment_status,'refund_pending');assert.equal(dispatches,1);
 console.log('PASS edge: authentication, pending refusal, fixed server amount, duplicate link recovery, verified capture and refund');
}
async function client(){
 const source=compile(read('web/src/lib/razorpay.ts').replace(/export /g,''));
 for(const mode of ['redirect','paid','unsafe','refund']){
  let redirected=null;const client={auth:{getUser:async()=>({data:{user:{id:'auth'}}})},functions:{invoke:async(_,args)=>{assert.deepEqual(args.body,{action:'link',plan_ref:'x-paid',request_id:7});return {data:mode==='paid'?{payment_status:'paid',request:{id:7,status:'approved',paid_at:'now'}}:mode==='refund'?{payment_status:'refund_pending'}:{payment_url:mode==='unsafe'?'https://rzp.io.evil.invalid/':'https://rzp.io/i/test'}}}}};
  const pay=new Function('window',source+';return payForSeat')({location:{assign:url=>redirected=url}});
  const args={plan_ref:'x-paid',request_id:7,price_hint:1};
  if(mode==='unsafe'||mode==='refund')await assert.rejects(pay(client,args),/unavailable|refund/);
  else {const seat=await pay(client,args);assert.equal(seat?.id??null,mode==='paid'?7:null);}
  assert.equal(redirected,mode==='redirect'?'https://rzp.io/i/test':null);
 }
 console.log('PASS browser helper: redirect, verified status, unsafe URL rejection, refund state');
}
(async()=>{await edge();await client()})().catch(e=>{console.error(e);process.exitCode=1});
