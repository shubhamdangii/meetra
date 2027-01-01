import { test } from "node:test";
import assert from "node:assert/strict";
import { handleSms, accepted } from "./index.ts";
const now = 1800000000000;
const id = "test-only-id";
const secretBytes = new Uint8Array(32).fill(17);
const secret = "v1,whsec_" + btoa(String.fromCharCode(...secretBytes));
const config = { projectUrl: "https://xzpujadspyhrtassekkd.supabase.co", secret, apiKey: "fake-key", allowedPhone: "+919876543210" };
const fixture = { user: { phone: "919876543210" }, sms: { otp: "012345", phone: "919876543210" } };
async function signed(value: unknown, ts = String(now / 1000), corrupt = false) {
  const body = JSON.stringify(value);
  const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  if (corrupt) sig[0] ^= 1;
  return new Request("https://example.invalid/hook", { method: "POST", body, headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": "v1," + btoa(String.fromCharCode(...sig)) } });
}
const noSend: typeof fetch = async () => { throw Error("must not send"); };
test("signed hook uses exact Renflair V1 endpoint and preserves a leading zero", async () => {
  let called = 0;
  const r = await handleSms(await signed(fixture), config, async (input, init) => {
    called++; const u = new URL(String(input));
    assert.equal(u.origin + u.pathname, "https://whatsapp.renflair.in/V1.php");
    assert.deepEqual(Object.fromEntries(u.searchParams), { API: "fake-key", PHONE: "9876543210", OTP: "012345", COUNTRY: "91" });
    assert.equal(init?.redirect, "error"); return Response.json({ status: "success" });
  }, now);
  assert.equal(r.status, 200); assert.equal(called, 1);
});
test("phone change uses explicit target, not the previously verified phone", async () => {
  const r = await handleSms(await signed({user:{phone:"919876543211",phone_change:"919876543210"},sms:fixture.sms}),config, async input => {assert.equal(new URL(String(input)).searchParams.get("PHONE"),"9876543210"); return Response.json({success:true});},now);
  assert.equal(r.status,200);
});
test("unsigned, corrupted and stale webhooks are rejected", async () => {
  for (const req of [new Request("https://example.invalid/hook", {method:"POST",body:"{}"}), await signed(fixture,String(now/1000),true), await signed(fixture,String(now/1000-301))]) assert.equal((await handleSms(req,config,noSend,now)).status,401);
});
test("production, missing secrets and non-allowlisted phone fail closed", async () => {
  for(const settings of [{...config,projectUrl:"https://eqzwolwhecotwiphmjrd.supabase.co"},{...config,apiKey:undefined},{...config,allowedPhone:undefined}]) assert.equal((await handleSms(await signed(fixture),settings,noSend,now)).status,503);
  assert.equal((await handleSms(await signed({...fixture,sms:{...fixture.sms,phone:"919876543211"}}),config,noSend,now)).status,403);
});
test("invalid token, foreign number and ambiguous phone change never send", async () => {
  for(const data of [{...fixture,sms:{...fixture.sms,otp:"12345"}},{...fixture,sms:{...fixture.sms,phone:"+12025550100"}},{user:{phone:fixture.user.phone,phone_change:"919876543211"},sms:{otp:"123456"}},{user:{phone:fixture.user.phone},sms:{otp:"123456"}}]) assert.equal((await handleSms(await signed(data),config,noSend,now)).status,400);
});
test("provider error, malformed JSON, timeout and unknown results fail closed",async()=>{
  for(const response of [Response.json({status:"error"}),Response.json({message:"unknown"}),new Response("not json"),new Response("fail",{status:500})]) assert.equal((await handleSms(await signed(fixture),config,async()=>response,now)).status,502);
  assert.equal((await handleSms(await signed(fixture),config,noSend,now)).status,502);
  assert.equal(accepted({success:true,error:"failed"}),false);
  assert.equal(accepted({success:true,status:"error"}),false);
});

test("both configured numbers work; any third number and invalid second setting fail closed", async () => {
  const settings = {...config, allowedPhone2: "+919876543211"};
  for (const phone of ["919876543210", "919876543211"]) {
    const response = await handleSms(await signed({...fixture,sms:{...fixture.sms,phone}}),settings,async input=>{
      assert.equal(new URL(String(input)).searchParams.get("PHONE"),phone.slice(2));
      return Response.json({status:"success"});
    },now);
    assert.equal(response.status,200);
  }
  assert.equal((await handleSms(await signed({...fixture,sms:{...fixture.sms,phone:"919876543212"}}),settings,noSend,now)).status,403);
  assert.equal((await handleSms(await signed(fixture),{...settings,allowedPhone2:"invalid"},noSend,now)).status,503);
});
