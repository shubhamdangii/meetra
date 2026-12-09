import { expect, test } from "@playwright/test";
import { fmtMeetupDate, relatedBookableEvents, type MeetEvent } from "../../src/lib/events";
import { hostAssignmentQueue } from "../../src/lib/host-readiness";

const now = Date.parse("2026-12-09T10:00:00Z");
const event = (id: string, title: string, offset: number, day = 1, city = "ahmedabad"): MeetEvent => ({
  id, key: id, title, day, city, date: new Date(2026, 11, 9 + day), cat: "games", time: "5 pm", end: "7 pm", area: "Cafe", hosts: [], price: 0, priceType: "free", seats: 8, left: 8, emoji: "☕", pal: 0, pattern: "plain", blurb: "", steps: [], tags: [], image: null, audience: "mixed", startInstant: new Date(now + offset).toISOString(), endInstant: new Date(now + offset + 7200000).toISOString(),
});
test("past meetup dates use India time including early morning and midnight", () => {
  expect(fmtMeetupDate(new Date("2026-12-08T23:15:00Z"))).toBe("Wed, 9 Dec");
  expect(fmtMeetupDate(new Date("2026-12-08T18:29:59Z"))).toBe("Tue, 8 Dec");
  expect(fmtMeetupDate(new Date("2026-12-08T18:30:00Z"))).toBe("Wed, 9 Dec");
});
test("related events are bookable, same city, distinct series and chronological", () => {
  const hour = 3600000, chosen = event("a", "Run Club", 24*hour);
  const candidates = [event("second", "Dinner", 48*hour), event("ended", "Old", -4*hour, 0), event("cutoff", "Closing", hour, 0), event("same", "Run Club", 25*hour), event("different-city", "Chai", 2*hour, 0, "jaipur"), event("first", "Dinner", 3*hour, 0), event("another", "Chai", 4*hour, 0), chosen, event("far", "Pottery", 10*24*hour, 10)];
  expect(relatedBookableEvents(chosen, candidates, now).map(x => x.id)).toEqual(["first", "another"]);
});
test("host queue excludes drafts, hidden and ended events; prioritizes live and next 24 hours", () => {
  const hour=3600000;
  const row=(id:number, start:number, end:number, fields={})=>({id, starts_at:new Date(now+start*hour).toISOString(), ends_at:new Date(now+end*hour).toISOString(), status:"approved", display_status:"active", host_id:null, is_active:true,...fields});
  const result=hostAssignmentQueue([row(1,25,27),row(2,2,4),row(3,-1,1),row(4,-3,0),row(5,1,3,{host_id:7}),row(6,1,3,{is_active:false}),row(7,1,3,{status:"draft"}),row(8,24,26)],now);
  expect(result.all.map(x=>x.id)).toEqual([3,2,8,1]);
  expect(result.urgent.map(x=>x.id)).toEqual([3,2,8]);
});
