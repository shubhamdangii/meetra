import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { TEMPLATES,CATEGORIES } from "../src/lib/data.ts";
import { GIFT_CITY_SLUGS,GIFT_CITY_AREA,GIFT_CITY_ADDRESS,GIFT_SPORTS,GIFT_SPORTS_TEMPLATES,sportCoverOptions } from "../src/lib/gift-sports.ts";
import { TYPE_CONTENT } from "../src/lib/type-content.ts";
const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
const library=read("../src/components/EventLibrary.tsx"), ev=read("../src/components/admin/Events.tsx"), events=read("../src/lib/events.ts");
const M=JSON.parse(read("../src/lib/image-manifest.json"));
const source=library.slice(library.indexOf("function templateDetails"),library.indexOf("function eventCard"));
const blank=ev.slice(ev.indexOf("export const blankEvent"),ev.indexOf("export const eventToForm"));
const map=events.slice(events.indexOf("export const TEMPLATE_TYPE"),events.indexOf("/** Discover:"));
const to24=library.slice(library.indexOf("const to24"),library.indexOf("const pad"));
const citySource=read("../src/lib/template-cities.ts").replace(/^import .*;\n/m,"");
const imgSource=events.split("\n").find(line=>line.startsWith("export const imgSrc ="))+"\n";
// Evaluate the real cover-selection helpers used by EventLibrary, not a mocked image path.
const slugSource=events.split("\n").find(line=>line.startsWith("export const typeSlug ="))+"\n";
const eventTypesSource=events.split("\n").find(line=>line.startsWith("export const EVENT_TYPES"))+"\n";
const typeIndexSource=events.slice(events.indexOf("const eventTypeBySlug"),events.indexOf("export const ideaRef"));
const coverSource=events.slice(events.indexOf("const RUN_COVERS"),events.indexOf("/** Keep default Run Club covers"));
const fn=stripTypeScriptTypes((eventTypesSource+citySource+imgSource+map+slugSource+typeIndexSource+coverSource+blank+to24+source).replaceAll("export const ","const ").replaceAll("export function ","function "),{mode:"strip"});
const cities={ahmedabad:{live:true},gandhinagar:{live:true},jaipur:{live:true},delhi:{live:true},mumbai:{live:false}};
const builder=Function("TEMPLATES","CONFIG","GIFT_CITY_SLUGS","GIFT_CITY_AREA","GIFT_CITY_ADDRESS","GIFT_SPORTS_TEMPLATES","GIFT_SPORTS","TYPE_CONTENT","M","CATEGORIES","sportCoverOptions",`const BASE="";\n`+fn+`
const catOk=c=>CATEGORIES.some(x=>x.id===c)?c:"other";
const typeImages=t=>(M.events[t]??[]).map(f=>"/images/events/"+encodeURIComponent(t)+"/"+encodeURIComponent(f));
const eventImages=k=>typeImages(TEMPLATE_TYPE[k]);
return {exampleCards,giftSportsCards,typeCards,normalizeRetiredTemplateCover};`);
const make=(manifest=M)=>builder(TEMPLATES,{cities,defaultCity:"ahmedabad"},GIFT_CITY_SLUGS,GIFT_CITY_AREA,GIFT_CITY_ADDRESS,GIFT_SPORTS_TEMPLATES,GIFT_SPORTS,TYPE_CONTENT,manifest,CATEGORIES,sportCoverOptions);
test("eight venue-dependent sports are restricted to GIFT city slugs",()=>{
 const {giftSportsCards}=make(), cards=giftSportsCards(null,new Set());
 assert.equal(cards.length,8);assert.equal(new Set(cards.map(c=>c.id)).size,8);
 for(const card of cards){assert.deepEqual(card.variants.map(v=>v.city),["ahmedabad","gandhinagar"]); for(const {city,form:f} of card.variants){assert.equal(f.area,GIFT_CITY_SLUGS.includes(city)?GIFT_CITY_AREA:"");assert.equal(f.address,"");assert.equal(f.price,"0");assert.equal(f.price_type,"free");assert.ok(f.blurb&&f.steps&&f.tags);}}
 assert.equal(giftSportsCards("delhi",new Set()).length,0);assert.equal(giftSportsCards("jaipur",new Set()).length,0);assert.equal(giftSportsCards("mumbai",new Set()).length,0);
});
test("named landmarks remain tied to original city and generic plans can be selected everywhere",()=>{
 const {exampleCards}=make(), cards=exampleCards(null,new Set());
 const nahar=cards.find(c=>c.title.includes("Nahargarh"));assert.deepEqual(nahar.variants.map(v=>v.city),["jaipur"]);assert.equal(nahar.limitedCities,true);
 const pol=cards.find(c=>c.title.includes("Pol Heritage"));assert.deepEqual(pol.variants.map(v=>v.city),["ahmedabad"]);assert.equal(pol.limitedCities,true);
 const dinner=cards.find(c=>c.id==="t:introverts-dinner");assert.equal(dinner.variants.length,4);assert.equal(dinner.variants.find(v=>v.city==="gandhinagar").area,"");
 assert.ok(!exampleCards("delhi",new Set()).some(c=>c.limitedCities));
 assert.match(library,/add\.card\.limitedCities && !add\.card\.variants\?\.some/);
 assert.match(library,/!templateIsAvailable\(add\.card\.form\?\.event_type/);
});
test("all event types in the content catalogue now have individual content",()=>{
 const {typeCards}=make(),cards=typeCards(null,new Set());const names=Object.keys(TYPE_CONTENT).sort();
 assert.equal(names.length,52);
 assert.deepEqual(cards.map(c=>c.title).sort(),names);
 for(const c of cards){assert.ok(c.form.blurb.length>20);assert.ok(c.form.steps.split("\n").length>=3);assert.ok(c.form.tags);assert.deepEqual(c.variants.map(v=>v.city),c.title==="Heritage Walk"?["ahmedabad"]:c.title==="Salsa Social"?["ahmedabad","jaipur"]:["ahmedabad","gandhinagar","jaipur","delhi"]);assert.equal(c.form.area,"");}
 assert.equal(new Set(cards.map(c=>c.form.blurb)).size,names.length);
 assert.equal(cards.find(c=>c.title==="Rage Room").form.other,"Recreation");
});
test("dated event photo folders never become reusable templates",()=>{
 const manifest={...M,events:{...M.events,"example-event-city-20300101":["photo.webp"]}};
 const cards=make(manifest).typeCards(null,new Set());
 assert.ok(!cards.some(c=>c.title==="example-event-city-20300101"));
 assert.deepEqual(cards.map(c=>c.title).sort(),Object.keys(TYPE_CONTENT).sort());
});
test("one distinct editorial WebP cover per sport",()=>{
 assert.equal(new Set(GIFT_SPORTS_TEMPLATES.map(t=>t.image)).size,8);
 for(const t of GIFT_SPORTS_TEMPLATES){const covers=sportCoverOptions(t.eventType);assert.equal(covers.length,1);assert.equal(covers[0].src,t.image);assert.match(t.image,/-editorial\.webp$/);
 for(const {src} of covers){const b=fs.readFileSync(new URL("../public"+src,import.meta.url));assert.equal(b.toString("ascii",8,12),"WEBP");}}
});
test("hidden sport keys preserved",()=>assert.equal(make().giftSportsCards(null,new Set(["gift-sports-padel"])).find(c=>c.templateKey==="gift-sports-padel").active,false));

test("every template defaults to zero booking fee in every city",()=>{
 const {exampleCards,typeCards,giftSportsCards}=make();
 const cards=[...exampleCards(null,new Set()),...typeCards(null,new Set()),...giftSportsCards(null,new Set())];
 assert.ok(cards.length>=81);
 for(const card of cards)for(const {form} of card.variants){assert.equal(form.price,"0",card.title);assert.equal(form.price_type,"free",card.title);assert.equal(form.seats,String(GIFT_SPORTS_TEMPLATES.find(t=>t.key===card.templateKey)?.seats??8),card.title);assert.equal(form.starts,"");assert.equal(form.ends,"");assert.ok(form.image_url,card.title);assert.ok(form.blurb.length>=20,card.title);assert.ok(form.steps.trim(),card.title);assert.match(form.blurb,/separate/i,card.title);}
});

// Exercise actual form logic independent of React and database.
const formSource=ev.slice(ev.indexOf("export const blankEvent"),ev.indexOf("/** Who can come"));
const formFns=Function("CONFIG","toLocalInput","fromLocalInput","istMs","isMapsUrl","normalizeRetiredTemplateCover",stripTypeScriptTypes(formSource.replaceAll("export const ","const ").replaceAll("export function ","function "),{mode:"strip"})+"\nreturn {blankEvent,formToPayload,validateEvent,defaultBookingClose};")({defaultCity:"ahmedabad"},v=>v??"",v=>v?new Date(v+":00+05:30").toISOString():"",v=>v?Date.parse(v+":00+05:30"):NaN,v=>v.startsWith("https://maps.app.goo.gl/"),make().normalizeRetiredTemplateCover);
test("manual schedule, capacity and new deadline defaults",()=>{
 const {blankEvent,formToPayload,validateEvent}=formFns;
 const f={...blankEvent(),title:"Test sports",area:"Gift City",address:"Court address",starts:"2030-01-01T18:00",ends:"2030-01-01T20:00",blurb:"Meet the group and play friendly games.",steps:"Meet\\nPlay",image_url:"/images/sport.webp"};
 assert.equal(validateEvent(f,{publish:true}),null);
 assert.equal(formToPayload(f).booking_closes_at,"2030-01-01T14:30:00.000Z");
 assert.equal(formToPayload({...f,price:"200",price_type:"reservation"}).booking_closes_at,"2030-01-01T10:30:00.000Z");
 assert.equal(formToPayload({...f,closes:"2030-01-01T17:00"}).booking_closes_at,"2030-01-01T11:30:00.000Z");
 assert.equal(formToPayload({...f,seats:"37"}).seats,37);
 for(const missing of ["address","image_url","steps","blurb","starts","ends"]) assert.ok(validateEvent({...f,[missing]:""},{publish:true}),missing);
 assert.ok(validateEvent({...f,seats:"3.5"},{publish:true}));
 assert.ok(validateEvent({...f,price:"200",price_type:"reservation",closes:"2030-01-01T19:00"},{publish:true}));
});

const bookingSource=events.slice(events.indexOf("export const startsAt"),events.indexOf("/** The exact spot"));
const bookingFns=Function("hasFreeBooking","isDiscoveryEvent",stripTypeScriptTypes(bookingSource.replaceAll("export const ","const "),{mode:"strip"})+"\nreturn {bookingState,bookingClosesAt};")(e=>e.priceType==="free"||e.price===0,e=>e.key.startsWith("x"));
test("free events remain bookable during event, paid and old events keep their stored cutoff",()=>{
 const {bookingState,bookingClosesAt}=bookingFns;
 const e={key:"x1",priceType:"free",price:0,startInstant:"2030-01-01T12:00:00Z",endInstant:"2030-01-01T14:00:00Z"};
 assert.equal(bookingState(e,Date.parse("2030-01-01T13:59:59Z")),"open");
 assert.equal(bookingState(e,Date.parse(e.endInstant)),"ended");
 const paid={...e,priceType:"reservation",price:100};
 assert.equal(bookingClosesAt(paid).toISOString(),"2030-01-01T10:00:00.000Z");
 assert.equal(bookingState(paid,Date.parse("2030-01-01T10:00:00Z")),"closed");
 assert.equal(bookingState({...e,bookingClosesAt:new Date("2030-01-01T11:00:00Z")},Date.parse("2030-01-01T11:00:00Z")),"closed");
});
