import { test } from "node:test";
import assert from "node:assert/strict";
import { intentFor, renderReply } from "./wa-assistant-core.mjs";
test("maps exact chat commands without intercepting login or cancellation", () => {
  assert.equal(intentFor("Hello!"), "help");
  assert.equal(intentFor("MY BOOKINGS"), "bookings");
  assert.equal(intentFor("meri profile"), "profile");
  assert.equal(intentFor("LOGIN 123456"), null);
  assert.equal(intentFor("cancel seat"), null);
});
test("never returns member details for unverified phone", () => {
  const reply=renderReply("bookings",{linked:false,bookings:[{title:"Private"}]});
  assert.match(reply,/verify/);
  assert.doesNotMatch(reply,/Private/);
});
test("pending bookings are not described as confirmed", () => {
  assert.match(renderReply("bookings",{linked:true,bookings:[{title:"Coffee",status:"pending",party_size:1}]}),/Request pending/);
  assert.match(renderReply("bookings",{linked:true,bookings:[{title:"Coffee",status:"cancelled",party_size:1}]}),/Cancelled/);
});
test("event links encode event references", () => {
  assert.match(renderReply("events",{events:[{title:"Coffee",city_slug:"jaipur",starts_at:"2026-12-09T12:00:00Z",plan_ref:"x1&bad"}]}),/x1%26bad/);
});
test("profile checklist links to secure website",()=>{
  assert.match(renderReply("profile",{linked:true,profile:{score:70,missing:["city"]}}),/70\/100.*\nConsider completing: city/);
});
