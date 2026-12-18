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
  expect(guide.sections.length).toBe(6);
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

import { citySearchCopy, topicSearchCopy, TOPIC_SEARCH, topicGuideSlugs, guideLocalTopics } from "../../src/lib/city-search-copy";
test("city and topic search snippets are distinct, concise and honest about availability", () => {
  const titles = new Set<string>();
  for (const city of ["Ahmedabad/Gandhinagar", "Bhilwara", "Delhi", "Jaipur", "Mumbai"]) {
    for (const slug of ["city", ...Object.keys(TOPIC_SEARCH)]) {
      const copy = (hasDates: boolean) => slug === "city" ? citySearchCopy(city, hasDates) : topicSearchCopy(slug, city, hasDates)!;
      const empty = copy(false);
      expect(empty.title.length + " · minglos".length).toBeLessThanOrEqual(60);
      expect(titles.has(empty.title)).toBe(false);
      titles.add(empty.title);
      expect(empty.description).toContain("dates are listed yet");
      expect(empty.description.length).toBeLessThanOrEqual(160);
      expect(copy(true).description.length).toBeLessThanOrEqual(160);
      expect(copy(true).description).toContain("published dates");
    }
  }
  expect(titles.size).toBe(30);
});
test("contextual guide links use existing public slugs and are reciprocal", () => {
  for (const slug of Object.keys(TOPIC_SEARCH)) {
    for (const guide of topicGuideSlugs(slug)) {
      expect(SEARCH_GUIDES.some(row => row.slug === guide)).toBe(true);
      expect(guideLocalTopics(guide).some(topic => topic.slug === slug)).toBe(true);
    }
  }
  expect(guideLocalTopics("date-night-ideas").map(topic => topic.slug).sort()).toEqual(["blind-date", "couples"]);
  expect(guideLocalTopics("free-and-affordable-meetups").map(topic => topic.slug)).toContain("solo");
});

import { memorySearchTitle } from "../../src/lib/search-description";
test("past diary titles preserve location and fit the brand suffix",()=>{
  const names = [memorySearchTitle("Jibhi & Shoja Mountain Escape | 3D/2N","Delhi","x1132-delhi-20261213"), memorySearchTitle("Yeh Shaam Mastani - Sunday Jamming Session","Bhilwara"), memorySearchTitle("Board Games & Chai","Ahmedabad/Gandhinagar")];
  expect(names[0]).toBe("Jibhi, Shoja & Raghupur Fort trip recap");
  expect(names[1]).toContain("Bhilwara recap");
  expect(names[2]).toContain("Ahmedabad/Gandhinagar recap");
  for (const title of names) expect(title.length+" · minglos".length).toBeLessThanOrEqual(60);
});
