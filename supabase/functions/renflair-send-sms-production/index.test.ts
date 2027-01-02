import { test } from "node:test";
import assert from "node:assert/strict";
import { handleSms, accepted, settingsFromEnv } from "./index.ts";
const now = 1800000000000;
const id = "test-only-id";
const secretBytes = new Uint8Array(32).fill(17);
const secret = "v1,whsec_" + btoa(String.fromCharCode(...secretBytes));
const config = { projectUrl: "https://eqzwolwhecotwiphmjrd.supabase.co", secret, apiKey: "fake-key", serviceRoleKey: "synthetic-service-key", allowedPhone: "+919876543210" };
const fixture = { user: { phone: "919876543210" }, sms: { otp: "012345", phone: "919876543210" } };
async function signed(value: unknown, ts = String(now / 1000), corrupt = false, webhookId = id) {
  const body = JSON.stringify(value);
  const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${webhookId}.${ts}.${body}`)));
  if (corrupt) sig[0] ^= 1;
  return new Request("https://example.invalid/hook", { method: "POST", body, headers: { "webhook-id": webhookId, "webhook-timestamp": ts, "webhook-signature": "v1," + btoa(String.fromCharCode(...sig)) } });
}
const noSend: typeof fetch = async () => { throw Error("must not send"); };
type Guard = (body: Record<string,string>) => Response | Promise<Response>;
function guardedProvider(provider: typeof fetch, guard: Guard = () => Response.json(true)): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === "/rest/v1/rpc/renflair_reserve_production_otp_delivery") {
      assert.equal(url.origin,config.projectUrl);
      assert.equal(init?.method,"POST");
      assert.equal(init?.redirect,"error");
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("Authorization"),"Bearer synthetic-service-key");
      assert.equal(headers.get("apikey"),"synthetic-service-key");
      const body=JSON.parse(String(init?.body));
      assert.deepEqual(Object.keys(body).sort(),["p_phone_hash","p_request_hash"]);
      for(const value of Object.values(body))assert.match(String(value),/^[a-f0-9]{64}$/);
      assert.ok(!String(init?.body).includes("9876543210")&&!String(init?.body).includes("012345"));
      return guard(body);
    }
    return provider(input,init);
  };
}
test("signed hook uses exact Renflair V1 endpoint and preserves a leading zero", async () => {
  let called = 0;
  const r = await handleSms(await signed(fixture), config, guardedProvider(async (input, init) => {
    called++; const u = new URL(String(input));
    assert.equal(u.origin + u.pathname, "https://whatsapp.renflair.in/V1.php");
    assert.deepEqual(Object.fromEntries(u.searchParams), { API: "fake-key", PHONE: "9876543210", OTP: "012345", COUNTRY: "91" });
    assert.equal(init?.redirect, "error"); return Response.json({ status: "success" });
  }), now);
  assert.equal(r.status, 200); assert.equal(called, 1);
});
test("phone change uses explicit target, not the previously verified phone", async () => {
  const r = await handleSms(await signed({user:{phone:"919876543211",phone_change:"919876543210"},sms:fixture.sms}),config, guardedProvider(async input => {assert.equal(new URL(String(input)).searchParams.get("PHONE"),"9876543210"); return Response.json({success:true});}),now);
  assert.equal(r.status,200);
});
test("unsigned, corrupted and stale webhooks are rejected", async () => {
  for (const req of [new Request("https://example.invalid/hook", {method:"POST",body:"{}"}), await signed(fixture,String(now/1000),true), await signed(fixture,String(now/1000-301))]) assert.equal((await handleSms(req,config,noSend,now)).status,401);
});
test("staging, missing secrets and non-allowlisted phone fail closed", async () => {
  for(const settings of [{...config,projectUrl:"https://xzpujadspyhrtassekkd.supabase.co"},{...config,apiKey:undefined},{...config,serviceRoleKey:undefined},{...config,allowedPhone:undefined}]) assert.equal((await handleSms(await signed(fixture),settings,noSend,now)).status,503);
  assert.equal((await handleSms(await signed({...fixture,sms:{...fixture.sms,phone:"919876543211"}}),config,noSend,now)).status,403);
});
test("invalid token, foreign number and ambiguous phone change never send", async () => {
  for(const data of [{...fixture,sms:{...fixture.sms,otp:"12345"}},{...fixture,sms:{...fixture.sms,phone:"+12025550100"}},{user:{phone:fixture.user.phone,phone_change:"919876543211"},sms:{otp:"123456"}},{user:{phone:fixture.user.phone},sms:{otp:"123456"}}]) assert.equal((await handleSms(await signed(data),config,noSend,now)).status,400);
});
test("provider error, malformed JSON, timeout and unknown results fail closed",async()=>{
  for(const response of [Response.json({status:"error"}),Response.json({message:"unknown"}),new Response("not json"),new Response("fail",{status:500})]) assert.equal((await handleSms(await signed(fixture),config,guardedProvider(async()=>response),now)).status,502);
  assert.equal((await handleSms(await signed(fixture),config,guardedProvider(noSend),now)).status,502);
  assert.equal(accepted({success:true,error:"failed"}),false);
  assert.equal(accepted({success:true,status:"error"}),false);
});

test("both configured numbers work; any third number and invalid second setting fail closed", async () => {
  const settings = {...config, allowedPhone2: "+919876543211"};
  for (const phone of ["919876543210", "919876543211"]) {
    const response = await handleSms(await signed({...fixture,sms:{...fixture.sms,phone}}),settings,guardedProvider(async input=>{
      assert.equal(new URL(String(input)).searchParams.get("PHONE"),phone.slice(2));
      return Response.json({status:"success"});
    }),now);
    assert.equal(response.status,200);
  }
  assert.equal((await handleSms(await signed({...fixture,sms:{...fixture.sms,phone:"919876543212"}}),settings,noSend,now)).status,403);
  assert.equal((await handleSms(await signed(fixture),{...settings,allowedPhone2:"invalid"},noSend,now)).status,503);
});

test("open production signup accepts a valid third number while preserving signed delivery", async () => {
  const phone = "919876543212";
  const result = await handleSms(await signed({...fixture,sms:{...fixture.sms,phone}}),
    {...config,openSignups:true,allowedPhone:undefined,allowedPhone2:undefined},guardedProvider(async input=>{
      const url=new URL(String(input));
      assert.equal(url.searchParams.get("PHONE"),phone.slice(2));
      return Response.json({success:true});
    }),now);
  assert.equal(result.status,200,"Valid WhatsApp third number must work when open production mode is enabled");
});

test("open mode still rejects staging, unsigned requests and invalid phone numbers before reservation", async () => {
  const settings={...config,openSignups:true,allowedPhone:undefined};
  assert.equal((await handleSms(await signed(fixture),{...settings,projectUrl:"https://xzpujadspyhrtassekkd.supabase.co"},noSend,now)).status,503);
  assert.equal((await handleSms(await signed(fixture),{...settings,serviceRoleKey:undefined},noSend,now)).status,503);
  assert.equal((await handleSms(await signed(fixture,String(now/1000),true),settings,noSend,now)).status,401);
  assert.equal((await handleSms(await signed({...fixture,sms:{...fixture.sms,phone:"+12025550100"}}),settings,noSend,now)).status,400);
  assert.equal(settingsFromEnv(k=>k==="RENFLAIR_PRODUCTION_OPEN_INDIAN_SIGNUPS"?"true":undefined).openSignups,true);
  assert.equal(settingsFromEnv(k=>k==="RENFLAIR_PRODUCTION_OPEN_INDIAN_SIGNUPS"?"TRUE":undefined).openSignups,false);
});
test("guard limits, malformed response, failure and timeout never call provider", async () => {
  let deliveries=0; const provider:typeof fetch=async()=>{deliveries++;return Response.json({success:true})};
  for(const [guard,status] of [[()=>Response.json(false),429],[()=>Response.json({allowed:true}),503],[()=>new Response("error",{status:500}),503],[()=>{throw Error("timeout")},503]] as [Guard,number][]) {
    assert.equal((await handleSms(await signed(fixture),{...config,openSignups:true},guardedProvider(provider,guard),now)).status,status);
  }
  assert.equal(deliveries,0);
});
test("keyed reservation hashes preserve phone identity, reject replay/89s, allow 90s, and cap attempts", async()=>{
  const reservations: {phone:string; request:string; at:number}[]=[];
  let clock=now, deliveries=0;
  const provider:typeof fetch=async()=>{deliveries++; return Response.json({success:true})};
  const guard:Guard=body=>{
    const phone=body.p_phone_hash, request=body.p_request_hash, recent=reservations.filter(r=>clock-r.at<3600000);
    if(recent.some(r=>r.request===request || (phone===r.phone && clock-r.at<90000))||recent.filter(r=>r.phone===phone).length>=5||recent.length>=30)return Response.json(false);
    reservations.push({phone,request,at:clock});return Response.json(true);
  };
  const settings={...config,openSignups:true};
  async function attempt(phone:string,webhookId:string){
    return (await handleSms(await signed({...fixture,sms:{...fixture.sms,phone}},String(clock/1000),false,webhookId),settings,guardedProvider(provider,guard),clock)).status;
  }
  assert.equal(await attempt("919876543210","first"),200);
  assert.equal(await attempt("919876543210","first"),429);
  clock=now+89000;
  assert.equal(await attempt("919876543210","second"),429);
  clock=now+90000;
  assert.equal(await attempt("919876543210","second"),200);
  assert.equal(await attempt("919876543211","third"),200);
  assert.equal(await attempt("919876543212","fourth"),200);
  for(let i=0;i<3;i++){clock+=90000;assert.equal(await attempt("919876543210","phone-"+i),200);}
  clock+=90000;
  assert.equal(await attempt("919876543210","phone-limit"),429);
  for(let i=0;i<23;i++){assert.equal(await attempt("919876543"+String(300+i),"global-"+i),200);}
  assert.equal(deliveries,30);
  assert.equal(await attempt("919876543999","global-limit"),429);
  assert.equal(reservations[0].phone,reservations[1].phone);
  assert.notEqual(reservations[0].request,reservations[1].request);
  assert.notEqual(reservations[0].phone,reservations[2].phone);
});
test("provider failure keeps its reservation; no paid retry before cooldown", async()=>{
  const used=new Set<string>();let deliveries=0;
  const guard:Guard=body=>{if(used.has(body.p_phone_hash))return Response.json(false);used.add(body.p_phone_hash);return Response.json(true)};
  const provider:typeof fetch=async()=>{deliveries++;return Response.json({status:"failed"})};
  const settings={...config,openSignups:true};
  assert.equal((await handleSms(await signed(fixture),settings,guardedProvider(provider,guard),now)).status,502);
  assert.equal((await handleSms(await signed(fixture,String(now/1000),false,"other"),settings,guardedProvider(provider,guard),now)).status,429);
  assert.equal(deliveries,1);
});
