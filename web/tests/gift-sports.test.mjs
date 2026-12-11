import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { TEMPLATES,CATEGORIES } from "../src/lib/data.ts";
import { GIFT_CITY_SLUGS,GIFT_CITY_AREA,GIFT_CITY_ADDRESS,GIFT_SPORTS_TEMPLATES,sportCoverOptions } from "../src/lib/gift-sports.ts";
import { TYPE_CONTENT } from "../src/lib/type-content.ts";
const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
const library=read("../src/components/EventLibrary.tsx"), ev=read("../src/components/admin/Events.tsx"), events=read("../src/lib/events.ts");
const M=JSON.parse(read("../src/lib/image-manifest.json"));
const source=library.slice(library.indexOf("function exampleCards"),library.indexOf("function eventCard"));
const blank=ev.slice(ev.indexOf("export const blankEvent"),ev.indexOf("export const eventToForm"));
const map=events.slice(events.indexOf("export const TEMPLATE_TYPE"),events.indexOf("/** Discover:"));
const to24=library.slice(library.indexOf("const to24"),library.indexOf("const pad"));
const fn=stripTypeScriptTypes((map+blank+to24+source).replaceAll("export const ","const "),{mode:"transform"});
const cities={ahmedabad:{live:true},gandhinagar:{live:true},jaipur:{live:true},delhi:{live:true},mumbai:{live:false}};
const builder=Function("TEMPLATES","CONFIG","GIFT_CITY_SLUGS","GIFT_CITY_AREA","GIFT_CITY_ADDRESS","GIFT_SPORTS_TEMPLATES","TYPE_CONTENT","M","CATEGORIES",fn+`
const BASE="", EVENT_TYPES=Object.keys(M.events);
const catOk=c=>CATEGORIES.some(x=>x.id===c)?c:"other";
const typeImages=t=>(M.events[t]??[]).map(f=>"/images/events/"+encodeURIComponent(t)+"/"+encodeURIComponent(f));
const eventImages=k=>typeImages(TEMPLATE_TYPE[k]);
return {exampleCards,giftSportsCards,typeCards};`);
const make=()=>builder(TEMPLATES,{cities,defaultCity:"ahmedabad"},GIFT_CITY_SLUGS,GIFT_CITY_AREA,GIFT_CITY_ADDRESS,GIFT_SPORTS_TEMPLATES,TYPE_CONTENT,M,CATEGORIES);
test("eight sports work in every live city, GIFT address stays local",()=>{
 const {giftSportsCards}=make(), cards=giftSportsCards(null,new Set());
 assert.equal(cards.length,8);assert.equal(new Set(cards.map(c=>c.id)).size,8);
 for(const card of cards){assert.deepEqual(card.variants.map(v=>v.city),["ahmedabad","gandhinagar","jaipur","delhi"]); for(const {city,form:f} of card.variants){assert.equal(f.area,GIFT_CITY_SLUGS.includes(city)?GIFT_CITY_AREA:"");assert.equal(f.address,GIFT_CITY_SLUGS.includes(city)?GIFT_CITY_ADDRESS:"");assert.equal(f.price,"0");assert.equal(f.price_type,"free");assert.ok(f.blurb&&f.steps&&f.tags);}}
 assert.equal(giftSportsCards("delhi",new Set()).length,8);assert.equal(giftSportsCards("mumbai",new Set()).length,0);
});
test("named landmarks remain tied to original city and generic plans can be selected everywhere",()=>{
 const {exampleCards}=make(), cards=exampleCards(null,new Set());
 const nahar=cards.find(c=>c.title.includes("Nahargarh"));assert.deepEqual(nahar.variants.map(v=>v.city),["jaipur"]);assert.equal(nahar.limitedCities,true);
 const pol=cards.find(c=>c.title.includes("Pol Heritage"));assert.deepEqual(pol.variants.map(v=>v.city),["ahmedabad"]);assert.equal(pol.limitedCities,true);
 const dinner=cards.find(c=>c.id==="t:introverts-dinner");assert.equal(dinner.variants.length,4);assert.equal(dinner.variants.find(v=>v.city==="gandhinagar").area,"");
 assert.ok(!exampleCards("delhi",new Set()).some(c=>c.limitedCities));
 assert.match(library,/add\.card\.limitedCities && !add\.card\.variants\?\.some/);
});
test("all 51 former empty event types now have individual content",()=>{
 const {typeCards}=make(),cards=typeCards(null,new Set());assert.equal(cards.length,51);
 for(const c of cards){assert.ok(c.form.blurb.length>20);assert.ok(c.form.steps.split("\n").length>=3);assert.ok(c.form.tags);assert.equal(c.variants.length,4);assert.equal(c.form.area,"");}
 assert.equal(new Set(cards.map(c=>c.form.blurb)).size,51);
 assert.equal(cards.find(c=>c.title==="Rage Room").form.other,"Recreation");
});
test("eight cover choices per sport, distinct WebP images",()=>{
 for(const t of GIFT_SPORTS_TEMPLATES){const covers=sportCoverOptions(t.eventType);assert.equal(covers.length,8);assert.equal(new Set(covers.map(c=>c.src)).size,8);
 for(const {src} of covers){const b=fs.readFileSync(new URL("../public"+src,import.meta.url));assert.equal(b.toString("ascii",8,12),"WEBP");}}
});
test("hidden sport keys preserved",()=>assert.equal(make().giftSportsCards(null,new Set(["gift-sports-padel"])).find(c=>c.templateKey==="gift-sports-padel").active,false));

test("every template defaults to zero booking fee in every city",()=>{
 const {exampleCards,typeCards,giftSportsCards}=make();
 const cards=[...exampleCards(null,new Set()),...typeCards(null,new Set()),...giftSportsCards(null,new Set())];
 assert.ok(cards.length>=81);
 for(const card of cards)for(const {form} of card.variants){assert.equal(form.price,"0",card.title);assert.equal(form.price_type,"free",card.title);}
});
