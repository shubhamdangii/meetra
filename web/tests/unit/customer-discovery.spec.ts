import { expect, test } from "@playwright/test";
import { isDiscoveryEvent, priceLabel, type MeetEvent } from "../../src/lib/events";

test("only explicit QA TEST ONLY titles are hidden from discovery", () => {
  for (const title of ["QA TEST ONLY · Android push notification", " qa test only: internal"]) {
    expect(isDiscoveryEvent({ title })).toBe(false);
  }
  for (const title of ["Board Games & Chai", "QA_Test fixture", "QA Testing workshop"]) {
    expect(isDiscoveryEvent({ title })).toBe(true);
  }
});
test("free event pricing describes the booking fee, not the whole experience", () => {
  expect(priceLabel({ priceType: "free" } as MeetEvent)).toBe("no booking fee");
  expect(priceLabel({ priceType: "reservation" } as MeetEvent)).toBe("seat reservation");
});
