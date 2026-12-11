import { expect, test } from "@playwright/test";
import { landingCards, landingCardTone } from "../../src/lib/landing-carousel";
import { weekCounts, type MeetEvent } from "../../src/lib/events";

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

test("one published event next month stays in colour among eleven grayscale cards", () => {
  const day = 24 * hour;
  const future = sample(1, "Bhilwara meetup next month", now + 45 * day, now + 45 * day + hour);
  const ended = sample(2, "Yesterday's meetup", now - 25 * hour, now - hour);
  const cards = landingCards([ended, future], now, true);
  expect(cards).toHaveLength(12);
  expect(cards[0].id).toBe(future.id);
  expect(cards.map(card => landingCardTone(card, now))).toEqual(["color", ...Array(11).fill("muted")]);
  expect(landingCardTone(cards[0], now + 45 * day)).toBe("live");
  expect(landingCards([future], now + 45 * day + hour, true).some(card => card.kind === "event")).toBe(false);
});

test("busy cities can show fifteen real events without filler", () => {
  const events = Array.from({ length: 17 }, (_, i) => sample(i, `Meetup ${i}`, now + i * hour, now + (i + 1) * hour));
  const cards = landingCards(events, now, true);
  expect(cards).toHaveLength(15);
  expect(cards.every(card => card.kind === "event" && landingCardTone(card, now) !== "muted")).toBe(true);
});


test("different published dates in the same series remain separate carousel cards", () => {
  const events = Array.from({ length: 12 }, (_, i) => sample(i, "Boards & Chai", now + i * hour, now + (i + 1) * hour));
  expect(landingCards(events, now, true).filter(c => c.kind === "event")).toHaveLength(12);
});
test("city picker excludes ended, sample and QA events and preserves other cities", () => {
  const today = new Date(2026, 11, 12);
  const ended = { ...sample(1, "2 AM Deep Talks", now - 15 * hour, now - 12 * hour), date: new Date(2026, 11, 11) };
  const next = { ...sample(2, "Real meetup", now + hour, now + 2 * hour), date: today, city: "bhilwara" };
  const qa = { ...sample(3, "QA TEST ONLY", now + hour, now + 2 * hour), date: today };
  const template = { ...sample(4, "Sample idea", now + hour, now + 2 * hour), date: today, key: "sample" };
  expect(weekCounts([ended, next, qa, template], today, now)).toEqual({ bhilwara: 1 });
  expect(weekCounts([ended, next], today, now + 2 * hour)).toEqual({});
  expect(weekCounts([next], today, now + hour)).toEqual({ bhilwara: 1 });
});
