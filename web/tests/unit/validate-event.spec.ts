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

// No 4-hour rule: an event can start minutes from now and bookings may close any time up to the start.
// ist(m) = the form's datetime-local text (India time) m minutes from now.
const ist = (m: number) => new Date(Date.now() + m * 6e4 + 5.5 * 36e5).toISOString().slice(0, 16);
test("event times · minutes-away events and any close time up to the start", () => {
  const f = { ...blankEvent("ahmedabad"), title: "Sunset chai walk", area: "Riverfront", seats: "10" };
  expect(validateEvent({ ...f, starts: ist(20), ends: ist(140) })).toBeNull();                    // 20 minutes away, no close time
  expect(validateEvent({ ...f, starts: ist(20), ends: ist(140), closes: ist(10) })).toBeNull();   // closes 10 minutes before
  const t30 = ist(30);
  expect(validateEvent({ ...f, starts: t30, ends: ist(140), closes: t30 })).toBeNull();          // closes exactly at the start
  expect(validateEvent({ ...f, starts: ist(3000), ends: ist(3100), closes: ist(60) })).toBeNull(); // closes days before
  expect(validateEvent({ ...f, starts: ist(60), ends: ist(140), closes: ist(90) })).toMatch(/shuru hone ke baad nahi/);
  expect(validateEvent({ ...f, starts: ist(60), ends: ist(140), closes: ist(-5) })).toMatch(/beet chuka/);
  expect(validateEvent({ ...f, starts: ist(-5), ends: ist(140) })).toMatch(/Start time beet chuka/);
  // editing: a close time that already passed (and the start) can stay as they are while other details change
  const saved = { ...f, starts: ist(60), ends: ist(140), closes: ist(-30) };
  expect(validateEvent({ ...saved, area: "New area" }, { original: saved })).toBeNull();
  expect(validateEvent({ ...saved, closes: ist(-10) }, { original: saved })).toMatch(/beet chuka/);
  for (const s of [ist(20), ist(60), ist(3000)]) expect(validateEvent({ ...f, starts: s, ends: ist(3200) }) ?? "").not.toMatch(/4 ghante/);
});
