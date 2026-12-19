import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { CONFIG } from "@/lib/config";
import { BRAND_PREVIEWS } from "@/lib/brand-share";
const maxBytes = 8 * 1024 * 1024;
const publicDir = path.resolve("public");

async function coverBytes(source: string) {
  const url = new URL(source);
  const site = new URL(CONFIG.siteUrl + "/");
  if (url.origin === site.origin && url.pathname.startsWith(site.pathname)) {
    const file = path.resolve(publicDir, "./" + decodeURIComponent(url.pathname.slice(site.pathname.length)));
    if (!file.startsWith(publicDir + path.sep) || (await stat(file)).size > maxBytes) throw new Error("Invalid public cover");
    return readFile(file);
  }
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(6_000) });
  if (!response.ok || !response.body) throw new Error("Cover unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("Cover too large");
    }
    chunks.push(value);
  }
}

const shareJpeg = (image: Buffer) => sharp(image, { limitInputPixels: 40_000_000 })
  .rotate()
  .resize(1200, 630, { fit: "cover", position: "centre" })
  .jpeg({ quality: 81, mozjpeg: true })
  .toBuffer();

export async function shareImageResponse(source?: string) {
  let image;
  if (!source || new URL(source, CONFIG.siteUrl).pathname === "/og.png") return brandShareImageResponse(BRAND_PREVIEWS.event);
  try {
    image = await shareJpeg(await coverBytes(source ? new URL(source.startsWith("/") && !source.startsWith("//") ? source.slice(1) : source, CONFIG.siteUrl + "/").href : CONFIG.siteUrl + "/og.png"));
  } catch {
    return brandShareImageResponse(BRAND_PREVIEWS.event);
  }
  return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/jpeg" } });
}

/** Use the original logo asset; generate only the non-personal ticket-shaped share card. */
export async function brandShareImageResponse(copy:{title:string;subtitle:string;eyebrow:string}) {
  const escape = (s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const {title,subtitle,eyebrow}=copy;
  // 60px keeps the longest line (Meet your people.) inside the 651px safe text area.
  const ticket = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs><pattern id="dots" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.5" fill="#d8ef70" opacity=".23"/></pattern></defs>
    <rect width="1200" height="630" fill="#334700"/><rect width="1200" height="630" fill="url(#dots)"/>
    <rect x="46" y="58" width="1108" height="514" rx="34" fill="#f9f9ed"/>
    <path d="M390 58H1120Q1154 58 1154 92V538Q1154 572 1120 572H390Z" fill="#eaff32"/>
    <path d="M390 82V548" stroke="#718916" stroke-width="3" stroke-dasharray="9 13"/>
    <circle cx="390" cy="58" r="24" fill="#334700"/><circle cx="390" cy="572" r="24" fill="#334700"/>
    <text x="434" y="166" font-family="DejaVu Sans, sans-serif" font-size="22" font-weight="bold" fill="#3c5100" letter-spacing="1">${escape(eyebrow)}</text>
    <text x="434" y="282" font-family="DejaVu Sans, sans-serif" font-size="60" font-weight="bold" fill="#263600">${escape(title)}</text>
    <text x="434" y="369" font-family="DejaVu Sans, sans-serif" font-size="60" font-weight="bold" fill="#263600">${escape(subtitle)}</text>
    <path d="M434 422H1085" stroke="#819718" stroke-width="2"/>
    <text x="434" y="480" font-family="DejaVu Sans, sans-serif" font-size="30" font-weight="bold" fill="#334700">minglos.in</text>
    <path d="M1015 464h53m-23-23 23 23-23 23" stroke="#334700" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <text x="218" y="464" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="19" font-weight="bold" fill="#334700">GOOD PLANS. GOOD PEOPLE.</text>
  </svg>`);
  const logo = await sharp(path.join(publicDir,"images/brand/primary.webp")).resize(288,240,{fit:"contain",background:{r:0,g:0,b:0,alpha:0}}).png().toBuffer();
  const output = await sharp(ticket).composite([{input:logo,left:74,top:180}]).jpeg({quality:86,mozjpeg:true}).toBuffer();
  return new Response(new Uint8Array(output),{headers:{"Content-Type":"image/jpeg"}});
}
