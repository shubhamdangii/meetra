import { test, expect } from "@playwright/test";
import { pastCityScope, activePastRows } from "../../src/lib/pastCityScope";

const cities = [
  { slug: "inactive", is_live: false },
  { slug: "ahmedabad", is_live: true },
  { slug: "gandhinagar", is_live: true },
];

test("only active cities appear, and an inactive or stale selection falls back to the first active city", () => {
  for (const picked of ["inactive", "unknown", "all", ""]) {
    const { activeCities, selected } = pastCityScope(cities, picked);
    expect(activeCities.map(city => city.slug)).toEqual(["ahmedabad", "gandhinagar"]);
    expect(selected).toBe("ahmedabad");
  }
  expect(pastCityScope(cities, "gandhinagar").selected).toBe("gandhinagar");
});

test("deactivation falls back safely; all inactive and unloaded catalogues have no selection", () => {
  expect(pastCityScope(cities.map(city => ({ ...city, is_live: city.slug === "gandhinagar" })), "ahmedabad").selected).toBe("gandhinagar");
  expect(pastCityScope(cities.map(city => ({ ...city, is_live: false })), "inactive")).toEqual({ activeCities: [], selected: undefined });
  expect(pastCityScope([], "ahmedabad")).toEqual({ activeCities: [], selected: undefined });
});

test("archive fallback rows cannot display inactive or unknown cities", () => {
  const { activeCities } = pastCityScope(cities, "ahmedabad");
  const rows = [{city_slug:"inactive"}, {city_slug:"ahmedabad"}, {city_slug:"unknown"}, {city_slug:"gandhinagar"}];
  expect(activePastRows(rows, activeCities)).toEqual([rows[1], rows[3]]);
  expect(activePastRows(rows, [])).toEqual([]);
});
