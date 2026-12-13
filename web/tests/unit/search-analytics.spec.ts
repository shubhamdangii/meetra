import { test, expect } from "@playwright/test";
import { clsWindow, searchReferral } from "../../src/lib/search-analytics";
import { analyticsPageGroup } from "../../src/lib/site-analytics-routes";
test("classifies only known search or AI hosts, never query text or spoofed suffixes", () => {
  expect(searchReferral("https://chatgpt.com/?q=secret")).toBe("referral_ai");
  expect(searchReferral("https://gemini.google.com/")).toBe("referral_ai");
  expect(searchReferral("https://www.google.co.in/search?q=private")).toBe("referral_search");
  expect(searchReferral("https://chatgpt.com.attacker.invalid/")).toBeNull();
  expect(searchReferral("https://minglos.in/")).toBeNull();
  expect(searchReferral("")).toBeNull();
});
test("CLS uses session windows, excludes user-initiated movement", () => {
  expect(clsWindow([{startTime:10,value:0.1,hadRecentInput:false},{startTime:500,value:0.1,hadRecentInput:false},{startTime:1510,value:0.15,hadRecentInput:false},{startTime:1600,value:5,hadRecentInput:true}])).toBeCloseTo(0.2);
  expect(clsWindow([])).toBe(0);
});
test("city and guide visits map to coarse explore group", () => {
  expect(analyticsPageGroup("/meetups/ahmedabad/weekend/")).toBe("explore");
  expect(analyticsPageGroup("/guides/first-solo-meetup/")).toBe("explore");
  expect(analyticsPageGroup("/admin/")).toBeNull();
});
