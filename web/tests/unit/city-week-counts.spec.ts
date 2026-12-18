import { expect, test } from "@playwright/test";
import { cityEventCounts, type MeetEvent } from "../../src/lib/events";

const event = (id: number, city: string, startInstant: string, endInstant: string, title = "Published meetup", key = `x${id}`) => ({
  id: `x${id}`, key, city, title, startInstant, endInstant,
} as MeetEvent);

test("Sunday counts include upcoming dates and overnight events and exclude ended dates", () => {
  const now = Date.parse("2026-12-13T15:30:00Z");
  const ended = event(1, "jaipur", "2026-12-12T10:00:00Z", "2026-12-12T12:00:00Z");
  const live = event(2, "bhilwara", "2026-12-13T13:30:00Z", "2026-12-13T16:00:00Z");
  const overnight = event(3, "delhi", "2026-12-12T15:00:00Z", "2026-12-15T10:00:00Z");
  const nextWeek = event(4, "ahmedabad", "2026-12-15T08:00:00Z", "2026-12-15T10:00:00Z");
  const demo = { ...nextWeek, id: "x5", title: "QA TEST ONLY" };
  const sample = { ...nextWeek, id: "sample", key: "template" };
  expect(cityEventCounts([ended, live, overnight, nextWeek, demo, sample], now)).toEqual({
    bhilwara: { live: 1, upcoming: 0 },
    delhi: { live: 1, upcoming: 0 },
    ahmedabad: { live: 0, upcoming: 1 },
  });
  expect(cityEventCounts([live], Date.parse(live.endInstant!))).toEqual({});
});
