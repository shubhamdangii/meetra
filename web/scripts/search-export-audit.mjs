/* Audit the exact static artifact. No live requests, no secrets. */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(process.argv[2] || "out");
const mode = process.argv[3] || "local";
const expected = mode === "staging" ? "https://shubhamdangii.github.io/meetra-staging" : "https://minglos.in";
const read = p => fs.readFileSync(path.join(root,p),"utf8");
const schema = html => [...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
const pages = ["guides","guides/first-solo-meetup","guides/find-local-events","guides/booking-prices-and-cancellations","guides/meetup-safety"];
for (const p of pages) {
  const html=read(p+"/index.html");
  assert.match(html,/<h1[ >]/);
  assert.match(html,/<title>[^<]+<\/title>/);
  assert.match(html,/<meta name="description" content="[^"]+"/);
  assert.ok(html.includes(expected+"/"+p+"/"),"expected canonical URL on "+p);
  const data=schema(html); assert.ok(data.some(s=>s["@type"]==="BreadcrumbList"),"breadcrumb: "+p);
  assert.ok(data.some(s=>s["@type"]===(p==="guides"?"ItemList":"WebPage")),"structured data: "+p);
  if(mode==="staging") assert.match(html,/<meta name="robots" content="noindex, nofollow"/);
}
const home=read("index.html");
assert.ok(home.includes("/guides/"),"homepage guide link");
assert.ok(schema(home).some(s=>s["@graph"]?.some(x=>x["@type"]==="Organization"&&x.name==="Minglos")));
const llms=read("llms.txt");
for (const p of pages) assert.ok(llms.includes(expected+"/"+p+"/"),"AI guide link: "+p);
assert.ok(!llms.includes("supabase.co"));
const robots=read("robots.txt");
const sitemap=read("sitemap.xml");
if(mode==="staging"){assert.match(robots,/Disallow: \//);assert.ok(!sitemap.includes("<loc>"));}
else {assert.ok(robots.includes("Sitemap: https://minglos.in/sitemap.xml"));for(const p of pages)assert.ok(sitemap.includes(expected+"/"+p+"/"),"sitemap guide: "+p);}
console.log("Search export audit passed: "+pages.length+" guides, schema, crawl directives, sitemap, brand and AI navigation ("+mode+").");
