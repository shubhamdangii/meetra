// Generate responsive WebP derivatives at build time. Originals remain untouched.
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import postcss from "postcss";
import cssnano from "next/dist/compiled/cssnano-simple/index.js";
const root = path.resolve("public");
// Preserve the legacy cascade order, with one same-origin request on every route.
const styles = ['styles.css', 'mobile.css', 'spacing-explore.css', 'mobile-discovery.css', 'your-plans.css', 'customer-ux.css', 'typography.css', 'free-booking.css', 'responsive-wrap.css', 'brand.css'];
const sheets = await Promise.all(styles.map(name => fs.readFile(path.join(root, name), "utf8")));
const bundle = await postcss([cssnano({preset: ["default", {mergeRules: false, discardDuplicates: false}]})])
  .process(sheets.join("\n"), {from: undefined});
await fs.writeFile(path.join(root, "site.css"), bundle.css);
const folders = ["brand","events","template-covers","cities","hero","gallery","landing","recaps","gift-sports","city-experiences","event-posters","games","merch","run-club"];
const output = path.join(root,"mobile-images");
await fs.mkdir(output,{recursive:true});
const jobs = [];
async function scan(dir) {
  let entries;
  try { entries = await fs.readdir(dir,{withFileTypes:true}); } catch (err) { if (err.code === "ENOENT") return; throw err; }
  for (const entry of entries) {
    const file = path.join(dir,entry.name);
    if(entry.isDirectory()) await scan(file);
    else if (/\.(png|jpe?g|webp)$/i.test(entry.name)) jobs.push(file);
  }
}
for(const folder of folders) await scan(path.join(root,"images",folder));
jobs.push(path.join(root,"images","nimbu-mirchi.webp"));
let total=0, originals=0, count=0, mobileBytes=0;
const manifest = {};
await Promise.all(Array.from({length:4},async()=>{
  while(jobs.length){
    const source = jobs.pop();
    const rel = path.relative(path.join(root,"images"),source).split(path.sep).join("/");
    const meta = await sharp(source).metadata();
    if(!meta.width || meta.pages>1) continue;
    const orientedWidth = [5,6,7,8].includes(meta.orientation) ? meta.height : meta.width;
    if (!orientedWidth) continue;
    const widths = (rel.startsWith("brand/") || rel === "nimbu-mirchi.webp"
      ? [192,320] : rel.startsWith("recaps/") ? [320,480,640] : rel.startsWith("template-covers/") ? [224,320,480,960] : [320,480,960])
      .filter(width => width < orientedWidth);
    const sourceSize=(await fs.stat(source)).size;
    const refs=[];
    let bytes=0;
    for(const width of widths){
      const dest = path.join(output,String(width),rel+".webp");
      await fs.mkdir(path.dirname(dest),{recursive:true});
      const info=await sharp(source).autoOrient().resize({width,withoutEnlargement:true}).webp({quality:width <= 480 || rel.startsWith("recaps/photo-") ? 67 : 72, effort:4}).toFile(dest);
      if(info.size < sourceSize && info.width < orientedWidth) { refs.push([width,info.width]); bytes+=info.size; }
      else await fs.unlink(dest);
      // EXIF orientation can change actual width; only publish accurate descriptors.

    }
    if(refs.length) { refs.push([0,orientedWidth]); manifest[rel]=refs; }
    mobileBytes+=refs.length ? (await fs.stat(path.join(output,String(refs[0][0]),rel+".webp"))).size : sourceSize;
    originals+=sourceSize; total+=bytes; count++;
  }
}));
await fs.writeFile("src/lib/mobile-image-manifest.json",JSON.stringify(Object.fromEntries(Object.entries(manifest).sort(([a],[b])=>a.localeCompare(b)))));
console.log(`Responsive derivatives: ${count} originals, ${Math.round(originals/1024)} KB original, ${Math.round(total/1024)} KB generated variants, ${Math.round(mobileBytes/1024)} KB smallest available`);
