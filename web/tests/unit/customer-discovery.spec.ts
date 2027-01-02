import { expect, test } from "@playwright/test";
import { isDiscoveryEvent, isExploreEvent, priceLabel, priceShort, hasFreeBooking, bookingPriceText, bookingPriceLabel, priceOk, type MeetEvent } from "../../src/lib/events";

test("QA/test titles and sample templates are hidden from discovery", () => {
  for (const title of ["QA TEST ONLY · Android push notification", " qa test only: internal", "QA Testing workshop", "DEMO meetup", "Bhilwara QA — Android test", "Staging audit 1797178216068 hostless", "STAGING FOUR ROLE TEST A", "  staging audit paid", "Staging practice · Staging Host 2", "STAGING PRACTICE · Board Games", "Staging practice · Staging Host 3"]) {
    expect(isDiscoveryEvent({ title, key: "x123" })).toBe(false);
  }
  for (const title of ["Board Games & Chai", "QA_Test fixture", "The Staging Audit Workshop", "Staging a Play", "Staging a practice play"]) {
    expect(isDiscoveryEvent({ title, key: "x123" })).toBe(true);
  }
  expect(isDiscoveryEvent({ title: "Board Games", key: "template" })).toBe(false);
});
test("free event pricing describes the booking fee, not the whole experience", () => {
  expect(priceLabel({ priceType: "free" } as MeetEvent)).toBe("booking fee · extras may apply");
  expect(priceLabel({ priceType: "reservation" } as MeetEvent)).toBe("booking fee");
});

test("free booking price is zero rather than implying all activity costs are included", () => {
  expect(priceShort({ priceType: "free", price: 0 } as MeetEvent)).toBe("₹0");
});
test("Explore excludes completed events at the exact end but retains ongoing events", () => {
  const end = Date.parse("2026-12-09T12:00:00Z");
  const event = { endInstant: new Date(end).toISOString() } as MeetEvent;
  expect(isExploreEvent(event, end - 1)).toBe(true);
  expect(isExploreEvent(event, end)).toBe(false);
  expect(isExploreEvent(event, end + 1)).toBe(false);
});

test("zero booking fee is highlighted consistently without claiming extras are free", () => {
  for (const priceType of ["free", "reservation", "per person", "estimate"] as const) {
    const event = { priceType, price: 0 } as MeetEvent;
    expect(hasFreeBooking(event)).toBe(true);
    expect(bookingPriceText(event)).toBe("Free booking");
    expect(bookingPriceLabel(event)).toBe("Venue expenses may apply");
    expect(priceOk(event, "free")).toBe(true);
  }
  const paid = { priceType: "per person", price: 199 } as MeetEvent;
  expect(hasFreeBooking(paid)).toBe(false);
  expect(bookingPriceText(paid)).toBe("₹199");
  expect(bookingPriceLabel(paid)).toBe("per person · Pay after approval");
  expect(priceOk(paid, "free")).toBe(false);
});
