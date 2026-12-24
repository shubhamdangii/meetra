import { test } from "node:test";
import assert from "node:assert/strict";
import { selectPastHighlights } from "../src/lib/pastHighlights.ts";

const item = (id, city, cover = id + ".webp") => ({ plan_ref: id, city_slug: city, cover });

test("only selected city events show, even when another city has more photos", () => {
  const rows = [item("a", "ahmedabad"), item("b", "bhilwara"), item("j", "jaipur")];
  assert.deepEqual(selectPastHighlights(rows, "ahmedabad"), { albums: [rows[0]], listings: [] });
  assert.deepEqual(selectPastHighlights(rows, "delhi"), { albums: [], listings: [] });
});

test("older local albums and entries without photos remain available", () => {
  const albums = Array.from({ length: 6 }, (_, index) => item(String(index), "bhilwara"));
  const listing = item("no-photo", "bhilwara", "");
  assert.deepEqual(selectPastHighlights([listing, ...albums, albums[0]], "bhilwara"), { albums, listings: [listing] });
});

test("Ahmedabad archive excludes photo-less listings without mutating other cities", () => {
  const album = item("x982", "ahmedabad");
  const noPhoto = item("placeholder", "ahmedabad", "");
  const other = item("other", "jaipur", "");
  assert.deepEqual(selectPastHighlights([noPhoto, album, other], "ahmedabad"), { albums: [album], listings: [] });
  assert.deepEqual(selectPastHighlights([noPhoto, album, other], "jaipur"), { albums: [], listings: [other] });
});
