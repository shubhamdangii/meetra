import { expect, test } from "@playwright/test";
import { isDiscoveryEvent, isExploreEvent, priceLabel, priceShort, type MeetEvent } from "../../src/lib/events";

test("only explicit QA TEST ONLY titles are hidden from discovery", () => {
  for (const title of ["QA TEST ONLY · Android push notification", " qa test only: internal"]) {
    expect(isDiscoveryEvent({ title })).toBe(false);
  }
  for (const title of ["Board Games & Chai", "QA_Test fixture", "QA Testing workshop"]) {
    expect(isDiscoveryEvent({ title })).toBe(true);
  }
});
test("free event pricing describes the booking fee, not the whole experience", () => {
  expect(priceLabel({ priceType: "free" } as MeetEvent)).toBe("booking fee · extras may apply");
  expect(priceLabel({ priceType: "reservation" } as MeetEvent)).toBe("seat reservation");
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
