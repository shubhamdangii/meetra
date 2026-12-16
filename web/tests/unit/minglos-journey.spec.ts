import { test, expect } from "@playwright/test";
import { buildJourney, type JourneyBooking, type JourneyEvent } from "../../src/lib/minglos-journey";
const now = Date.parse("2026-12-16T12:00:00Z");
const booking = (plan_ref:string, patch:Partial<JourneyBooking>={}):JourneyBooking => ({id:1,plan_ref,status:"attended",paid_at:null,refund_status:null,...patch});
const event = (plan_ref:string, patch:Partial<JourneyEvent>={}):JourneyEvent => ({plan_ref,title:"Board games",city_slug:"ahmedabad",category:"games",category_other:null,starts_at:"2026-12-10T10:00:00Z",ends_at:"2026-12-10T12:00:00Z",status:"approved",deleted_at:null,price:0,price_type:"free",emoji:"🎲",...patch});
test("private journey counts distinct actual completed free or paid check-ins across historical cities",()=>{
 const data=buildJourney([booking("old"),booking("old"),booking("paid",{paid_at:"2026-12-10"}),booking("new")],[
 event("old",{city_slug:"inactive-city"}),event("paid",{price:99,price_type:"per person"}),event("new",{starts_at:"2026-12-14T10:00:00Z",ends_at:"2026-12-14T12:00:00Z",category:"chai"})],now);
 expect(data.events.map(e=>e.plan_ref)).toEqual(["new","old","paid"]);
 expect(data.cities).toEqual(["ahmedabad","inactive-city"]);
 expect(data.activities.map(a=>[a.category,a.count])).toEqual([["games",2],["chai",1]]);
});
test("excludes no-shows, declined, cancelled, unpaid, refund states, tests, removed and not-ended plans",()=>{
 const refs=["no-show","declined","cancelled","unpaid","refunded","refund-pending","test","removed","ongoing","future","cancelled-event","bad-date"];
 const bookings=refs.map(r=>booking(r,{...(r==="no-show"?{status:"approved"}:r==="declined"?{status:"declined"}:r==="cancelled"?{status:"cancelled"}:r==="refunded"?{refund_status:"refunded"}:r==="refund-pending"?{refund_status:"pending"}:{})}));
 const events=refs.map(r=>event(r,{...(r==="unpaid"?{price:99,price_type:"per person"}:r==="test"?{title:"QA TEST ONLY"}:r==="removed"?{deleted_at:"2026-12-01"}:r==="ongoing"?{ends_at:"2026-12-16T13:00:00Z"}:r==="future"?{starts_at:"2026-12-17T10:00:00Z",ends_at:"2026-12-17T12:00:00Z"}:r==="cancelled-event"?{status:"cancelled"}:r==="bad-date"?{ends_at:"nope"}:{})}));
 expect(buildJourney(bookings,events,now).events).toEqual([]);
});
test("empty and unavailable historical records never fabricate activity or cities",()=>{
 expect(buildJourney([],[],now)).toEqual({events:[],cities:[],activities:[],unavailable:0});
 expect(buildJourney([booking("missing"),booking("missing"),booking("pending",{status:"pending"})],[],now)).toEqual({events:[],cities:[],activities:[],unavailable:1});
});
test("custom activity labels group case-insensitively and exact event end is eligible",()=>{
 const data=buildJourney([booking("a"),booking("b")],[event("a",{category:"other",category_other:"Pottery",ends_at:new Date(now).toISOString()}),event("b",{category:"other",category_other:"pottery"})],now);
 expect(data.events).toHaveLength(2);expect(data.activities).toEqual([{category:"other",custom:"pottery",count:2}]);
});
