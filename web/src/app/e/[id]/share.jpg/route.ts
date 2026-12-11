import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { CONFIG } from "@/lib/config";
import { getPublicEventSeo } from "@/lib/event-seo.server";

export const dynamic = "force-static";
export const dynamicParams = false;

export async function generateStaticParams() {
  const events = await getPublicEventSeo();
  return events.length ? events.map(({ id }) => ({ id })) : [{ id: "_empty" }];
}

const maxBytes = 8 * 1024 * 1024;
const publicDir = path.resolve("public");

async function coverBytes(source: string) {
  const url = new URL(source);
  if (url.origin === CONFIG.siteUrl) {
    const file = path.resolve(publicDir, "." + decodeURIComponent(url.pathname));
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
  .resize(1200, 630, { fit: "cover", position: "attention" })
  .jpeg({ quality: 81, mozjpeg: true })
  .toBuffer();

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = (await getPublicEventSeo()).find(row => row.id === id);
  let image;
  try {
    image = await shareJpeg(await coverBytes(event?.image ?? CONFIG.siteUrl + "/og.png"));
  } catch {
    image = await shareJpeg(await readFile(path.join(publicDir, "og.png")));
  }
  return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/jpeg" } });
}
