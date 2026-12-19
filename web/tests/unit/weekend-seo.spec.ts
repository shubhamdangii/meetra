import { test, expect } from "@playwright/test";
import { cityWeekendGroup, cityBrowseGroups, upcomingWeekendWindow } from "../../src/lib/city-seo";
test("weekend range is IST and empty weekend stays out of discovery",()=>{
 const now=Date.parse("2026-12-18T18:00:00Z");
 const w=upcomingWeekendWindow(now);
 expect(new Date(w.from).toISOString()).toBe("2026-12-18T18:30:00.000Z");
 expect(new Date(w.to).toISOString()).toBe("2026-12-20T18:30:00.000Z");
 const e=(start:string,end:string)=>({start,end,category:"games"});
 const weekend=e("2026-12-19T04:00:00Z","2026-12-19T06:00:00Z");
 const monday=e("2026-12-20T18:30:00Z","2026-12-20T20:00:00Z");
 expect(cityWeekendGroup([weekend,monday],now).events).toEqual([weekend]);
 expect(cityBrowseGroups([monday],now).some(g=>g.slug==="weekend")).toBe(false);
 expect(cityWeekendGroup([weekend],Date.parse("2026-12-19T07:00:00Z")).events).toEqual([]);
 expect(cityWeekendGroup([],now).events).toEqual([]);
});
