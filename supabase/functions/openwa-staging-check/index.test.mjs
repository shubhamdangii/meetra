import test from "node:test";
import assert from "node:assert/strict";
import { handler } from "./index.ts";
const base = {
  SUPABASE_URL: "https://xzpujadspyhrtassekkd.supabase.co",
  OPENWA_STAGING_HOOK_SECRET: "x".repeat(32),
  OPENWA_STAGING_URL: "https://openwa.example.com",
  OPENWA_STAGING_API_KEY: "test-key",
  OPENWA_STAGING_SESSION_ID: "session-id",
  OPENWA_STAGING_EXPECTED_PHONE: "919999999999",
  OPENWA_STAGING_TEST_RECIPIENT: "918888888888",
  OPENWA_STAGING_SEND_ENABLED: "true",
  OPENWA_STAGING_TEST_IDEMPOTENCY_KEY: "test-idempotency-001",
};
const setup = (overrides={}, session={}, sendStatus=201) => {
  const calls = [];
  const fake = async (url, opts) => {
    calls.push({ url, opts });
    return opts.method === "GET"
      ? Response.json({ status:"ready", engineLoaded:true, phone:base.OPENWA_STAGING_EXPECTED_PHONE, ...session })
      : Response.json({messageId:"accepted-id"},{status:sendStatus});
  };
  return { calls, run: async (body={action:"check"}, secret=base.OPENWA_STAGING_HOOK_SECRET, method="POST") => {
    const req = new Request("https://staging.example.com", {
      method, headers:{"X-OpenWA-Smoke-Secret":secret},
      ...(method==="POST"?{body:JSON.stringify(body)}:{})
    });
    const res = await handler(req, k=>({...base,...overrides})[k],fake);
    return {status:res.status,...await res.json()};
  }};
};
test("rejects production before network",async()=>{const t=setup({SUPABASE_URL:"https://eqzwolwhecotwiphmjrd.supabase.co"});assert.equal((await t.run()).outcome,"wrong_environment");assert.equal(t.calls.length,0)});
test("rejects unauthorized calls before network",async()=>{const t=setup();assert.equal((await t.run({action:"check"},"wrong")).status,403);assert.equal(t.calls.length,0)});
test("rejects plain HTTP and extra input",async()=>{const t=setup({OPENWA_STAGING_URL:"http://openwa.example.com"});assert.equal((await t.run()).outcome,"not_configured");assert.equal(t.calls.length,0);const u=setup();assert.equal((await u.run({action:"send-one-test",phone:"912345678901"})).status,400);assert.equal(u.calls.length,0)});
test("checks session without sending",async()=>{const t=setup();assert.equal((await t.run()).outcome,"ready");assert.equal(t.calls.length,1);assert.equal(t.calls[0].opts.redirect,"error")});
test("rejects mismatched sender and unready session",async()=>{const t=setup({}, {phone:"911111111111"});assert.equal((await t.run({action:"send-one-test"})).outcome,"unexpected_sender");assert.equal(t.calls.length,1);const u=setup({}, {engineLoaded:false});assert.equal((await u.run()).outcome,"session_not_ready")});
test("send disabled without explicit flag",async()=>{const t=setup({OPENWA_STAGING_SEND_ENABLED:"false"});assert.equal((await t.run({action:"send-one-test"})).outcome,"send_disabled");assert.equal(t.calls.length,1)});
test("sends only fixed test text to configured test recipient",async()=>{const t=setup();const out=await t.run({action:"send-one-test"});assert.deepEqual(out,{status:200,outcome:"accepted",delivery:"not_verified"});assert.equal(t.calls.length,2);assert.equal(t.calls[1].opts.headers["Idempotency-Key"],base.OPENWA_STAGING_TEST_IDEMPOTENCY_KEY);assert.equal(JSON.parse(t.calls[1].opts.body).chatId,"918888888888@c.us")});
test("does not retry error sends",async()=>{const t=setup({}, {},503);assert.equal((await t.run({action:"send-one-test"})).outcome,"send_not_verified");assert.equal(t.calls.length,2)});
test("rejects array-valued actions",async()=>{const t=setup();assert.equal((await t.run({action:["check"]})).status,400);assert.equal(t.calls.length,0)});
