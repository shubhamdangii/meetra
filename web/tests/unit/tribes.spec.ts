import { test, expect } from "@playwright/test";
import { isSoloEvent, validTribes, tribeScore } from "../../src/lib/tribes";
test("solo-only designation uses the exact admin tag, case insensitive",()=>{
 expect(isSoloEvent({tags:["New","  COME ALONE CLUB  "]})).toBe(true);
 expect(isSoloEvent({tags:["Solo friendly","Come Alone Clubs"]})).toBe(false);
});
test("invalid preferences are discarded and duplicates removed",()=>{
 expect(validTribes(["foodies","foodies","invalid",null,"fitness"])).toEqual(["fitness","foodies"]);
 expect(validTribes(null)).toEqual([]);
});
test("ranking matches selected categories without excluding other plans",()=>{
 expect(tribeScore("food",false,["foodies"])).toBe(1);
 expect(tribeScore("sports",false,["foodies"])).toBe(0);
 expect(tribeScore("sports",true,["new-city"])).toBe(1);
 expect(tribeScore("food",false,[])).toBe(0);
});
