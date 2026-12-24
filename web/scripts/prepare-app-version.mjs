// Generate one release ID before Next exports pages and the service worker.
import fs from "node:fs";
import path from "node:path";
const sha = /^[0-9a-f]{7,40}$/i.test(process.env.GITHUB_SHA || "") ? process.env.GITHUB_SHA.toLowerCase().slice(0, 7) : "local";
const build = `${Math.floor(Date.now() / 1000)}-${sha}`;
const file = path.resolve("public/app-version.json");
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify({ build }) + "\n");
console.log("Minglos release " + build);
