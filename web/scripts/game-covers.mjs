// Generate responsive game thumbnails from the approved WebP originals.
// No legacy SVG artwork or fallback: a new game must ship its own WebP.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const out = path.resolve("public/images/games");
const list = new Set(["src/lib/games.ts", "src/lib/extra-games.ts"].flatMap(file =>
  [...fs.readFileSync(file, "utf8").matchAll(/\bid:\s*"([a-z0-9-]+)",\s*name:\s*"/g)].map(match => match[1])
));
if (!list.size) throw new Error("No game cover IDs discovered");
const originals = fs.readdirSync(out).filter(file => file.endsWith(".webp")).map(file => file.slice(0, -5));
for (const id of list) {
  if (!originals.includes(id)) throw new Error("Missing game cover: " + id + ".webp");
}
for (const id of originals) {
  const source = path.join(out, id + ".webp");
  const meta = await sharp(source).metadata();
  if (meta.format !== "webp" || !meta.width || !meta.height || fs.statSync(source).size >= 20000) {
    throw new Error("Game cover must be a valid WebP under 20,000 bytes: " + id);
  }
}

// Old generated artwork and derivatives must never be recreated or carried across builds.
for (const id of list) fs.rmSync(path.join(out, id + ".svg"), { force: true });
const thumbnails = path.join(out, "thumbnails");
fs.rmSync(thumbnails, { recursive: true, force: true });
fs.mkdirSync(thumbnails, { recursive: true });
for (const id of originals) {
  const source = path.join(out, id + ".webp");
  for (const width of [144, 360, 540]) {
    let encoded;
    for (let quality = 78; quality >= 18; quality -= 5) {
      encoded = await sharp(source).resize({ width }).webp({ quality, effort: 5 }).toBuffer();
      if (encoded.length < 20000) break;
    }
    if (!encoded || encoded.length >= 20000) throw new Error("Game thumbnail exceeds 20 KB: " + id + " " + width);
    fs.writeFileSync(path.join(thumbnails, id + "-" + width + ".webp"), encoded);
  }
}
console.log(originals.length + " WebP covers and responsive thumbnails → public/images/games");
