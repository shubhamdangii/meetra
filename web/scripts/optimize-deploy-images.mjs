// Optimize photographs in the disposable CI checkout before responsive variants are generated.
// Repository originals, file names, aspect ratios, and animated/brand assets stay intact.
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(process.argv[2] ?? "public");
const folders = ["events","template-covers","cities","hero","gallery","landing","recaps","gift-sports","city-experiences","event-posters","games","merch","run-club"];
const jobs = [];
async function walk(dir) {
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); }
  catch (err) { if (err.code === "ENOENT") return; throw err; }
  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(file);
    else if (/\.(jpe?g|webp|png)$/i.test(entry.name)) jobs.push(file);
  }
}
for (const folder of folders) await walk(path.join(root, "images", folder));
let before = 0, after = 0, changed = 0, skippedAnimated = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (jobs.length) {
    const file = jobs.pop();
    const input = await fs.readFile(file);
    before += input.length; after += input.length;
    const meta = await sharp(input).metadata();
    if ((meta.pages ?? 1) > 1) { skippedAnimated++; continue; }
    if (input.length <= 100 * 1024 || !meta.width || !meta.height) continue;
    // Avoid lossy changes to PNG illustrations/text/transparency. PNG uses
    // lossless encoding; JPEG/WebP remain in their original format.
    const oriented = [5,6,7,8].includes(meta.orientation);
    const width = oriented ? meta.height : meta.width;
    const height = oriented ? meta.width : meta.height;
    const max = file.includes(`${path.sep}template-covers${path.sep}`) ? 1120 : 1440;
    let pipeline = sharp(input).autoOrient();
    if (meta.format !== "png") pipeline = pipeline.resize({width:max,height:max,fit:"inside",withoutEnlargement:true});
    if (meta.format === "jpeg") pipeline = pipeline.jpeg({ quality: 72, mozjpeg: true });
    else if (meta.format === "webp") pipeline = pipeline.webp({ quality: 70, effort: 4, alphaQuality: 100 });
    else if (meta.format === "png") pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
    else continue;
    // Keep EXIF orientation (and existing source dimensions) correct.
    const candidate = await pipeline.keepIccProfile().toBuffer();
    if (candidate.length >= input.length * 0.92) continue;
    const result = await sharp(candidate).metadata();
    if (Math.abs(result.width/result.height - width/height) > 0.005 ||
        result.width > width || result.height > height || result.hasAlpha !== meta.hasAlpha ||
        result.format !== meta.format || (result.pages ?? 1) !== 1) continue;
    await fs.writeFile(file, candidate);
    after += candidate.length - input.length;
    changed++;
  }
}));
console.log(JSON.stringify({ imagesOptimized: changed, animatedPreserved: skippedAnimated, beforeBytes: before, afterBytes: after, savingsPercent: before ? Math.round((before-after)*1000/before)/10 : 0 }));
