import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GIFT_CITY_SLUGS, GIFT_SPORTS_TEMPLATES } from "../src/lib/gift-sports.ts";
const library = fs.readFileSync(new URL("../src/components/EventLibrary.tsx", import.meta.url), "utf8");
const start = library.indexOf("function giftSportsCards(");
const end = library.indexOf("/** Every event type", start);
const builder = library.slice(start, end).replace("cityFilter: string | null, hidden: Set<string>): Card[]", "cityFilter, hidden)");
const cities = { ahmedabad: { live: true }, gandhinagar: { live: true }, delhi: { live: true } };
const blank = city_slug => ({ city_slug, maps_url: "", host_id: "", closes: "" });
const make = (cities) => Function("CONFIG","GIFT_CITY_SLUGS","GIFT_SPORTS_TEMPLATES","blankEvent","BASE",builder+"; return giftSportsCards;")({cities}, GIFT_CITY_SLUGS, GIFT_SPORTS_TEMPLATES, blank, "");
test("eight distinct templates only for Ahmedabad and Gandhinagar", () => {
 const build = make(cities), cards = build(null,new Set());
 assert.equal(cards.length,8);
 assert.equal(new Set(cards.map(x=>x.id)).size,8);
 assert.deepEqual(cards[0].variants.map(v=>v.city),["ahmedabad","gandhinagar"]);
 for (const city of GIFT_CITY_SLUGS) assert.equal(build(city,new Set()).length,8);
 assert.deepEqual(build("delhi",new Set()),[]);
 assert.deepEqual(make({ahmedabad:{live:false},gandhinagar:{live:true}})(null,new Set())[0].variants.map(v=>v.city),["gandhinagar"]);
});
test("prefills address, price semantics, seats, artwork and one-off event fields", () => {
 for(const card of make(cities)(null,new Set())){
  assert.equal(card.kind,"example"); assert.equal(card.limitedCities,true);
  for(const variant of card.variants){
   const f=variant.form; assert.equal(f.area,"GIFT City");assert.equal(f.address,"GIFT City, Gandhinagar, Gujarat");
   assert.equal(f.price_type,"free");assert.equal(f.price,"0");assert.ok(+f.seats>=8);assert.ok(f.starts<f.ends);
   assert.equal(f.maps_url,"");assert.equal(f.host_id,"");assert.match(f.blurb,/charges, if any, are separate/);
   const b=fs.readFileSync(new URL("../public"+f.image_url,import.meta.url));assert.equal(b.toString("ascii",8,12),"WEBP");
  }
 }
});
test("template hidden status obeys existing keys",()=>{let build=make(cities), card=build(null,new Set(["gift-sports-padel"])).find(c=>c.templateKey==="gift-sports-padel");assert.equal(card.active,false);});
test("catalog is only included in reusable library and city switch is restricted",()=>{
 assert.match(library,/\.\.\.giftSportsCards\(cf, hiddenKeys\)/);
 assert.match(library,/add\.card\.limitedCities && !GIFT_CITY_SLUGS\.some/);
 assert.match(library,/!add\.card\.limitedCities \|\| GIFT_CITY_SLUGS\.some/);
});
