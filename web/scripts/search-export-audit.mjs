/* Audit the exact static artifact. No live requests, no secrets. */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import sharp from "sharp";
const root = path.resolve(process.argv[2] || "out");
const mode = process.argv[3] || "local";
const expected = mode === "staging" ? "https://shubhamdangii.github.io/meetra-staging" : "https://minglos.in";
const read = p => fs.readFileSync(path.join(root,p),"utf8");
const schema = html => [...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
const pages = ["guides","guides/first-solo-meetup","guides/find-local-events","guides/booking-prices-and-cancellations","guides/meetup-safety","guides/make-new-friends","guides/host-a-meetup","guides/board-game-meetups","guides/speed-friending","guides/date-night-ideas","guides/christmas-new-year-meetup-ideas","guides/free-and-affordable-meetups"];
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
assert.ok(home.includes("<title>Minglos · "), "Expected a middle dot after Minglos in the homepage title");
assert.ok(home.includes("/guides/"),"homepage guide link");
assert.ok(read("partners/index.html").includes("/guides/host-a-meetup/"),"partner hosting guide link");
assert.ok(schema(home).some(s=>s["@graph"]?.some(x=>x["@type"]==="Organization"&&x.name==="Minglos")));
// Keep the search, installed-app and share identities aligned on the exported site.
const organisation=schema(home).flatMap(s=>s["@graph"] ?? []).find(x=>x["@type"]==="Organization");
assert.equal(organisation.logo,expected+"/icons/icon-512.png");
for (const [file,size] of [["favicon-32x32.png",32],["favicon-192x192.png",192],["icons/apple-touch-icon.png",180],["icons/icon-192.png",192],["icons/icon-512.png",512],["icons/maskable-512.png",512],["icons/notification-badge-96.png",96]]) {
  const data = await sharp(path.join(root,file)).metadata();
  assert.deepEqual([data.width,data.height],[size,size],file);
}
for(const p of ["favicon.svg?v=4","favicon.ico?v=4","favicon-32x32.png?v=4","favicon-192x192.png","icons/apple-touch-icon.png?v=4"]) assert.ok(home.includes("/"+p),p);
assert.ok(home.includes("/share/brand-home/image.jpg?v=9"));
for (const file of ["og.png","share/brand-home/image.jpg"]) {
  const data = await sharp(path.join(root,file)).metadata();
  assert.deepEqual([data.width,data.height],[1200,630],file);
}
const llms=read("llms.txt");
for (const p of pages) assert.ok(llms.includes(expected+"/"+p+"/"),"AI guide link: "+p);
assert.ok(!llms.includes("supabase.co"));
assert.ok(llms.includes(expected + "/past/goransh-live/"), "public recap AI link");
const robots=read("robots.txt");
const sitemap=read("sitemap.xml");
if(mode==="staging"){assert.match(robots,/Disallow: \//);assert.ok(!sitemap.includes("<loc>"));}
else {assert.ok(robots.includes("Sitemap: https://minglos.in/sitemap.xml"));for(const p of pages)assert.ok(sitemap.includes(expected+"/"+p+"/"),"sitemap guide: "+p);}
  assert.ok(!/\/merch\//.test(sitemap), "retired merchandise sitemap routes");
  for (const retired of ["merch", "images/merch", "share/section-merch"]) assert.ok(!fs.existsSync(path.join(root, retired)), "retired export: " + retired);
  assert.ok(!fs.existsSync(path.join(root, "share")) || !fs.readdirSync(path.join(root, "share")).some(name => name.startsWith("merch-")), "retired merchandise share images");
  assert.ok(!home.includes('/merch/'), "retired merchandise home link");
// Every canonical event in the sitemap must have indexable HTML in this very export.
if (mode === "production") {
  const allUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.equal(new Set(allUrls).size, allUrls.length, "duplicate sitemap URLs");
  for (const url of allUrls) {
    const parsed = new URL(url);
    assert.equal(parsed.origin, expected, "external sitemap URL");
    assert.ok(!parsed.search && !parsed.hash, "noncanonical sitemap URL " + url);
    assert.ok(parsed.pathname.endsWith("/"), "missing trailing slash " + url);
    const html = read(parsed.pathname.slice(1) + "index.html");
    assert.ok(html.length > 100, "empty sitemap page " + url);
    assert.ok(/<meta\b[^>]*\bname="viewport"[^>]*\bcontent="[^"]*width=device-width[^"]*"/i.test(html), "missing responsive viewport " + url);
    // A historical font 404 appeared in Search Console. Check the actual emitted
    // CSS, JS and font references rather than forcing indexed resource URLs.
    for (const [tag] of html.matchAll(/<(?:link|script)\b[^>]*>/gi)) {
      const attr = tag.match(/\b(?:href|src)="([^"]+)"/i)?.[1];
      if (!attr) continue;
      const resource = new URL(attr.replace(/&amp;/g, "&"), url);
      if (resource.origin !== expected || !/\.(?:css|js|mjs|woff2?)$/i.test(resource.pathname)) continue;
      const asset = path.resolve(root, "." + decodeURIComponent(resource.pathname));
      assert.ok(asset.startsWith(root + path.sep) && fs.existsSync(asset) && fs.statSync(asset).isFile(), "missing exported asset " + resource.pathname + " on " + url);
    }
    assert.ok(html.match(/<link\b[^>]*\brel="canonical"[^>]*>/)?.[0]?.includes('href="' + url + '"'), "non-self canonical " + url);
    assert.ok(!/\bnoindex\b/i.test(html.match(/<meta\b[^>]*\bname="robots"[^>]*>/)?.[0] ?? ""), "noindex sitemap page " + url);
  }
  const recap = read("past/goransh-live/index.html");
  assert.ok(schema(recap).some(x => x["@type"] === "WebPage" && x.primaryImageOfPage?.contentUrl?.endsWith("/images/recaps/gouransh-live-bhilwara/1.webp")), "recap schema image");
  assert.ok(read("meetups/bhilwara/index.html").includes("/past/goransh-live/"), "local recap link");
  for (let i=1;i<=8;i++) assert.ok(sitemap.includes(expected + "/images/recaps/gouransh-live-bhilwara/" + i + ".webp"), "recap image " + i);
  const imageUrls = [...sitemap.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map(m=>m[1].replace(/&amp;/g,"&"));
  assert.ok(imageUrls.length > 0, "missing image sitemap entries");
  for (const url of imageUrls) { const image = new URL(url); assert.equal(image.origin, expected); assert.ok(fs.existsSync(path.join(root, decodeURIComponent(image.pathname).slice(1))), "missing sitemap image " + url); }
  console.log("Checked " + imageUrls.length + " image sitemap references.");
  console.log("Checked "+allUrls.length+" unique sitemap URLs for exported pages and self-canonicals.");
  const eventUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(match => match[1])
    .filter(url => url.startsWith(expected + "/e/"));
  assert.ok(!sitemap.includes(expected + "/event/?"), "legacy noindex event URL in sitemap");
  assert.equal(new Set(eventUrls).size, eventUrls.length, "duplicate event sitemap URLs");
  const metaImage = html => html.match(/<meta\b[^>]*\bproperty="og:image"[^>]*\bcontent="([^"]+)"[^>]*>/)?.[1];
  const shareFile = (html, url) => {
    const tag = metaImage(html);
    assert.ok(tag, "missing Open Graph image " + url);
    const imageUrl = new URL(tag);
    assert.equal(imageUrl.origin, expected);
    assert.ok(imageUrl.pathname.endsWith(".jpg"), "not a JPEG share card " + url);
    return path.join(root, imageUrl.pathname.slice(1));
  };
  const checkShare = async (html, url) => {
    const file = shareFile(html, url);
    const meta = await sharp(file).metadata();
    assert.equal(meta.format, "jpeg", "share format " + url);
    assert.equal(meta.width, 1200, "share width " + url);
    assert.equal(meta.height, 630, "share height " + url);
    return file;
  };
  for (const url of allUrls) await checkShare(read(new URL(url).pathname.slice(1) + "index.html"), url);
  console.log("Verified horizontal 1200×630 JPEG previews for every sitemap URL.");
  await checkShare(recap, "Bhilwara recap");
  assert.match(recap, /<meta\b[^>]*name="twitter:image:alt"[^>]*content="[^"]+"/, "recap social image alt text");
  const jpegFrom = file => sharp(file, { limitInputPixels: 40_000_000 }).rotate()
    .resize(1200, 630, { fit: "cover", position: "centre" })
    .jpeg({ quality: 81, mozjpeg: true }).toBuffer();
  const logo = await jpegFrom(path.join(root, "og.png"));
  for (const page of ["events", "swipe", "games", "guides", "past", "host", "hosts", "about", "safety", "partners", "santa"]) {
    const html = read(page + "/index.html");
    await checkShare(html, page);
    assert.match(metaImage(html), /[?&]v=6$/, "stale share image URL " + page);
  }
  for (const page of ["", "saved","ticket","login","profile","play","game","chat","event","host-profile","event-photos","guides/make-new-friends","guides/host-a-meetup","guides/board-game-meetups","guides/speed-friending","guides/date-night-ideas","guides/christmas-new-year-meetup-ideas"]) {
    const html = read((page ? page + "/" : "") + "index.html");
    const file = await checkShare(html,page || "home");
    assert.match(metaImage(html), /\/share\/brand-[a-z-]+\/image\.jpg\?v=9$/);
    assert.ok(!fs.readFileSync(file).equals(logo), "generic logo used for " + page);
    if (["saved","ticket","login","profile","play","chat","event-photos"].includes(page)) assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
  }
  let eventLogoFallbacks = 0;
  for (const url of eventUrls) {
    const pathname = new URL(url).pathname;
    assert.match(pathname, /^\/e\/[a-z0-9][a-z0-9-]{0,119}\/[a-z0-9][a-z0-9-]{0,119}\/$/);
    const slug = pathname.split("/").filter(Boolean).at(-1);
    const legacy = read(`e/${slug}/index.html`);
    assert.ok(legacy.match(/<link\b[^>]*\brel="canonical"[^>]*>/)?.[0]?.includes('href="' + url + '"'), "legacy alias points to city canonical " + url);
    const html = read(pathname.slice(1) + "index.html");
    assert.match(html, /<h1[ >]/, "event heading: " + url);
    const canonical = html.match(/<link\b[^>]*\brel="canonical"[^>]*>/)?.[0];
    assert.ok(canonical?.includes('href="' + url + '"'), "canonical event URL: " + url);
    const robotsTag = html.match(/<meta\b[^>]*\bname="robots"[^>]*>/)?.[0];
    assert.ok(!/\bnoindex\b/i.test(robotsTag ?? ""), "noindex event: " + url);
    const file = await checkShare(html, url);
    if (fs.readFileSync(file).equals(logo)) eventLogoFallbacks++;
    assert.ok(!fs.readFileSync(file).equals(logo), "logo-only event preview " + url);
    assert.ok(html.includes("/meetups/"), "missing city navigation " + url);
    const event = schema(html).find(item => item["@type"] === "Event");
    if (event) {
      const address = event.location?.address;
      for (const key of ["streetAddress","addressLocality","addressRegion","postalCode","addressCountry"]) assert.ok(address?.[key], "public venue field missing " + url + " " + key);
      assert.equal(address.addressCountry, "IN");
      assert.ok(event.location?.name, "public venue name " + url);
      assert.ok(Date.parse(event.endDate) > Date.parse(event.startDate), "invalid event date range " + url);
      assert.equal(event.url, url);
      assert.equal(event.eventStatus, "https://schema.org/EventScheduled");
      assert.ok(event.image?.length, "missing event image " + url);
    } else assert.ok(schema(html).some(item => item["@type"] === "WebPage"), "event fallback WebPage schema " + url);
  }
  const eventDescriptions = eventUrls.map(url => read(new URL(url).pathname.slice(1) + "index.html").match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "");
  assert.ok(eventDescriptions.every(x => x.length > 0 && x.replace(/&(?:amp|quot|apos|#x27|#39|lt|gt);/g, "x").length <= 158), "event search description length");
  const artworkUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(url => /^\/games\/[^/]+\/$/.test(new URL(url).pathname));
  for (const url of artworkUrls) {
    const [section, id] = new URL(url).pathname.split("/").filter(Boolean);
    const html = read(section + "/" + id + "/index.html");
    const file = await checkShare(html, url);
    assert.ok([...html.matchAll(/<img\b[^>]*>/g)].some(([tag]) => tag.includes(`/images/games/${id}.webp"`) && /\balt="[^"]+"/.test(tag)), "missing visible game cover " + url);
    const source = path.join(root, "images", section, id+".webp");
    assert.ok(fs.readFileSync(file).equals(await jpegFrom(source)), "share card differs from original artwork " + url);
    assert.ok(!fs.readFileSync(file).equals(logo), "logo used instead of artwork " + url);
  }
  for (const id of ["undercover","truth-or-dare","secret-santa","house-party"]) {
    const html = read(`games/${id}/index.html`);
    assert.equal((html.match(/<h1[ >]/g) ?? []).length,1,"game initial HTML heading: "+id);
    assert.ok(html.includes("How to play "), "game instructions missing "+id);
    const description=html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
    assert.ok(description.length > 50 && description.replace(/&#x27;/g,"\x27").replace(/&amp;/g,"&").length <= 160,"game snippet length "+id);
    assert.ok(llms.includes(expected+`/games/${id}/`),"AI game navigation "+id);
  }
  console.log("Checked " + artworkUrls.length + " game previews against source artwork; event logo fallbacks: " + eventLogoFallbacks);
  const cityUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(url => url.startsWith(expected + "/meetups/"));
  for (const url of cityUrls) {
    if (/\/meetups\/[^/]+\/(?:strangers|make-friends|blind-date|couples|solo)\/$/.test(url)) assert.ok(llms.includes(url), "AI city topic link: "+url);
    const pathname = new URL(url).pathname;
    const html = read(pathname.slice(1) + "index.html");
    const file = await checkShare(html, url);
    assert.ok(!fs.readFileSync(file).equals(logo), "logo-only city preview " + url);
    assert.match(html, /<h1[ >]/, "city heading: " + url);
    assert.ok(html.match(/<link\b[^>]*\brel="canonical"[^>]*>/)?.[0]?.includes('href="' + url + '"'), "city canonical: " + url);
    assert.ok(!/\bnoindex\b/i.test(html.match(/<meta\b[^>]*\bname="robots"[^>]*>/)?.[0] ?? ""), "noindex city: " + url);
  }
  for (const cityUrl of cityUrls.filter(url => /^\/meetups\/[^/]+\/$/.test(new URL(url).pathname))) {
    const cityPath = new URL(cityUrl).pathname;
    const weekend = read(cityPath.slice(1) + "weekend/index.html");
    const listedWeekend = cityUrls.includes(cityUrl + "weekend/");
    assert.equal(!/\bnoindex\b/i.test(weekend.match(/<meta\b[^>]*\bname="robots"[^>]*>/)?.[0] ?? ""), listedWeekend, "weekend indexability matches inventory");
    assert.equal(llms.includes(cityUrl + "weekend/"), listedWeekend, "weekend AI navigation matches inventory");
    const html = read(cityPath.slice(1) + "index.html");
    assert.ok(schema(html).some(s => s["@type"] === "WebPage"), "city WebPage schema");
    assert.ok(html.includes("Ideas to plan your own weekend, not confirmed Minglos events."), "missing local weekend ideas "+cityUrl);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
    assert.ok(title.replace(/&amp;/g, "&").length <= 60, "long city title " + cityUrl);
    assert.ok(description.length <= 160, "long city description " + cityUrl);
    for (const [guide, topic] of [["speed-friending","strangers"],["date-night-ideas","couples"]]) assert.ok(read("guides/" + guide + "/index.html").includes(cityPath + topic + "/"), "missing guide city link");
  }
  const localAdvice = new Set();
  for (const cityUrl of cityUrls.filter(url => /^\/meetups\/[^/]+\/$/.test(new URL(url).pathname))) {
    const cityPath = new URL(cityUrl).pathname.slice(1);
    for (const slug of ["strangers", "make-friends", "blind-date", "couples", "solo"]) {
      const url = cityUrl + slug + "/";
      assert.ok(cityUrls.includes(url), "missing editorial city topic " + url);
      assert.ok(read(cityPath + "index.html").includes("/" + cityPath + slug + "/"), "unlinked city topic");
      const html = read(cityPath + slug + "/index.html");
      assert.ok(html.includes("These are possible formats, not scheduled events."), "missing idea disclaimer");
      assert.ok(schema(html).some(s => s["@type"] === "WebPage"), "topic webpage schema");
      const local = html.match(/aria-label="Local planning advice"[^>]*>[\s\S]*?<p>([\s\S]*?)<\/p>/)?.[1];
      assert.ok(local && !localAdvice.has(local), "missing or repeated local editorial paragraph " + url);
      localAdvice.add(local);
      const guide = ({strangers:"speed-friending","make-friends":"make-new-friends","blind-date":"date-night-ideas",couples:"date-night-ideas",solo:"first-solo-meetup"})[slug];
      assert.ok(read("guides/" + guide + "/index.html").includes("/" + cityPath + slug + "/"), "guide missing city-topic link " + url);
      assert.ok(html.includes("/guides/"+guide+"/"), "missing reciprocal topic-guide link " + url);
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
      const desc = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
      const decode = s => s.replace(/&(?:amp|quot|apos|#x27|#39|lt|gt);/g, "x");
      assert.ok(title && decode(title).length <= 60, "long city-topic title " + url);
      assert.ok(desc && decode(desc).length <= 160, "long city-topic description " + url);
    }
  }
  for (const url of allUrls.filter(u => /\/past\/[^/]+\/$/.test(new URL(u).pathname))) {
    const html=read(new URL(url).pathname.slice(1)+"index.html");
    assert.ok(schema(html).some(x => x["@type"]==="WebPage" && x.primaryImageOfPage?.contentUrl), "missing diary page image schema " + url);
    assert.ok(html.includes("/meetups/"), "missing past diary city link " + url);
    const title=html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    assert.ok(title && title.replace(/&(?:amp|quot|apos|#x27|#39|lt|gt);/g,"x").length <= 60, "long diary title " + url);
  }
  console.log("Checked " + cityUrls.length + " city sitemap entries and " + localAdvice.size + " unique local advice sections.");
  console.log("Checked " + eventUrls.length + " canonical event sitemap entries.");
}
for (const target of ["/santa/", "/games/", "/host/", "/swipe/"]) assert.ok(read("guides/christmas-new-year-meetup-ideas/index.html").includes(target), "seasonal guide link: "+target);
console.log("Search export audit passed: "+pages.length+" guides, schema, crawl directives, sitemap, brand and AI navigation ("+mode+").");

 // Confirm the actual public export contains the customer information needed before booking.
 for (const route of ["contact","terms","privacy","refunds","delivery"]) {
   const page = read(route + "/index.html");
   assert.match(page, /<h1[ >]/, route + " heading");
   assert.ok(page.includes("mailto:support.minglos@gmail.com"), route + " support");
   assert.ok(page.includes(expected + "/" + route + "/"), route + " canonical");
   if (mode !== "staging") assert.ok(sitemap.includes("<loc>" + expected + "/" + route + "/</loc>"), route + " sitemap");
 }
 assert.ok(read("refunds/index.html").includes("3–5 working days"), "Refund initiation period");
 const terms = read("terms/index.html");
 assert.ok(terms.includes("Minglos and its team organise and host their own events."), "Minglos-hosted events disclosure");
 assert.ok(terms.includes("Independent hosts may also organise events listed on Minglos."), "Independent host disclosure");
 assert.ok(terms.includes("Where Minglos collects a booking payment on behalf of an independent host, Minglos settles with that host later."), "Independent host payment settlement disclosure");

 // Verify the approved operator and account-deletion details in the actual export.
 const legalText = terms.replace(/<!--[^]*?-->/g, "");
 assert.ok(legalText.includes("Minglos is operated by Shubham Dangi as a proprietorship."), "Production operator disclosure");
 const contact = read("contact/index.html");
 assert.ok(contact.includes("Registered business details") && contact.includes("Shubham Dangi") && contact.includes("Proprietorship"), "Registered business details");
 assert.ok(contact.includes('id="account-deletion"') && contact.includes('href="tel:'), "Account deletion contact for phone-only accounts");
 const about = read("about/index.html");
 assert.ok(about.includes("Come solo.") && about.includes("Meet new people."), "Current About design");
