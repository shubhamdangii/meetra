// Next.js 16 static export writes route-segment data as  events/__next.events/__PAGE__.txt
// but the browser requests                               events/__next.events.__PAGE__.txt
// This copies each file to the flat name so instant page-to-page navigation works on GitHub Pages.
import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "out");
let copied = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith("__next.")) flatten(full, dir, entry.name);
    else if (entry.name !== "_next") walk(full);
  }
}

// __next.events/__PAGE__.txt          → __next.events.__PAGE__.txt
// __next.events/sub/__PAGE__.txt      → __next.events.sub.__PAGE__.txt
function flatten(segDir, parent, prefix) {
  for (const entry of fs.readdirSync(segDir, { withFileTypes: true })) {
    const full = path.join(segDir, entry.name);
    if (entry.isDirectory()) flatten(full, parent, `${prefix}.${entry.name}`);
    else {
      const target = path.join(parent, `${prefix}.${entry.name}`);
      if (!fs.existsSync(target)) { fs.copyFileSync(full, target); copied++; }
    }
  }
}

walk(out);
// GitHub Pages: don't run Jekyll (it would hide folders starting with "_", like _next).
fs.writeFileSync(path.join(out, ".nojekyll"), "");

// Stamp the service worker with this deploy's id ("<unix seconds>-<commit>") so every deploy gets a new worker and a fresh cache.
// public/sw.js holds the placeholder; run twice on the same folder is fine (already stamped is left alone).
const swFile = path.join(out, "sw.js");
if (fs.existsSync(swFile)) {
  const src = fs.readFileSync(swFile, "utf8");
  const versionFile = path.join(out, "app-version.json");
  // Prepared before next build, so the HTML/worker/version endpoint describe the exact same release.
  const prepared = fs.existsSync(versionFile) ? JSON.parse(fs.readFileSync(versionFile, "utf8")).build : null;
  const existing = src.match(/const BUILD = "(\d+-[0-9a-z]+)";/)?.[1];
  const stamp = prepared || existing || `${Math.floor(Date.now() / 1000)}-${(process.env.GITHUB_SHA || "local").slice(0, 7)}`;
  if (typeof stamp !== "string" || !/^\d+-[0-9a-z]+$/.test(stamp) || (existing && existing !== stamp)) {
    throw new Error("Invalid or mismatched app release stamp");
  }
  const stamped = src.replace('"__BUILD__"', JSON.stringify(stamp));
  if (stamped.includes("__BUILD__") || !/const BUILD = "\d+-[0-9a-z]+"/.test(stamped)) {
    console.error("fix-export: sw.js has no build stamp. Expected: const BUILD = \"__BUILD__\"; in public/sw.js");
    process.exit(1);
  }
  if (stamped !== src) fs.writeFileSync(swFile, stamped);
  fs.writeFileSync(versionFile, JSON.stringify({ build: stamp }) + "\n");
  console.log("sw.js stamped " + stamp);
}

// Let the browser discover the existing hero fonts and main stylesheet with the
// HTML. Preserve stylesheet order, script execution and the selected photo.
if (fs.existsSync(path.join(out,"index.html"))) {
  const index = path.join(out, "index.html");
  const html = fs.readFileSync(index, "utf8");
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const hints = new Set();
  const css = html.match(/<link rel="preload" href="[^"]*\/site\.css[^"]*" as="style"\s*\/>/)?.[0];
  if (css) hints.add(css);
  for (const [,href] of html.matchAll(/<link rel="stylesheet" href="([^"]+\.css)"/g)) {
    if (!href.startsWith(base + "/_next/static/chunks/")) continue;
    const data = fs.readFileSync(path.join(out, href.slice(base.length)), "utf8");
    for (const [face] of data.matchAll(/@font-face\{[^}]*\}/g)) {
      if (!face.includes("Plus Jakarta Sans;") || !face.includes("unicode-range:U+??,")) continue;
      const font = face.match(/url\(\.\.\/media\/([\w.-]+\.woff2)\)/)?.[1];
      if (font && fs.existsSync(path.join(out, "_next/static/media",font))) {
        hints.add(`<link rel="preload" href="${base}/_next/static/media/${font}" as="font" type="font/woff2" crossorigin="anonymous"/>`);
      }
    }
  }
  const early = [...hints].join("");
  if (early && !html.includes(early)) {
    const updated = html.replace(css || "", "").replace(/<link rel="stylesheet"/, early + '<link rel="stylesheet"');
    fs.writeFileSync(index, updated);
  }
}
