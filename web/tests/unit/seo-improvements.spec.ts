import { test, expect } from "@playwright/test";
import { canonicalEventTarget, indexedEventPath } from "../../src/lib/public-event-path";
import { eventOfferAvailability, eventOfferValidFrom } from "../../src/lib/event-offer-seo";
import { cityBrowseGroups, upcomingWeekendWindow } from "../../src/lib/city-seo";

test("legacy event redirect preserves production and staging prefixes, tracking and hash", () => {
  expect(canonicalEventTarget("https://minglos.in", "/e/board-games/", "https://minglos.in/event/?id=x1&utm_source=share#book")).toBe("https://minglos.in/e/board-games/?utm_source=share#book");
  expect(canonicalEventTarget("https://shubhamdangii.github.io/meetra-staging", "/e/board-games/", "https://shubhamdangii.github.io/meetra-staging/event/?id=x1#book")).toBe("https://shubhamdangii.github.io/meetra-staging/e/board-games/#book");
  expect(canonicalEventTarget("https://shubhamdangii.github.io/meetra-staging", "/e/board-games/", "http://localhost:3100/meetra-staging/event/?id=x1")).toBe("http://localhost:3100/meetra-staging/e/board-games/");
  expect(canonicalEventTarget("https://shubhamdangii.github.io/meetra-staging", "/e/board-games/", "https://shubhamdangii.github.io/meetra-staging/e/board-games/")).toBeNull();
  expect(canonicalEventTarget("https://minglos.in", "//other.example/e/a/", "https://minglos.in/event/?id=x1")).toBeNull();
});

test("availability uses verified aggregate counts and responds to capacity increase", () => {
  expect(eventOfferAvailability(50, 49, true)).toBe("https://schema.org/InStock");
  expect(eventOfferAvailability(50, 50, true)).toBe("https://schema.org/SoldOut");
  expect(eventOfferAvailability(60, 50, true)).toBe("https://schema.org/InStock");
  expect(eventOfferAvailability(50, null, true)).toBeUndefined();
  expect(eventOfferAvailability(50, 10, false)).toBeUndefined();
  expect(eventOfferAvailability(50, -1, true)).toBeUndefined();
});

test("validFrom uses actual approval date, never fabricated dates", () => {
  expect(eventOfferValidFrom("2026-12-05T08:00:00Z", "2026-12-15T18:00:00Z")).toBe("2026-12-05T08:00:00.000Z");
  expect(eventOfferValidFrom(null, "2026-12-15T18:00:00Z")).toBeUndefined();
  expect(eventOfferValidFrom("2026-12-16T08:00:00Z", "2026-12-15T18:00:00Z")).toBeUndefined();
});

test("weekend is calculated in IST and listings include only genuine active events", () => {
  const now = Date.parse("2026-12-13T06:00:00Z"); // Sunday IST
  expect(upcomingWeekendWindow(now)).toEqual({from: Date.parse("2026-12-11T18:30:00Z"), to: Date.parse("2026-12-13T18:30:00Z")});
  const events = [
    { start: "2026-12-13T12:00:00Z", end:"2026-12-13T14:00:00Z", category:"games" },
    { start: "2026-12-16T12:00:00Z", end:"2026-12-16T14:00:00Z", category:"games" },
    { start: "2026-12-12T12:00:00Z", end:"2026-12-12T14:00:00Z", category:"games" },
    { start: "2026-12-17T12:00:00Z", end:"2026-12-17T14:00:00Z", category:"food" },
  ];
  const groups = cityBrowseGroups(events, now);
  expect(groups.map(g=>g.slug)).toEqual(["weekend","games"]);
  expect(groups[0].events).toHaveLength(1);
  expect(groups[1].events).toHaveLength(2);
});

test("city event links are canonical while old links preserve tracking and anchors", () => {
  const path = indexedEventPath("manifest-2027-vision-board-party", "bhilwara");
  expect(path).toBe("/e/bhilwara/manifest-2027-vision-board-party/");
  expect(canonicalEventTarget("https://minglos.in", path, "https://minglos.in/e/manifest-2027-vision-board-party/?utm_source=share#book")).toBe("https://minglos.in" + path + "?utm_source=share#book");
  expect(canonicalEventTarget("https://minglos.in", path, "https://minglos.in" + path)).toBeNull();
  expect(canonicalEventTarget("https://minglos.in", "/e/bhilwara/../event/", "https://minglos.in/")).toBeNull();
  expect(indexedEventPath("manifest-2027-vision-board-party")).toBe("/e/manifest-2027-vision-board-party/");
});
