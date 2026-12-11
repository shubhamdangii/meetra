import { expect, test } from "@playwright/test";
import { landingCards } from "../../src/lib/landing-carousel";
import type { MeetEvent } from "../../src/lib/events";

const now = Date.parse("2026-12-12T12:00:00Z");
const hour = 3600000;
const sample = (n: number, title: string, start: number, end: number) => ({
  id: `x${n}`, key: `x${n}`, title, city: "jaipur", area: "City café", price: 0, priceType: "free",
  audience: "mixed", startInstant: new Date(start).toISOString(), endInstant: new Date(end).toISOString(),
} as MeetEvent);

test("a default carousel prioritizes live real events and fills sparse cities with labeled ideas", () => {
  const upcoming = sample(1, "Upcoming meetup", now + hour, now + 2 * hour);
  const live = sample(2, "Live meetup", now - hour, now + hour);
  const qa = sample(3, "QA TEST ONLY", now - hour, now + hour);
  const cards = landingCards([upcoming, live, qa], now, true);
  expect(cards).toHaveLength(12);
  expect(cards.slice(0, 2).map(c => c.title)).toEqual(["Live meetup", "Upcoming meetup"]);
  expect(cards.filter(c => c.kind === "event")).toHaveLength(2);
  expect(cards.at(-1)?.kind).toBe("host");
  expect(new Set(cards.map(c => c.id)).size).toBe(cards.length);
});

test("empty cities get ideas and a host link, but explicit filters never show filler", () => {
  expect(landingCards([], now, true)).toHaveLength(12);
  expect(landingCards([], now, false)).toEqual([]);
});
