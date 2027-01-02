// Rebuild icons from the approved smiling ticket. The notification badge is a separate alpha silhouette.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import sharp from "sharp";

const root = new URL("../public/", import.meta.url);
const icon = await readFile(new URL("favicon.svg", root));
await mkdir(new URL("icons/", root), { recursive: true });
const square = (size) => sharp(icon, { density: 288 }).resize(size).png().toBuffer();

const sizes = [16,32,48];
const entries = await Promise.all(sizes.map(square));
const header = Buffer.alloc(6 + 16 * entries.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(entries.length, 4);
let offset = header.length;
for (const [index, image] of entries.entries()) {
  const start = 6 + 16 * index;
  header[start] = header[start+1] = sizes[index];
  header.writeUInt16LE(1, start+4);
  header.writeUInt16LE(32, start+6);
  header.writeUInt32LE(image.length, start+8);
  header.writeUInt32LE(offset, start+12);
  offset += image.length;
}
await writeFile(new URL("favicon.ico", root), Buffer.concat([header,...entries]));
await writeFile(new URL("favicon-32x32.png", root), entries[1]);
await writeFile(new URL("favicon-192x192.png", root), await square(192));
// Opaque backgrounds for home screens. Keep the maskable drawing within the safe circle.
for (const [file,size,ratio] of [
  ["icon-192.png",192,.76], ["icon-512.png",512,.76],
  ["maskable-512.png",512,.59], ["apple-touch-icon.png",180,.76]
]) {
  const input = await square(Math.round(size * ratio));
  const target = new URL("icons/" + file, root);
  await sharp({create:{width:size,height:size,channels:3,background:"#FFFBEA"}})
    .composite([{input, gravity:"centre"}]).removeAlpha().png().toFile(target.pathname);
}
