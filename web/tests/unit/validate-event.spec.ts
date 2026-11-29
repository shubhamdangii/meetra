import { expect, test } from "@playwright/test";
import { validateEvent, blankEvent } from "../../src/components/admin/Events";

// BUG-6: Reschedule with the date cleared sent "T20:00" as the start; the check let it through and the page crashed
// with "RangeError: Invalid time value". An empty or broken date must give a clear message instead.
test("BUG-6 · an event with no date gets a message, not a crash", () => {
  const f = { ...blankEvent("ahmedabad"), title: "Introverts' Dinner", area: "Prahlad Nagar" };
  for (const starts of ["T20:00", "", "not-a-date"]) {
    expect(validateEvent({ ...f, starts, ends: "2030-01-01T22:00" }), starts).toBe("Start date aur time chuniye.");
  }
  expect(validateEvent({ ...f, starts: "2030-01-01T20:00", ends: "T22:00" })).toBe("End date aur time chuniye.");
  // a real date (with or without seconds) is never refused as "no date"
  for (const [starts, ends] of [["2030-01-01T20:00", "2030-01-01T22:00"], ["2030-01-01T20:00:00", "2030-01-01T22:00:00"]]) {
    expect(validateEvent({ ...f, starts, ends }) ?? "").not.toMatch(/date aur time chuniye/);
  }
});
