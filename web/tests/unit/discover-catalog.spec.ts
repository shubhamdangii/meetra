import { test, expect } from "@playwright/test";
import { discoverPlans } from "../../src/lib/discover-catalog";
import { DISCOVER_TYPES, eventCoverChoices, eventCoverPath, ideaFromRef } from "../../src/lib/events";
import { CONFIG } from "../../src/lib/config";
import { GIFT_SPORTS, sportEventCover } from "../../src/lib/gift-sports";
import { templateIsAvailable } from "../../src/lib/template-cities";

test("Discover lists unique, unscheduled ideas scoped to each city", () => {
  for (const city of ["ahmedabad", "jaipur", "bhilwara", "gandhinagar", "delhi"]) {
    const cards = discoverPlans(city);
    expect(cards.length).toBeLessThan(DISCOVER_TYPES.length);
    expect(new Set(cards.map(p => p.id)).size).toBe(cards.length);
    expect(cards.every(p => p.id.endsWith("-" + city) && p.time === "Date to be announced" && !!p.image)).toBeTruthy();
    expect(cards.some(p => p.type === "Boards & Chai")).toBeTruthy();
    expect(cards.map(p => p.type)).toEqual(DISCOVER_TYPES.filter(t => templateIsAvailable(t,city)).sort((a,b)=>a.localeCompare(b)));
  }
  expect(discoverPlans("")).toEqual([]);
  expect(discoverPlans("all")).toEqual([]);
  expect(discoverPlans("jaipur").some(p => p.title.includes("Nahargarh"))).toBeTruthy();
  expect(discoverPlans("ahmedabad").some(p => p.title.includes("Nahargarh"))).toBeFalsy();
  expect(discoverPlans("ahmedabad").some(p => p.type === "Street Food Walk")).toBeTruthy();
  expect(discoverPlans("ahmedabad").some(p => p.type === "Heritage Walk")).toBeTruthy();
  for (const city of ["jaipur","bhilwara"]) {
    expect(discoverPlans(city).some(p => ["Heritage Walk","Street Food Walk"].includes(p.type))).toBeFalsy();
  }
  expect(discoverPlans("bhilwara").some(p => ["Padel","Salsa Social"].includes(p.type))).toBeFalsy();
});

test("sports use their own illustrated cover, and existing vote references remain readable", () => {
  CONFIG.cities.ahmedabad = {name:"Ahmedabad",tag:"Ahmedabad",live:true};
  try {
    const cards=discoverPlans("ahmedabad");
    for (const {eventType,key} of GIFT_SPORTS) {
      const card = cards.find(p => p.type === eventType)!;
      expect(card).toBeTruthy();
      expect(card.image).toContain(`/images/gift-sports/${key}-editorial.webp`);
      expect(ideaFromRef(card.id)).toEqual({type:eventType,city:"ahmedabad"});
    }
    expect(sportEventCover("Padel", "/images/gift-sports/badminton.webp")).toBe("/images/gift-sports/padel-editorial.webp");
    expect(sportEventCover("Padel", "https://example.test/upload.webp")).toBe("https://example.test/upload.webp");
  } finally { delete CONFIG.cities.ahmedabad; }
});

test("Discover and the cover picker use the illustrated series while replacing photo covers", () => {
  const type = "Bluff & Deal";
  const defaultCover = "/images/template-covers/bluff-and-deal/2.webp";
  const choices = eventCoverChoices(type, "games", "ahmedabad");
  expect(choices[0].src).toBe(defaultCover);
  expect(choices).toHaveLength(3);
  expect(discoverPlans("ahmedabad").find(plan => plan.type === type)?.image).toBe(defaultCover);
  expect(eventCoverPath(type, "ahmedabad", "/images/events/Bluff%20%26%20Deal/cover.webp")).toBe(defaultCover);
  expect(eventCoverPath(type, "ahmedabad", "https://example.test/event.webp")).toBe(defaultCover);
  expect(eventCoverPath(type, "ahmedabad", "/images/events/Bluff%20%26%20Deal/IMG_1890.jpg")).toBe(defaultCover);
  expect(eventCoverPath(type, "ahmedabad", "/images/template-covers/bluff-and-deal/1.webp")).toBe(choices[1].src);
});
