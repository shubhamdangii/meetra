import { test } from "node:test";
import assert from "node:assert/strict";
import { selectPastHighlights } from "../src/lib/pastHighlights.ts";

const item = (id, city, title = id, cover = id + ".webp") => ({ plan_ref: id, city_slug: city, title, cover });
const rows = [item("a","jaipur"),item("b","bhilwara"),item("c","ahmedabad"),item("d","bhilwara"),item("e","jaipur"),item("f","bhilwara")];
test("new city uses four actual events, no fabricated data", () => {
  assert.deepEqual(selectPastHighlights(rows,"delhi").map(r=>r.plan_ref), ["a","b","c","d"]);
});
test("local events first with other cities filling the remaining slot", () => {
  assert.deepEqual(selectPastHighlights(rows,"bhilwara").map(r=>r.plan_ref), ["b","d","f","a"]);
});
test("exactly four even with more local options; avoid duplicate titles and covers", () => {
  const more = [item("1","delhi","Music"),item("2","delhi","Music"),item("3","delhi","Games","same"),item("4","delhi","Chai","same"),item("5","delhi","Walk"),item("6","delhi","Art"),item("7","delhi","Dance")];
  assert.deepEqual(selectPastHighlights(more,"delhi").map(r=>r.plan_ref), ["1","3","5","6"]);
});
test("fallback to repeated themes, never repeated events or empty photos", () => {
  const small = [item("1","delhi","Music"),item("2","jaipur","Music"),item("3","jaipur","Music"),item("4","jaipur","Music"),item("5","delhi","No photo",""),item("1","delhi","Music")];
  assert.deepEqual(selectPastHighlights(small,"delhi").map(r=>r.plan_ref), ["1","2","3","4"]);
  assert.deepEqual(selectPastHighlights([],"delhi"), []);
});
