import { test, expect } from "@playwright/test";
import { hostApplicationCityScope, visibleApplicationFacts, cityInterestView, type ApplicationFact } from "../../src/lib/city-admin-presentation";

test("single assigned city is automatic and does not expose a redundant selector", () => {
  const scope = hostApplicationCityScope(false, ["ahmedabad"], ["ahmedabad", "jaipur"], "all");
  expect(scope.showSelector).toBe(false);
  expect(scope.effectiveCity).toBe("ahmedabad");
  expect(scope.matches("ahmedabad")).toBe(true);
  expect(scope.matches("jaipur")).toBe(false);
});
test("multi-city selection is limited to assigned cities and rejects stale selections", () => {
  const assigned = ["ahmedabad", "gandhinagar", "ahmedabad"];
  const scope = hostApplicationCityScope(false, assigned, ["jaipur"], "all");
  expect(scope.showSelector).toBe(true);
  expect(scope.options).toEqual(["ahmedabad", "gandhinagar"]);
  expect(scope.matches("jaipur")).toBe(false);
  const selected = hostApplicationCityScope(false, assigned, [], "gandhinagar");
  expect(selected.matches("ahmedabad")).toBe(false);
  expect(selected.matches("gandhinagar")).toBe(true);
  const stale = hostApplicationCityScope(false, assigned, [], "jaipur");
  expect(stale.effectiveCity).toBe("all");
  expect(stale.matches("jaipur")).toBe(false);
});
test("no city assignments cannot display cached application rows", () => {
  const scope = hostApplicationCityScope(false, [], ["jaipur"], "jaipur");
  expect(scope.showSelector).toBe(false);
  expect(scope.matches("jaipur")).toBe(false);
});
test("empty application fields are removed while supplied legacy values and zero survive", () => {
  const facts: ApplicationFact[] = [["Applied", "18 Dec"], ["Plan", null], ["Pitch", " "], ["Availability", undefined], ["Group size", 0], ["Experience", "Organized meetups"]];
  expect(visibleApplicationFacts(facts, false)).toEqual([facts[0], facts[4], facts[5]]);
  expect(visibleApplicationFacts(facts, true)).toEqual(facts);
});
test("city ideas show only idea-specific search while event demand keeps event controls", () => {
  expect(cityInterestView(true, "ideas")).toEqual({showEventControls:false,showEventMetrics:false,searchPlaceholder:"Search ideas…"});
  expect(cityInterestView(true, "plans")).toEqual({showEventControls:true,showEventMetrics:true,searchPlaceholder:"Plan or area…"});
});
test("shared main-admin presentation is unchanged", () => {
  const scope = hostApplicationCityScope(true, [], ["ahmedabad", "jaipur"], "all");
  expect(scope.showSelector).toBe(true);
  expect(scope.options).toEqual(["ahmedabad", "jaipur"]);
  expect(scope.matches("jaipur")).toBe(true);
  expect(cityInterestView(false, "ideas")).toEqual(cityInterestView(false, "plans"));
});
