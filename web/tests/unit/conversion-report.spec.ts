import { test, expect } from "@playwright/test";
import { conversionCityTotals, conversionTotals } from "../../src/lib/conversion-report";
test("city totals isolate unknown and combine sources without inventing a funnel", () => {
 const base={visits:2,signups:1,requests:3,confirmed:1,paid:0};
 const rows=[{city:"delhi",source:"google",...base},{city:"delhi",source:"social",...base},{city:"unknown",source:"direct_unknown",...base}];
 expect(conversionCityTotals(rows)).toEqual([{city:"delhi",source:"all",visits:4,signups:2,requests:6,confirmed:2,paid:0},{city:"unknown",source:"all",...base}]);
 expect(conversionTotals(rows)).toEqual({visits:6,signups:3,requests:9,confirmed:3,paid:0});
 expect(conversionCityTotals([])).toEqual([]);
});
