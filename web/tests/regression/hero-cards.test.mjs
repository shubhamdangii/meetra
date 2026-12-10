import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { selectHeroCards } from "../../src/lib/heroCards.ts";
const previews=["Boards & Chai","Acoustic Jam","Pottery & Chai","Run & Coffee","Street Food Walk","Book Swap","Cake Painting","Heritage Walk","Karaoke Chaos","Supper Club"];
const manifest=JSON.parse(await readFile(new URL("../../src/lib/image-manifest.json",import.meta.url),"utf8"));
for(const type of previews) assert.ok(manifest.events[type]?.includes("cover.webp"),type);
const choose=(events,seed="delhi:2026-12-11")=>selectHeroCards(events,previews,seed,e=>e.id,p=>p,e=>e.type);
for(let n=0;n<=15;n++){
  const events=Array.from({length:n},(_,i)=>({id:"event-"+i,type:previews[i%previews.length]}));
  const cards=choose(events);
  assert.equal(cards.length,4);
  assert.equal(cards.filter(c=>c.kind==="event").length,Math.min(n,4));
  assert.equal(cards.filter(c=>c.kind==="soon").length,Math.max(0,4-n));
  assert.deepEqual(cards,choose(events),"stable for a city/date");
  assert.equal(new Set(cards.map(c=>c.kind==="event"?c.item.id:c.item)).size,4);
  assert.ok(cards.filter(c=>c.kind==="event").every(c=>events.includes(c.item)));
}
const events=Array.from({length:10},(_,i)=>({id:"event-"+i,type:previews[i]}));
assert.notDeepEqual(choose(events,"delhi:2026-12-11"),choose(events,"mumbai:2026-12-11"));
assert.equal(choose([{id:"same",type:"Boards & Chai"},{id:"same",type:"Boards & Chai"}]).filter(c=>c.kind==="event").length,1);
assert.ok(choose([]).every(c=>c.kind==="soon"));
console.log("PASS four distinct real/preview hero cards for 0–15 local events; stable random selection; validated cover manifest");
