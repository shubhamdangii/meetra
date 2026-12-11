import { expect, test } from "@playwright/test";
import { weekCounts, type MeetEvent } from "../../src/lib/events";

const today = new Date(2026, 11, 12);
const now = Date.parse("2026-12-12T12:00:00Z");
const event = (id: number, city: string, day: number, end: string, title = "Published meetup", key = `x${id}`) => ({
  id: `x${id}`, key, city, title, date: new Date(2026, 11, day), endInstant: end,
} as MeetEvent);

test("city counts ignore completed, demo, sample and out-of-week events", () => {
  const ended = event(1, "jaipur", 11, "2026-12-11T12:00:00Z");
  const live = event(2, "bhilwara", 12, "2026-12-12T13:00:00Z");
  const future = event(3, "bhilwara", 13, "2026-12-13T12:00:00Z");
  const nextWeek = event(4, "jaipur", 14, "2026-12-14T12:00:00Z");
  const demo = event(5, "jaipur", 13, "2026-12-13T12:00:00Z", "QA TEST ONLY");
  const sample = event(6, "jaipur", 13, "2026-12-13T12:00:00Z", "Sample", "template");
  expect(weekCounts([ended, live, future, nextWeek, demo, sample], today, now)).toEqual({ bhilwara: 2 });
  expect(weekCounts([live], today, Date.parse(live.endInstant!))).toEqual({});
});
