import { test, expect } from "@playwright/test";
import { resolveBrowsingCity, mayAutoLocate } from "../../src/lib/browsing-city";
const cities = [
  {slug:"ahmedabad",is_live:true}, {slug:"bhilwara",is_live:true},
  {slug:"delhi",is_live:true}, {slug:"paused",is_live:false},
];
test("manual selection overrides profile and GPS after refresh",()=>{
  expect(resolveBrowsingCity(cities,"bhilwara","ahmedabad","ahmedabad")).toBe("bhilwara");
  expect(mayAutoLocate(cities,"bhilwara")).toBe(false);
  expect(resolveBrowsingCity(cities,"delhi","ahmedabad","bhilwara")).toBe("delhi");
});
test("profile fallback and guest fallback",()=>{
  expect(resolveBrowsingCity(cities,null,"ahmedabad","bhilwara")).toBe("ahmedabad");
  expect(resolveBrowsingCity(cities,null,"","bhilwara")).toBe("bhilwara");
  expect(resolveBrowsingCity(cities,null,"","")).toBe("ahmedabad");
});
test("paused or invalid cities never become browsing city",()=>{
  expect(resolveBrowsingCity(cities,"paused","ahmedabad","delhi")).toBe("ahmedabad");
  expect(resolveBrowsingCity(cities,123,"","paused")).toBe("ahmedabad");
  expect(resolveBrowsingCity([], "bhilwara","ahmedabad","delhi")).toBe("");
  expect(mayAutoLocate(cities,"paused")).toBe(true);
});
