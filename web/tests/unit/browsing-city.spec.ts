import { test, expect } from "@playwright/test";
import { resolveBrowsingCity, mayAutoLocate, chooseBrowsingCity, matchesBrowsingCity } from "../../src/lib/browsing-city";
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

test("explicit selection saves the city before full homepage navigation",()=>{
  const calls: string[] = [];
  let saved = "bhilwara";
  expect(chooseBrowsingCity(cities,"ahmedabad",slug=>{saved=slug;calls.push("save:"+slug);},()=>{
    calls.push("home:"+saved);
  })).toBe(true);
  expect(calls).toEqual(["save:ahmedabad","home:ahmedabad"]);
  expect(resolveBrowsingCity(cities,saved,"bhilwara","bhilwara")).toBe("ahmedabad");
});
test("invalid and paused cities do not save or navigate",()=>{
  const calls: string[] = [];
  for(const slug of ["paused","unknown",null]){
    expect(chooseBrowsingCity(cities,slug,c=>calls.push(c),()=>calls.push("home"))).toBe(false);
  }
  expect(calls).toEqual([]);
});

test("only the selected city can show an event or collection",()=>{
  expect(matchesBrowsingCity("ahmedabad","bhilwara")).toBe(false);
  expect(matchesBrowsingCity("bhilwara","bhilwara")).toBe(true);
  expect(matchesBrowsingCity("","bhilwara")).toBe(false);
  expect(matchesBrowsingCity("all","bhilwara")).toBe(false);
  expect(matchesBrowsingCity("all","all")).toBe(false);
});

import { crossCityBookingError, CROSS_CITY_MESSAGE, PROFILE_CITY_MESSAGE } from "../../src/lib/cross-city-booking";
test("booking city uses member profile and exact seven-day lead time", () => {
  const now = Date.parse("2026-12-24T12:00:00+05:30"), day = 86400000;
  expect(crossCityBookingError("bhilwara","bhilwara",now+day,now)).toBeNull();
  expect(crossCityBookingError("bhilwara","ahmedabad",now+7*day-1,now)).toBe(CROSS_CITY_MESSAGE);
  expect(crossCityBookingError("bhilwara","ahmedabad",now+7*day,now)).toBeNull();
  expect(crossCityBookingError("bhilwara","ahmedabad",now+8*day,now)).toBeNull();
  expect(crossCityBookingError(null,"ahmedabad",now+8*day,now)).toBe(PROFILE_CITY_MESSAGE);
  expect(crossCityBookingError("bhilwara","ahmedabad",NaN,now)).toBe(CROSS_CITY_MESSAGE);
});
