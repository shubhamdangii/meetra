import { test, expect } from "@playwright/test";
import { canPrepareListing, listingBlockers, editorialListingDraft, marketplaceDraft, type ListingEvent } from "../../src/lib/marketplace-draft";
const now = Date.parse("2026-12-18T06:00:00Z");
const event: ListingEvent = { name: "Board Games & Chai", city: "Ahmedabad/Gandhinagar", category: "games", date: "2026-12-19T12:00:00Z", end: "2026-12-19T14:00:00Z", bookingCloses: "2026-12-19T11:00:00Z", description: "Play board games with new people.", price: 0, priceType: "free", seats: 20, confirmed: 4, pending: 2, waitlisted: 1, ref: "demo", active: true };
const venue = { venue_name: "Example Cafe", street_address: "Public street", locality: "Ahmedabad", region: "Gujarat", postal_code: "380001" };
const path = "/e/board-games-demo/";
test("marketplace drafts are platform-specific and contain no private data or shared seat allocation", () => {
  const district = marketplaceDraft(event, venue, "https://minglos.in", path, "district", now);
  const bms = marketplaceDraft(event, venue, "https://minglos.in", path, "bookmyshow", now);
  expect(district).toContain("District — DRAFT ONLY");
  expect(bms).toContain("BookMyShow — DRAFT ONLY");
  expect(district).toContain("Games / social experiences");
  expect(district).toContain("₹0 booking fee");
  expect(district).toContain("0 available for external sale");
  expect(district).not.toContain("confirmed: 4");
  expect(district).toContain("utm_source=district");
  expect(bms).toContain("utm_source=bookmyshow");
  expect(district).toContain("https://minglos.in/e/board-games-demo/share.jpg");
});
test("hidden, legacy, malformed, past and closed events cannot generate drafts", () => {
  expect(canPrepareListing({...event, active:false}, path, now)).toBe(false);
  expect(canPrepareListing(event, "/event/?id=x1", now)).toBe(false);
  expect(canPrepareListing(event, "//evil.test/e/x/", now)).toBe(false);
  expect(canPrepareListing({...event, date:"invalid"}, path, now)).toBe(false);
  expect(canPrepareListing({...event, bookingCloses:"2026-12-18T05:00:00Z"}, path, now)).toBe(false);
  expect(marketplaceDraft(event, venue, "https://minglos.in", path, "district", Date.parse(event.end))).toBeNull();
});
test("estimate is not a ticket price and a custom category stays honest", () => {
  const draft = marketplaceDraft({...event, name:"Chess in Ahmedabad/Gandhinagar", category:"other", categoryOther:"Chess", price:299, priceType:"estimate"}, venue, "https://minglos.in", path, "district", now);
  expect(draft).toContain("Chess (select the closest available");
  expect(draft).toContain("Estimated spend ₹299 — not a confirmed ticket price");
  expect(draft).not.toContain("Chess in Ahmedabad/Gandhinagar · Ahmedabad/Gandhinagar");
});

test("readiness explains unmet requirements and editorial draft contains only public details", () => {
  expect(listingBlockers(event,path,now)).toEqual([]);
  expect(listingBlockers({...event,active:false},path,now)).toContain("Publish and activate the event.");
  expect(editorialListingDraft({...event,active:false},venue,"https://minglos.in",path,now)).toBeNull();
  const draft=editorialListingDraft(event,venue,"https://minglos.in",path,now);
  expect(draft).toContain("https://minglos.in/e/board-games-demo/");
  expect(draft).toContain("Local events calendar consideration");
  expect(draft).not.toContain("Public street");
  expect(draft).not.toContain("confirmed: 4");
});
