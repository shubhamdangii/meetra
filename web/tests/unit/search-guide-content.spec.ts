import { test, expect } from "@playwright/test";
import { SEARCH_GUIDES, guidePath } from "../../src/lib/search-guides";
import { itemList, webPage, jsonLd, SITE_JSON_LD } from "../../src/lib/seo";
import { PUBLIC_PAGES } from "../../src/lib/public-pages";

test("guide paths are unique, readable and public", () => {
  expect(SEARCH_GUIDES.length).toBe(11);
  expect(new Set(SEARCH_GUIDES.map(g => g.slug)).size).toBe(SEARCH_GUIDES.length);
  expect(PUBLIC_PAGES.guides.path).toBe("/guides/");
  for (const guide of SEARCH_GUIDES) {
    expect(guidePath(guide.slug)).toMatch(/^\/guides\/[a-z-]+\/$/);
    expect(guide.sections.length).toBeGreaterThanOrEqual(3);
    for (const section of guide.sections) {
      expect(section.question.endsWith("?")).toBe(true);
      expect(section.answer.length).toBeGreaterThan(40);
    }
  }
});
test("list and page schema preserve canonical paths, names and order", () => {
  const items = SEARCH_GUIDES.map(g => ({ name: g.title, path: guidePath(g.slug) }));
  const schema = itemList("/guides/", items);
  expect(schema.numberOfItems).toBe(SEARCH_GUIDES.length);
  expect(schema.itemListElement.map(i => i.position)).toEqual(SEARCH_GUIDES.map((_, i) => i + 1));
  expect(schema.itemListElement[0].url).toMatch(/\/guides\/first-solo-meetup\/$/);
  const page = webPage({name: items[0].name, description: "Guide", path: items[0].path});
  expect(page.url).toBe(schema.itemListElement[0].url);
  expect(page.publisher["@id"]).toBe(SITE_JSON_LD["@graph"][0]["@id"]);
  expect(jsonLd({name:"</script>"})).not.toContain("</script>");
});

import { GAME_SEARCH_COPY } from "../../src/lib/game-search-copy";
import { CITY_WEEKEND_EDITORIAL } from "../../src/lib/city-weekend-editorial";

test("targeted game snippets fit search limits and have unique titles", () => {
  expect(Object.keys(GAME_SEARCH_COPY).sort()).toEqual(["house-party","secret-santa","truth-or-dare","undercover"]);
  expect(new Set(Object.values(GAME_SEARCH_COPY).map(x=>x.title)).size).toBe(4);
  for (const copy of Object.values(GAME_SEARCH_COPY)) {
    expect(copy.title.length + " · minglos".length).toBeLessThanOrEqual(60);
    expect(copy.description.length).toBeLessThanOrEqual(160);
    expect(copy.how.length).toBeGreaterThan(80);
  }
});
test("five live city weekend guides have distinct planning ideas", () => {
  expect(Object.keys(CITY_WEEKEND_EDITORIAL).sort()).toEqual(["ahmedabad","bhilwara","delhi","jaipur","mumbai"]);
  const paragraphs = Object.values(CITY_WEEKEND_EDITORIAL).flatMap(x=>[x.morning,x.afternoon,x.evening]);
  expect(new Set(paragraphs).size).toBe(15);
});

test("seasonal guide separates ideas from scheduled events", () => {
  const guide = SEARCH_GUIDES.find(g => g.slug === "christmas-new-year-meetup-ideas")!;
  expect(guide.sections.length).toBe(5);
  expect(guide.sections.map(s => s.answer).join(" ")).toContain("no seasonal Minglos event is confirmed by this guide");
  expect(guide.description.length).toBeLessThanOrEqual(160);
});

import { cityDayGroups, CITY_NEIGHBOURHOOD_GUIDE } from "../../src/lib/city-seo";
test("local date buckets use India time and exclude ended meetups", () => {
  const now = Date.parse("2026-12-18T18:45:00Z"); // Dec 19 00:15 IST
  const events = [
    { start: "2026-12-18T18:30:00Z", end: "2026-12-18T19:30:00Z", category: "games" },
    { start: "2026-12-19T18:30:00Z", end: "2026-12-19T19:30:00Z", category: "food" },
    { start: "2026-12-18T18:30:00Z", end: "2026-12-18T18:40:00Z", category: "music" },
  ];
  const groups = cityDayGroups(events, now);
  expect(groups.map(g => g.events)).toEqual([[events[0]], [events[1]]]);
  expect(Object.keys(CITY_NEIGHBOURHOOD_GUIDE).sort()).toEqual(["ahmedabad", "bhilwara", "delhi", "jaipur", "mumbai"]);
});
