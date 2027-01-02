import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const generator = fileURLToPath(new URL("../scripts/game-covers.mjs", import.meta.url));

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "game-cover-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const out = path.join(root, "public/images/games");
  await fs.mkdir(path.join(root, "src/lib"), { recursive: true });
  await fs.mkdir(path.join(out, "thumbnails"), { recursive: true });
  await fs.writeFile(path.join(root, "src/lib/games.ts"), 'export const games = [{ id: "mafia", name: "Mafia", color: "#FF0000", emoji: "🎭" }];');
  await fs.writeFile(path.join(root, "src/lib/extra-games.ts"), 'export const games = [{ id: "housie", name: "Housie" }];');
  for (const [id, width, height] of [["mafia",508,508],["housie",750,500]]) {
    await sharp({create:{width,height,channels:3,background:"#ff2222"}}).webp().toFile(path.join(out,id+".webp"));
  }
  await fs.writeFile(path.join(out,"mafia.svg"),"<svg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/>");
  await fs.writeFile(path.join(out,"thumbnails","retired-144.webp"),"stale");
  return {root,out};
}

test("game thumbnails use original WebP only and remove obsolete generated art", async t => {
  const {root,out}=await fixture(t);
  const before = await fs.readFile(path.join(out,"mafia.webp"));
  const r=spawnSync(process.execPath,[generator],{cwd:root,encoding:"utf8"});
  assert.equal(r.status,0,r.stderr);
  assert.ok(before.equals(await fs.readFile(path.join(out,"mafia.webp"))));
  assert.deepEqual((await fs.readdir(out)).sort(),["housie.webp","mafia.webp","thumbnails"]);
  assert.deepEqual((await fs.readdir(path.join(out,"thumbnails"))).sort(),["housie-144.webp","housie-360.webp","housie-540.webp","mafia-144.webp","mafia-360.webp","mafia-540.webp"]);
  for(const id of ["mafia","housie"]){
    for(const w of [144,360,540]){
      const file=path.join(out,"thumbnails",id+"-"+w+".webp");
      const meta=await sharp(file).metadata();
      assert.equal(meta.width,w);
      assert.ok(Math.abs(meta.height-w*(id==="mafia"?1:2/3))<=1);
      assert.ok((await fs.stat(file)).size<20000);
    }
  }
});

test("missing WebP fails rather than recreating a legacy SVG", async t => {
  const {root,out}=await fixture(t);
  await fs.unlink(path.join(out,"mafia.webp"));
  const r=spawnSync(process.execPath,[generator],{cwd:root,encoding:"utf8"});
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/Missing game cover.*mafia/);
});
