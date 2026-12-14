// Pure payload and network-outcome regression tests. Fetch is mocked: there is
// no call to Meta and no use of real credentials / phone numbers.
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {templateNames,senderMode,templatePayload,sendTemplate,optInCode,isStop,validMetaSignature,providerErrorCode,deliveryDiagnostic}
 from "../../../supabase/functions/_shared/booking-whatsapp.ts";
const phone="919000000001", job={id:"1",token:"synthetic",kind:"payment_confirmed",phone,title:"Board Games\n & Chai",event_date:"12 Dec 2026, 07:00 PM IST",reference:"MG-1",amount:9900};
const staging=senderMode("https://xzpujadspyhrtassekkd.supabase.co","staging",phone);
assert.equal(staging.enabled,true);assert.equal(staging.permits(phone),true);assert.equal(staging.permits("919000000002"),false);
assert.equal(senderMode("https://xzpujadspyhrtassekkd.supabase.co","production",phone).enabled,false);
assert.equal(senderMode("https://eqzwolwhecotwiphmjrd.supabase.co","staging",phone).enabled,false);
assert.equal(senderMode("https://xzpujadspyhrtassekkd.supabase.co","staging","").enabled,false);
assert.equal(senderMode("https://eqzwolwhecotwiphmjrd.supabase.co","","").enabled,false);
assert.equal(senderMode("https://eqzwolwhecotwiphmjrd.supabase.co","production","").permits(phone),true);
assert.equal(senderMode("https://unrelated.supabase.co","staging",phone).enabled,false);
assert.equal(senderMode("https://xzpujadspyhrtassekkd.evil.example","staging",phone).enabled,false);
assert.equal(senderMode("http://xzpujadspyhrtassekkd.supabase.co","staging",phone).enabled,false);
assert.equal(senderMode("not-a-url","staging",phone).enabled,false);
assert.deepEqual(deliveryDiagnostic("sent",[]),{status:"sent"});
assert.deepEqual(deliveryDiagnostic("delivered",[]),{status:"delivered"});
assert.deepEqual(deliveryDiagnostic("read",[]),{status:"read"});
assert.deepEqual(deliveryDiagnostic("failed",[{code:131026,title:"private text",details:phone}]),{status:"failed",providerErrorCode:131026});
assert.deepEqual(deliveryDiagnostic("failed",[{code:"1234",message:phone}]),{status:"failed"});
assert.deepEqual(deliveryDiagnostic("failed",[{code:919000000001}]),{status:"failed"});
assert.equal(deliveryDiagnostic("unknown",[]),null);
assert.equal(providerErrorCode(null),undefined);
assert.equal(providerErrorCode(1.5),undefined);
for(const kind of Object.keys(templateNames).filter(k=>k!=="event_photos_ready"&&k!=="host_promoted")){
 const p=templatePayload({...job,kind},"staging");
 assert.equal(p.template.name,templateNames[kind]);assert.equal(p.template.language.code,"en");
 const fields=p.template.components[0].parameters.map(p=>p.text);
 assert.equal(fields[0],"Board Games & Chai");assert.equal(fields[2],"MG-1");
 assert.equal(fields.at(-1),"https://shubhamdangii.github.io/meetra-staging/saved/");
 assert.equal(fields.length,["payment_confirmed","refund_processed"].includes(kind)?5:4);
}
for (const mode of ["staging","production"]) {
 const payload=templatePayload({...job,kind:"event_photos_ready",reference:"c123"},mode);
 const params=payload.template.components[0].parameters.map(p=>p.text);
 assert.equal(payload.template.name,"minglos_event_photos_ready");
 assert.equal(params.length,3);
 assert.equal(params[2],(mode==="production"?"https://minglos.in":"https://shubhamdangii.github.io/meetra-staging")+"/event-photos/?id=c123");
 assert.ok(!JSON.stringify(payload).includes("drive.google.com"));
}
assert.throws(()=>templatePayload({...job,kind:"event_photos_ready",reference:"https://evil.invalid/"},"staging"));
for (const mode of ["staging","production"]) {
 const payload=templatePayload({...job,kind:"host_promoted",title:"New Host"},mode);
 assert.equal(payload.template.name,"minglos_host_promoted");
 assert.deepEqual(payload.template.components[0].parameters.map(p=>p.text),["New Host",(mode==="production"?"https://minglos.in":"https://shubhamdangii.github.io/meetra-staging")+"/host/"]);
}
const p=templatePayload(job,"production");assert.equal(p.template.components[0].parameters[3].text,"INR 99.00");
assert.throws(()=>templatePayload({...job,amount:0},"staging"));
assert.throws(()=>templatePayload({...job,phone:"bad"},"staging"));
const code="c5d4f81d-6e8e-4b15-90fe-53ecc9139640";
assert.equal(optInCode("MINGLOS UPDATES "+code),code);
assert.equal(optInCode("please forward "+code),null);assert.equal(isStop(" STOP "),true);assert.equal(isStop("stop it"),false);
const raw=JSON.stringify({object:"whatsapp_business_account",entry:[]});
const sig="sha256="+createHmac("sha256","mock-secret").update(raw).digest("hex");
assert.equal(await validMetaSignature("mock-secret",raw,sig),true);
assert.equal(await validMetaSignature("mock-secret",raw+" ",sig),false);
assert.equal(await validMetaSignature("wrong",raw,sig),false);
assert.equal(await validMetaSignature("mock-secret",raw,""),false);
const send=(mock)=>sendTemplate(job,"staging","v27.0","12345","fake-token",mock);
assert.deepEqual(await send(async(url,req)=>{
 assert.equal(url,"https://graph.facebook.com/v27.0/12345/messages");
 assert.equal(req.headers.Authorization,"Bearer fake-token");
 assert.equal(JSON.parse(req.body).to,phone);
 return Response.json({messages:[{id:"wamid.synthetic"}]});
}),{outcome:"accepted",messageId:"wamid.synthetic"});
assert.deepEqual(await send(async()=>Response.json({}, {status:429})),{outcome:"rate_limited",providerStatus:429});
assert.deepEqual(await send(async()=>Response.json({error:{code:130429}},{status:400})),{outcome:"rate_limited",providerStatus:400,providerErrorCode:130429});
assert.deepEqual(await send(async()=>Response.json({error:{code:132001}},{status:400})),{outcome:"rejected",providerStatus:400,providerErrorCode:132001});
assert.deepEqual(await send(async()=>Response.json({error:{code:"not numeric",message:phone}}, {status:400})),{outcome:"rejected",providerStatus:400});
assert.deepEqual(await send(async()=>Response.json({}, {status:500})),{outcome:"ambiguous",providerStatus:500});
assert.deepEqual(await send(async()=>{throw Error("timeout")}),{outcome:"ambiguous"});
assert.deepEqual(await send(async()=>Response.json({messages:[]})),{outcome:"ambiguous"});
console.log("PASS: ten template payloads, verified amounts, opt-in parser, staging isolation, provider acceptance, safe delivery diagnostics, rate limit, rejection, ambiguity");

// Run the synthetic SQL regression in the existing staging CI workflow, with a pinned
// disposable test dependency rather than using a real Supabase database.
if(process.env.CI==="true" || process.env.PGLITE_MODULE){
 const {execFileSync}=await import("node:child_process");
 const {mkdtempSync,rmSync}=await import("node:fs");
 const {tmpdir}=await import("node:os");
 const {join}=await import("node:path");
 const {fileURLToPath,pathToFileURL}=await import("node:url");
 const dir=mkdtempSync(join(tmpdir(),"minglos-photo-db-"));
 try {
   if(!process.env.PGLITE_MODULE) execFileSync("npm",["install","--prefix",dir,"--no-fund","--no-audit","--ignore-scripts","@electric-sql/pglite@0.3.14"],{stdio:"inherit"});
   execFileSync(process.execPath,[fileURLToPath(new URL("./booking-whatsapp-db.mjs",import.meta.url))],{stdio:"inherit",env:{...process.env,PGLITE_MODULE:process.env.PGLITE_MODULE||pathToFileURL(join(dir,"node_modules/@electric-sql/pglite/dist/index.js")).href}});
   execFileSync(process.execPath,[fileURLToPath(new URL("./host-promotion-db.mjs",import.meta.url))],{stdio:"inherit",env:{...process.env,PGLITE_MODULE:process.env.PGLITE_MODULE||pathToFileURL(join(dir,"node_modules/@electric-sql/pglite/dist/index.js")).href}});
 } finally {rmSync(dir,{recursive:true,force:true});}
}
