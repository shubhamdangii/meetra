import { test, expect } from "@playwright/test";
import { untilStart, notePeriod } from "../../src/lib/member-time";
test("event countdown expires and handles invalid dates",()=>{
  expect(untilStart(0,0)).toBe("");
  expect(untilStart(NaN,0)).toBe("");
  expect(untilStart(59999,0)).toBe("Starts in under a minute");
  expect(untilStart(9300000,0)).toBe("Starts in 2h 35m");
  expect(untilStart(90000000,0)).toBe("Starts in 1d 1h");
});
test("notification groups change at midnight in India",()=>{
  const now=Date.parse("2026-12-31T18:30:00Z");
  expect(notePeriod("2026-12-31T18:30:00Z",now)).toBe("Today");
  expect(notePeriod("2026-12-31T18:29:59Z",now)).toBe("Yesterday");
  expect(notePeriod("2026-12-30T18:29:59Z",now)).toBe("Earlier");
});
