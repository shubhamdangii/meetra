import { test, expect } from "@playwright/test";
import { discoverPlans } from "../../src/lib/discover-catalog";
import { DISCOVER_TYPES, ideaFromRef } from "../../src/lib/events";
import { CONFIG } from "../../src/lib/config";

test("81 unique reusable ideas in every selected city, including all new sports", () => {
  const cities = ["ahmedabad", "gandhinagar", "jaipur", "bhilwara", "delhi", "mumbai"];
  expect(DISCOVER_TYPES).toHaveLength(81);
  for (const city of cities) {
    const cards = discoverPlans(city);
    expect(cards).toHaveLength(81);
    expect(new Set(cards.map(p => p.id)).size).toBe(81);
    expect(cards.every(p => p.id.endsWith("-" + city) && p.time === "Date to be announced" && !!p.image)).toBeTruthy();
    expect(cards.every(p => !/Nahargarh|Manek Chowk|Sariska|GIFT City/i.test(p.place + p.title))).toBeTruthy();
    expect(cards.map(p => p.type)).toEqual([...DISCOVER_TYPES].sort((a,b)=>a.localeCompare(b)));
  }
  expect(discoverPlans("")).toEqual([]);
  expect(discoverPlans("all")).toEqual([]);
});

test("sports refs have the same parser used by Admin Interest", () => {
  CONFIG.cities.delhi = {name:"Delhi",tag:"Delhi",live:true};
  try {
    for (const type of ["Pickleball","Turf Cricket","Badminton","Padel","Tennis","Table Tennis","Turf Football","Basketball"]) {
      const card = discoverPlans("delhi").find(p => p.type === type)!;
      expect(card).toBeTruthy();
      expect(ideaFromRef(card.id)).toEqual({type,city:"delhi"});
    }
  } finally { delete CONFIG.cities.delhi; }
});
