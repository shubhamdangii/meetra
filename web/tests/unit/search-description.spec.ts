import { test, expect } from "@playwright/test";
import { compactSearchDescription } from "../../src/lib/search-description";
test("short snippets preserve whitespace-normalized copy", () => {
  expect(compactSearchDescription("  Free   booking ")).toBe("Free booking");
});
test("long descriptions retain date first and finish at a word boundary", () => {
  const date = "Sun, 20 Dec 2026, 9:00 am IST · Ahmedabad · Free booking.";
  const value = compactSearchDescription(date + " " + "Play board games with friends. ".repeat(10));
  expect(value.startsWith(date)).toBe(true);
  expect(value.length).toBeLessThanOrEqual(158);
  expect(value.endsWith("…")).toBe(true);
});
