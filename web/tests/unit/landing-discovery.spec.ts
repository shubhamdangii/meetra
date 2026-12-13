import { expect, test } from "@playwright/test";
import { filterLandingEvents } from "../../src/lib/landing-discovery";
import { type MeetEvent } from "../../src/lib/events";

const today = new Date(2026, 11, 9); // Wednesday
const now = Date.parse("2026-12-09T06:00:00Z");
const event = (id: string, day: number, title: string, cat: string, start = now + (day + 1) * 86400000) : MeetEvent => ({
  id, key: "x" + id, day, title, cat, city: "ahmedabad", area: "City café", hosts: [],
  time: "5 PM", end: "7 PM", price: 0, priceType: "free", seats: 12, left: 12, emoji: "☕", pal: 0,
  pattern: "plain", blurb: "", steps: [], tags: [], image: null, audience: "mixed", startInstant: new Date(start).toISOString(),
  endInstant: new Date(start + 7200000).toISOString(), date: new Date(2026, 11, 9 + day)
});
const events = [
  event("run", 1, "Run Club", "sports"),
  event("chai", 3, "Boards & Chai", "games"),
  event("dinner", 4, "Introverts Dinner", "food"),
  { ...event("closed", 0, "Closed plan", "food", now + 30 * 60000), price: 500, priceType: "per person" } as MeetEvent,
  event("next", 8, "Next week run", "sports"),
];

test("laptop filters exclude closed bookings and combine search, categories and dates", () => {
  const ids = (q: string, cat: string, when: string) => filterLandingEvents(events, today, now, q, cat, when).map(e => e.id);
  expect(ids("", "all", "all")).toEqual(["run","chai","dinner","next"]);
  expect(ids("chai boards", "games", "weekend")).toEqual(["chai"]);
  expect(ids("run", "sports", "tomorrow")).toEqual(["run"]);
  expect(ids("", "all", "weekend")).toEqual(["chai","dinner"]);
  expect(ids("", "sports", "next")).toEqual(["next"]);
  expect(ids("not found", "all", "all")).toEqual([]);
});


test("the carousel can include real plans whose bookings closed without changing the Explore filter", () => {
  expect(filterLandingEvents(events, today, now, "", "all", "today", true).map(e => e.id)).toEqual(["closed"]);
  expect(filterLandingEvents(events, today, now, "", "all", "today").map(e => e.id)).toEqual([]);
});
