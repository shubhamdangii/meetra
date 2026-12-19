import {test,expect} from "@playwright/test";
import {indiaDate,themes,effective,original,valid} from "../../src/lib/site-themes";
test("theme rollover at midnight IST and manual override",()=>{
 expect(new Set(themes.map(t=>t.name)).size).toBe(12);
 for(let m=1;m<=12;m++){
  const at=Date.UTC(2027,m,1)-330*60000;
  expect(indiaDate(at-1)).toEqual({month:m,year:2027,next:at});
  expect(indiaDate(at).month).toBe(m%12+1);
  expect(effective({...original,mode:"automatic"},m)).toBe(m);
  expect(effective({...original,mode:"manual",month:m},m%12+1)).toBe(m);
  expect(effective(original,m)).toBeNull();
 }
 expect(valid({...original,mode:"manual",month:13})).toBe(false);
});
