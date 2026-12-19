// Optimize photographs in the disposable CI checkout before responsive variants are generated.
// Repository originals, file names, aspect ratios, and animated/brand assets stay intact.
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(process.argv[2] ?? "public");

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
await walk(path.join(root, "images"));
let before = 0, after = 0, changed = 0, skippedAnimated = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (jobs.length) {
    const file = jobs.pop();
    const input = await fs.readFile(file);
    before += input.length; after += input.length;
    const meta = await sharp(input).metadata();
    if ((meta.pages ?? 1) > 1) { skippedAnimated++; continue; }
    if (!meta.width || !meta.height) continue;
    const rel=path.relative(root,file).split(path.sep).join("/");
    // Brand artwork, transparent illustrations and printable posters retain dimensions.
    const artwork = /(^images\/brand\/|event-posters\/|landing-santa|green-surprise-gift|nimbu-mirchi|games\/|merch\/)/.test(rel);
    if (input.length <= 64 * 1024) continue;
    // Avoid lossy changes to PNG illustrations/text/transparency. PNG uses
    // lossless encoding; JPEG/WebP remain in their original format.
    const oriented = [5,6,7,8].includes(meta.orientation);
    const width = oriented ? meta.height : meta.width;
    const height = oriented ? meta.width : meta.height;
    const max = file.includes(`${path.sep}template-covers${path.sep}`) ? 1120 : 1440;
    let pipeline = sharp(input).autoOrient();
    if (meta.format !== "png" && !artwork && !meta.hasAlpha) pipeline = pipeline.resize({width:max,height:max,fit:"inside",withoutEnlargement:true});
    if (meta.format === "jpeg") pipeline = pipeline.jpeg({ quality: 72, mozjpeg: true });
    else if (meta.format === "webp") pipeline = pipeline.webp({ quality: 70, effort: 5, alphaQuality: 100 });
    else if (meta.format === "png") pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
    else continue;
    // Keep EXIF orientation (and existing source dimensions) correct.
    const candidate = await pipeline.keepIccProfile().toBuffer();
    if (candidate.length >= input.length * 0.92) continue;
    // Compare normalized RGB previews before accepting lossy candidates.
    const normalized = async bytes => sharp(bytes).autoOrient().resize(256,256,{fit:"fill"}).flatten({background:"#fff"}).removeAlpha().raw().toBuffer();
    const [a,b]=await Promise.all([normalized(input),normalized(candidate)]);
    if(a.length!==b.length)continue;
    let err=0;for(let i=0;i<a.length;i++)err+=(a[i]-b[i])**2;
    const psnr=err ? 10*Math.log10(255**2*a.length/err) : Infinity;
    if(psnr<32)continue;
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
