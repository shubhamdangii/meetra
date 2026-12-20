import { expect, test } from "@playwright/test";
import { landingCards, landingCardTone } from "../../src/lib/landing-carousel";
import { isPastSoloEvent, isSoloEvent } from "../../src/lib/tribes";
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
  expect(cards).toHaveLength(10);
  expect(cards.slice(0, 2).map(c => c.title)).toEqual(["Live meetup", "Upcoming meetup"]);
  expect(cards.filter(c => c.kind === "event")).toHaveLength(2);
  expect(cards.at(-1)?.kind).toBe("host");
  expect(new Set(cards.map(c => c.id)).size).toBe(cards.length);
});

test("empty cities get ideas and a host link, but explicit filters never show filler", () => {
  expect(landingCards([], now, true)).toHaveLength(10);
  expect(landingCards([], now, false)).toEqual([]);
});

test("one published event next month stays in colour among nine grayscale cards", () => {
  const day = 24 * hour;
  const future = sample(1, "Bhilwara meetup next month", now + 45 * day, now + 45 * day + hour);
  const ended = sample(2, "Yesterday's meetup", now - 25 * hour, now - hour);
  const cards = landingCards([ended, future], now, true);
  expect(cards).toHaveLength(10);
  expect(cards[0].id).toBe(future.id);
  expect(cards.map(card => landingCardTone(card, now))).toEqual(["color", ...Array(9).fill("muted")]);
  expect(landingCardTone(cards[0], now + 45 * day)).toBe("live");
  expect(landingCards([future], now + 45 * day + hour, true).some(card => card.kind === "event")).toBe(false);
});

test("busy cities can show ten real events without filler", () => {
  const events = Array.from({ length: 17 }, (_, i) => sample(i, `Meetup ${i}`, now + i * hour, now + (i + 1) * hour));
  const cards = landingCards(events, now, true);
  expect(cards).toHaveLength(10);
  expect(cards.every(card => card.kind === "event" && landingCardTone(card, now) !== "muted")).toBe(true);
});

test("interests rank upcoming cards without moving live cards or changing the default ordering",()=>{
  const sport={...sample(1,"Sport meetup",now+hour,now+2*hour),cat:"sports",tags:[]};
  const food={...sample(2,"Food meetup",now+2*hour,now+3*hour),cat:"food",tags:[]};
  const live={...sample(3,"Live meetup",now-hour,now+hour),cat:"music",tags:[]};
  expect(landingCards([food,sport,live],now,false).map(c=>c.id)).toEqual([live.id,sport.id,food.id]);
  expect(landingCards([food,sport,live],now,false,["foodies"]).map(c=>c.id)).toEqual([live.id,food.id,sport.id]);
});


test("the past Solo archive includes both Club and older Solo friendly events", () => {
  expect(isPastSoloEvent(["Come Alone Club", "Mountains"])).toBe(true);
  expect(isPastSoloEvent([" Solo friendly ", "Coffee"])).toBe(true);
  expect(isPastSoloEvent(["Small group"])).toBe(false);
  expect(isSoloEvent({ tags: ["Solo friendly"] })).toBe(false);
});
