import { expect, test } from "@playwright/test";
import { validateEvent, blankEvent } from "../../src/components/admin/Events";

// BUG-6: Reschedule with the date cleared sent "T20:00" as the start; the check let it through and the page crashed
// with "RangeError: Invalid time value". An empty or broken date must give a clear message instead.
test("BUG-6 · an event with no date gets a message, not a crash", () => {
  const f = { ...blankEvent("ahmedabad"), title: "Introverts' Dinner", area: "Prahlad Nagar" };
  for (const starts of ["T20:00", "", "not-a-date"]) {
    expect(validateEvent({ ...f, starts, ends: "2030-01-01T22:00" }), starts).toBe("Start date and time are required.");
  }
  expect(validateEvent({ ...f, starts: "2030-01-01T20:00", ends: "T22:00" })).toBe("End date and time are required.");
  // a real date (with or without seconds) is never refused as "no date"
  for (const [starts, ends] of [["2030-01-01T20:00", "2030-01-01T22:00"], ["2030-01-01T20:00:00", "2030-01-01T22:00:00"]]) {
    expect(validateEvent({ ...f, starts, ends }) ?? "").not.toMatch(/date and time are required/);
  }
});

// ist(m) = the form's datetime-local text (India time) m minutes from now.
const ist = (m: number) => new Date(Date.now() + m * 6e4 + 5.5 * 36e5).toISOString().slice(0, 16);
test("event times · future events validate independently of the fixed booking cutoff", () => {
  const f = { ...blankEvent("ahmedabad"), title: "Sunset chai walk", area: "Riverfront", seats: "10" };
  expect(validateEvent({ ...f, starts: ist(20), ends: ist(140) })).toBeNull();
  expect(validateEvent({ ...f, starts: ist(3000), ends: ist(3100) })).toBeNull();
  expect(validateEvent({ ...f, starts: ist(-5), ends: ist(140) })).toMatch(/Start time must be in the future/);
  const saved = { ...f, starts: ist(60), ends: ist(140), closes: ist(-30) };
  expect(validateEvent({ ...saved, area: "New area" }, { original: saved })).toBeNull();
});
