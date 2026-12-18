// Rebuild the app and Apple icons from the same artwork and lime as the favicon.
import fs from "node:fs/promises";
import sharp from "sharp";

const brand = new URL("../public/images/brand/characters.webp", import.meta.url);
const output = new URL("../public/icons/", import.meta.url);
const lime = "#D5FA37"; // Matches the circular browser favicon.
const artwork = await fs.readFile(brand);

await fs.mkdir(output, { recursive: true });
for (const [file, size, widthRatio] of [
  ["icon-192.png", 192, .8],
  ["icon-512.png", 512, .8],
  ["maskable-512.png", 512, .68],
  ["apple-touch-icon.png", 180, .8],
]) {
  const overlay = await sharp(artwork).resize({ width: Math.round(size * widthRatio) }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 3, background: lime } })
    .composite([{ input: overlay, gravity: "centre" }])
    .png()
    .toFile(new URL(file, output).pathname);
}
