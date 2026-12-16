import { test, expect } from "@playwright/test";
import { groupCityDates, type CityDate } from "../../src/lib/city-seo";
import { bookingPriceText, bookingPriceLabel, type MeetEvent } from "../../src/lib/events";

test("city listings group matching series, sort dates, keep ongoing and exclude expired", () => {
  const now = Date.parse("2026-12-16T06:00:00Z");
  const base: CityDate = { id:"a", name:"Chess meetup", area:"Sargasan", category:"games", path:"/e/a/", dateLabel:"16 Dec", about:"Play chess", price:0, estimated:false, start:"2026-12-16T04:00:00Z",end:"2026-12-16T05:00:00Z" };
  const event=(id:string, start:string,end:string, overrides:Partial<CityDate>={}):CityDate=>({...base,id,path:`/e/${id}/`, start,end,...overrides});
  const groups=groupCityDates([
    event("future","2026-12-17T04:00:00Z","2026-12-17T05:00:00Z"),
    base,
    event("live","2026-12-16T05:00:00Z","2026-12-16T07:00:00Z"),
    event("other-area","2026-12-18T04:00:00Z","2026-12-18T05:00:00Z",{area:"Ahmedabad"}),
    event("paid","2026-12-19T04:00:00Z","2026-12-19T05:00:00Z",{price:99}),
  ],now);
  expect(groups.map(g=>g.map(e=>e.id))).toEqual([["live","future"],["other-area"],["paid"]]);
  expect(groupCityDates(groups.flat(),Date.parse("2026-12-20T00:00:00Z"))).toEqual([]);
});
test("free booking copy has a single primary label, paid prices stay unchanged",()=>{
  const free={price:0,priceType:"free"} as MeetEvent;
  expect(bookingPriceText(free)).toBe("Free booking");
  expect(bookingPriceLabel(free)).toBe("Venue expenses may apply");
  expect(bookingPriceText({...free,price:99,priceType:"reservation"})).toBe("₹99");
});
