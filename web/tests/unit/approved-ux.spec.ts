import { test, expect } from "@playwright/test";
import { bookingJourney } from "../../src/lib/booking-journey";
import { rankForTribes } from "../../src/lib/tribes";
const paid={price:299,priceType:"reservation"}, free={price:0,priceType:"free"};
test("paid booking tracker cannot expose a pass before approved and paid",()=>{
  const pending=bookingJourney(paid,{status:"pending"},false)!;
  expect(pending.steps.map(s=>s.state)).toEqual(["done","current","locked","locked"]);
  expect(bookingJourney(paid,{status:"waitlisted"},false)?.steps[1].label).toBe("Waitlisted");
  expect(bookingJourney(paid,{status:"approved"},true)?.steps.map(s=>s.state)).toEqual(["done","done","current","locked"]);
  expect(bookingJourney(paid,{status:"approved",paid_at:"2026-12-12"},false)?.steps.every(s=>s.state==="done")).toBe(true);
  expect(bookingJourney(paid,{status:"approved",refund_status:"refunded"},false)).toBeNull();
});
test("free bookings skip payment, and cancelled/denied bookings have no progress",()=>{
  expect(bookingJourney(free,{status:"approved"},true)?.steps.map(s=>s.label)).toEqual(["Seat requested","Approval","QR pass"]);
  expect(bookingJourney(free,{status:"approved"},false)?.note).toBe("Your pass is ready");
  expect(bookingJourney(free,{status:"attended"},false)?.note).toBe("You are checked in");
  for(const status of ["cancelled","declined","rejected"])expect(bookingJourney(free,{status},false)).toBeNull();
});
test("personalized ordering is stable, invalid or absent interests preserve normal order",()=>{
  const events=[{cat:"sports",tags:[],id:1},{cat:"food",tags:[],id:2},{cat:"chai",tags:[],id:3},{cat:"music",tags:[],id:4}];
  expect(rankForTribes(events,["foodies"]).map(e=>e.id)).toEqual([2,3,1,4]);
  expect(rankForTribes(events,[])).toEqual(events);
  expect(rankForTribes(events,["invalid"])).toEqual(events);
});

import { analyticsPageGroup } from "../../src/lib/site-analytics-routes";
test("analytics groups canonical event URLs and Discover without storing identifiers",()=>{
  expect(analyticsPageGroup("/e/run-club-pdpu-5k-ahmedabad/")).toBe("event");
  expect(analyticsPageGroup("/event/")).toBe("event");
  expect(analyticsPageGroup("/swipe/")).toBe("discover");
  expect(analyticsPageGroup("/events/")).toBe("explore");
  expect(analyticsPageGroup("/saved/")).toBe("plans");
  for(const path of ["/admin/","/host/shared/","/ticket/","/login/","/auth/"])expect(analyticsPageGroup(path)).toBeNull();
});
