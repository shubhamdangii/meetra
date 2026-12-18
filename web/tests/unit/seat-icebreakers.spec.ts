import { expect, test } from "@playwright/test";
import { EVENT_TYPES } from "../../src/lib/events";
import { EVENT_ICEBREAKERS, formatSeatIcebreaker, readSeatIcebreaker, seatIcebreaker, seatIcebreakerLimit } from "../../src/lib/seatIcebreakers";

test("every current event format has two distinct, short icebreakers", () => {
  expect(Object.keys(EVENT_ICEBREAKERS).sort()).toEqual([...EVENT_TYPES].sort());
  const prompts = Object.values(EVENT_ICEBREAKERS).flat();
  expect(new Set(prompts).size).toBe(prompts.length);
  for (const prompt of prompts) {
    expect(prompt).toMatch(/\?$/);
    expect(seatIcebreakerLimit(prompt)).toBeGreaterThan(190);
  }
});

test("a dated event keeps one prompt, while other dates can get the other prompt", () => {
  const event = { id: "x965-ahmedabad-20261210", title: "Run Club · PDPU 5K", eventType: null, cat: "sports" };
  const first = seatIcebreaker(event);
  expect(EVENT_ICEBREAKERS["Run & Coffee"]).toContain(first);
  expect(seatIcebreaker({ ...event })).toBe(first);
  const laterDates = Array.from({ length: 14 }, (_, index) => seatIcebreaker({
    ...event, id: `x${966 + index}-ahmedabad-202612${11 + index}`,
  }));
  expect(new Set(laterDates)).toEqual(new Set(EVENT_ICEBREAKERS["Run & Coffee"]));
  const custom = { ...event, title: "Rooftop Sessions", cat: "music" };
  expect(seatIcebreaker(custom)).toMatch(/song/);
});

test("saving an answer preserves its prompt and accepts old plain answers", () => {
  const question = EVENT_ICEBREAKERS["Boards & Chai"][0];
  const answer = "Let everyone undo one move.\nBonus points for dramatic apologies.";
  expect(formatSeatIcebreaker(question, "    ")).toBeNull();
  expect(readSeatIcebreaker(formatSeatIcebreaker(question, answer)!)).toEqual({ question, answer });
  expect(readSeatIcebreaker("An answer sent before prompts varied")).toEqual({ answer: "An answer sent before prompts varied" });
  expect(formatSeatIcebreaker(question, "a".repeat(300))).toHaveLength(300);
});

test("a custom weekend trip gets a straightforward trip question", () => {
  const p = seatIcebreaker({ id: "x123", title: "Jibhi & Shoja weekend", eventType: null, cat: "outing" });
  expect(p).toMatch(/the trip|this trip/);
});


test("Vision Board gets a goal-setting question rather than a generic workshop prompt", () => {
  const event = { id: "x1133-bhilwara-20261224", title: "Manifest 2027: Vision Board Party", eventType: "Vision Board", cat: "workshop" };
  expect(EVENT_ICEBREAKERS["Vision Board"]).toContain(seatIcebreaker(event));
});
