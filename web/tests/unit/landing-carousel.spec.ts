import { expect, test } from "@playwright/test";
import { landingCards, landingCardTone, shouldShowRequestPlan } from "../../src/lib/landing-carousel";
import { isPastSoloEvent, isSoloEvent } from "../../src/lib/tribes";
import type { MeetEvent } from "../../src/lib/events";

const now = Date.parse("2026-12-12T12:00:00Z");
const hour = 3600000;
const day = 24 * hour;
const sample = (n: number, title: string, start: number, end: number, offset = Math.floor((start - now) / day)) => ({
  id: `x${n}`, key: `x${n}`, title, city: "jaipur", area: "City café", price: 0, priceType: "free",
  audience: "mixed", day: offset, date: new Date(2026, 11, 12 + offset),
  startInstant: new Date(start).toISOString(), endInstant: new Date(end).toISOString(),
} as MeetEvent);

test("only real live and upcoming events on today through day six appear, in chronological order", () => {
  const upcoming = sample(1, "Upcoming meetup", now + hour, now + 2 * hour, 0);
  const live = sample(2, "Live meetup", now - hour, now + hour, 0);
  const qa = sample(3, "QA TEST ONLY", now - hour, now + hour, 0);
  const lastDay = sample(4, "Last day meetup", now + 6 * day, now + 6 * day + hour, 6);
  const nextWeek = sample(5, "Outside seven days", now + 7 * day, now + 7 * day + hour, 7);
  const ended = sample(6, "Ended meetup", now - 2 * hour, now - hour, 0);
  const previousDay = sample(7, "Overnight meetup", now - hour, now + hour, -1);
  const cards = landingCards([nextWeek, lastDay, upcoming, live, qa, ended, previousDay], now);
  expect(cards.map(c => c.id)).toEqual([live.id, upcoming.id, lastDay.id]);
  expect(cards.map(c => landingCardTone(c, now))).toEqual(["live", "color", "color"]);
  expect(cards.every(c => c.kind === "event")).toBe(true);
});

test("empty and out-of-window cities never get filler cards", () => {
  const future = sample(1, "Meetup next month", now + 45 * day, now + 45 * day + hour, 45);
  expect(landingCards([], now)).toEqual([]);
  expect(landingCards([future], now)).toEqual([]);
});

test("the existing carousel shows at most ten distinct event series", () => {
  const events = Array.from({ length: 17 }, (_, i) => sample(i, `Meetup ${i}`, now + i * hour, now + (i + 1) * hour, 0));
  const repeated = sample(30, events[0].title, now+day, now+day+hour, 1);
  const cards = landingCards([repeated, ...events], now);
  expect(cards).toHaveLength(10);
  expect(cards.every(card => card.kind === "event" && landingCardTone(card, now) !== "muted")).toBe(true);
  expect(cards.map(c=>c.id)).toEqual(events.slice(0,10).map(e=>e.id));
});

test("request-plan threshold counts real event occurrences across the entire selected city, not carousel cards", () => {
  const live = sample(1, "Live meetup", now - hour, now + hour, 0);
  const repeat = sample(2, live.title, now + day, now + day + hour, 1);
  const later = sample(3, "Later meetup", now + 15 * day, now + 15 * day + hour, 15);
  const fourth = sample(4, "Another later meetup", now + 21 * day, now + 21 * day + hour, 21);
  const ended = sample(5, "Finished meetup", now - 2 * hour, now - hour, 0);
  const qa = sample(6, "QA TEST ONLY", now + hour, now + 2 * hour, 0);
  expect(shouldShowRequestPlan([], now)).toBe(true);
  expect(shouldShowRequestPlan([live,repeat,later,ended,qa], now)).toBe(true);
  expect(shouldShowRequestPlan([live,repeat,later,fourth,ended,qa], now)).toBe(false);
  expect(shouldShowRequestPlan([live,repeat,later,fourth], now + hour)).toBe(true);
});

test("the past Solo archive includes both Club and older Solo friendly events", () => {
  expect(isPastSoloEvent(["Come Alone Club", "Mountains"])).toBe(true);
  expect(isPastSoloEvent([" Solo friendly ", "Coffee"])).toBe(true);
  expect(isPastSoloEvent(["Small group"])).toBe(false);
  expect(isSoloEvent({ tags: ["Solo friendly"] })).toBe(false);
});
