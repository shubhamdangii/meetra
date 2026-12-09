// Provider events and refunds use local mocks only. No network or credentials.
const fs=require('fs'),ts=require('typescript'),assert=require('assert/strict'),crypto=require('crypto').webcrypto;
const source=p=>ts.transpile(fs.readFileSync(p,'utf8').replace(/^import .*;\r?\n/gm,''),{target:ts.ScriptTarget.ES2022});
const sig=async text=>{let k=await crypto.subtle.importKey('raw',new TextEncoder().encode('synthetic'),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Buffer.from(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(text))).toString('hex')};
(async()=>{
 let handler,settles=0,events=new Set(),lookupFails=false;
 let admin={functions:{invoke:async()=>({error:null})},rpc:async(name,args)=>{assert.equal(name,'payment_finalize_capture');assert.equal(args.p_amount,9900);assert.equal(args.p_currency,'INR');settles++;return {data:{payment_status:'paid'},error:null}},from(table){let op,value,filter;let q={select:()=>q,eq:(k,v)=>(filter=v,q),insert:v=>(op='insert',value=v,q),delete:()=>(op='delete',q),maybeSingle:async()=>lookupFails?({data:null,error:{message:'temporary database outage'}}):({data:{id:1,status:'created'},error:null}),then(resolve,reject){let r={error:null};if(table==='payment_events'&&op==='insert'){if(events.has(value.event_id))r.error={code:'23505'};else events.add(value.event_id)}if(op==='delete')events.delete(filter);return Promise.resolve(r).then(resolve,reject)}};return q}};
 const Deno={env:{get:()=> 'synthetic'},serve:h=>handler=h};new Function('admin','safeEqual','Deno','crypto',source('supabase/functions/razorpay-webhook/index.ts'))(admin,(a,b)=>a===b,Deno,crypto);
 let raw=JSON.stringify({event:'payment.captured',payload:{payment:{entity:{id:'pay_Test',order_id:'order_Test',amount:9900,currency:'INR'}}}});
 let request=async signature=>handler(new Request('https://local.invalid',{method:'POST',headers:{'x-razorpay-signature':signature,'x-razorpay-event-id':'test-event'},body:raw}));
 assert.equal((await request('bad')).status,401);assert.equal(settles,0);assert.equal((await request(await sig(raw))).status,200);assert.equal((await request(await sig(raw))).status,200);assert.equal(settles,1);
 events.clear();lookupFails=true;
 assert.equal((await request(await sig(raw))).status,500,'temporary database outage must ask provider to retry');
 assert.equal(events.size,0);assert.equal(settles,1);
 lookupFails=false;assert.equal((await request(await sig(raw))).status,200);assert.equal(settles,2);
 assert.equal((await request(await sig(raw))).status,200);assert.equal(settles,2);
 console.log('PASS temporary lookup error is retried and captured only once');
 console.log('PASS signed capture finalizes once; forged and replayed webhooks do not duplicate settlement');
 let memberUpdates=0;
 admin={from(table){let op;let q={select:()=>q,eq:()=>q,in:()=>q,is:()=>q,not:()=>q,insert:()=>(op='insert',q),update:()=>(op='update',table==='plan_requests'&&memberUpdates++,q),single:async()=>({data:{id:1,amount:9900,rzp_payment_id:'pay_Test',request_id:7},error:null}),then(resolve,reject){const data=table==='payments'?[{id:1}]:table==='refunds'?[{id:2,payment_id:1,amount:9900,reason:'Test',source:'auto'}]:[];return Promise.resolve({data,error:null}).then(resolve,reject)}};return q}};
 new Function('admin','safeEqual','Deno','fetch',source('supabase/functions/pay-refund/index.ts'))(admin,(a,b)=>a===b,Deno,async()=>new Response(JSON.stringify({id:'rfnd_Test',status:'pending'})));
 const refunded=await handler(new Request('https://local.invalid',{method:'POST',headers:{'x-push-secret':'synthetic'},body:JSON.stringify({request_id:7})}));assert.equal(refunded.status,200);assert.equal((await refunded.json()).ok,1);assert.equal(memberUpdates,0);
 console.log('PASS accepted-but-pending refund is not marked refunded on the member booking');
})().catch(e=>{console.error(e);process.exitCode=1});
