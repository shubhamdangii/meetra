import { test, expect } from "@playwright/test";
import { selectPastHighlights, publicArchiveArea } from "../../src/lib/pastHighlights";
import { isSyntheticDirectoryHost, publicDirectoryBio } from "../../src/lib/hostDirectoryContent";

test("Ahmedabad past archive includes genuine listings without photos and excludes other cities", () => {
  const album = { plan_ref: "a", city_slug: "ahmedabad", cover: "event-photo.jpg" };
  const listing = { plan_ref: "b", city_slug: "ahmedabad", cover: "" };
  const other = { plan_ref: "c", city_slug: "jaipur", cover: "" };
  expect(selectPastHighlights([album, listing, listing, other], "ahmedabad")).toEqual({ albums: [album], listings: [listing] });
  expect(selectPastHighlights([album, listing, other], "jaipur")).toEqual({ albums: [], listings: [other] });
});

test("only the explicitly identified synthetic QA host is filtered on staging", () => {
  const bio = "Synthetic staging-only host for manual QA.";
  expect(isSyntheticDirectoryHost("QA Host", bio, true)).toBe(true);
  expect(isSyntheticDirectoryHost("QA Host", bio, false)).toBe(false);
  expect(isSyntheticDirectoryHost("QA Host", "I host board games.", true)).toBe(false);
  expect(isSyntheticDirectoryHost("Real host", bio, true)).toBe(false);
  expect(publicDirectoryBio(" ghgh ")).toBe("");
  expect(publicDirectoryBio("Board games and chai")).toBe("Board games and chai");
});

test("public archive omits only the observed invalid venue placeholder", () => {
  expect(publicArchiveArea(" juygftd ")).toBe("");
  expect(publicArchiveArea("JUYGFTD")).toBe("");
  expect(publicArchiveArea(null)).toBe("");
  expect(publicArchiveArea(" Riverfront ")).toBe("Riverfront");
});
