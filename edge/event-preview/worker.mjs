// Cloudflare Worker route: minglos.in/event/* (keep the GitHub Pages origin).
const SITE = "https://minglos.in";
const API = "https://eqzwolwhecotwiphmjrd.supabase.co";
const REF = /^[a-zA-Z0-9_-]{1,160}$/;
const QA = /(^\s*(QA(\s|$)|TEST(\s|$)|DEMO(\s|$)|DUMMY(\s|$))|\sQA\s*[—–-]|QA\s+TEST\s+ONLY)/i;

function clean(value, max = 240) {
  const s = String(value ?? "").replace(/\s+/g, " ").trim();
  return Array.from(s).length > max ? Array.from(s).slice(0, max - 1).join("") + "…" : s;
}
const escape = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

export function cover(row) {
  try {
    const raw = String(row.image_url ?? "");
    if (raw) {
      const u = new URL(raw, SITE);
      if (u.protocol === "https:" && !u.username && !u.password &&
          ((u.origin === SITE && u.pathname.startsWith("/images/")) ||
           (u.origin === API && u.pathname.startsWith("/storage/v1/object/public/")))) return u.href;
    }
  } catch {}
  if (row.event_type && !/[\\/]/.test(row.event_type) && ![".",".."].includes(row.event_type)) {
    return SITE + "/images/events/" + encodeURIComponent(row.event_type) + "/cover.webp";
  }
  return SITE + "/og.png";
}

export function buildPreview(row, city, id) {
  if (!row || !city?.is_live || row.city_slug !== city.slug || row.plan_ref !== id ||
      row.status !== "approved" || row.is_active !== true || row.deleted_at || row.cancel_reason || !row.title || QA.test(row.title)) return null;
  const date = new Date(row.starts_at);
  if (!Number.isFinite(date.getTime())) return null;
  const when = new Intl.DateTimeFormat("en-IN", {timeZone: "Asia/Kolkata", day: "numeric", month: "short", year:"numeric", weekday:"short", hour:"numeric", minute:"2-digit", hour12:true}).format(date);
  const amount = Number(row.price);
  if (!Number.isFinite(amount) || amount < 0) return null;
  const fee = row.price_type === "free" || amount === 0 ? "Free booking · extras may apply" :
    (row.price_type === "estimate" ? "Est. " : "") + "₹" + amount.toLocaleString("en-IN") +
    (row.price_type === "reservation" ? " booking fee" : row.price_type === "per person" ? " per person" : "");
  const label = clean(row.title, 125);
  return { title: label + " · minglos", description: clean([when, clean(city.name, 60), fee, clean(row.blurb, 160)].filter(Boolean).join(" · "), 280),
    image: cover(row), url: SITE + "/event/?id=" + encodeURIComponent(id), imageAlt: label };
}

export function metaHtml(p) {
  const tags = [
    ["name","description",p.description], ["property","og:type","website"], ["property","og:site_name","minglos"],
    ["property","og:title",p.title], ["property","og:description",p.description], ["property","og:url",p.url],
    ["property","og:image",p.image], ["property","og:image:alt",p.imageAlt],
    ["name","twitter:card","summary_large_image"], ["name","twitter:title",p.title],
    ["name","twitter:description",p.description], ["name","twitter:image",p.image], ["name","twitter:image:alt",p.imageAlt]
  ];
  return tags.map(([type,key,val]) => '<meta '+type+'="'+escape(key)+'" content="'+escape(val)+'">').join("") +
    '<link rel="canonical" href="'+escape(p.url)+'">';
}

async function select(table, params, env, fetcher) {
  const url = new URL(API + "/rest/v1/" + table);
  for (const [k,v] of Object.entries(params)) url.searchParams.set(k,v);
  const r = await fetcher(url, {headers:{apikey:env.SUPABASE_ANON_KEY, Accept:"application/json"}, signal:AbortSignal.timeout(2500), redirect:"error"});
  if (!r.ok) throw Error("catalog unavailable");
  const data = await r.json();
  if (!Array.isArray(data) || data.length !== 1) return null;
  return data[0];
}

export async function loadPreview(id, env, fetcher = fetch) {
  if (!REF.test(id) || !env.SUPABASE_ANON_KEY) return null;
  const row = await select("custom_plans", {
    select:"plan_ref,title,city_slug,starts_at,price,price_type,blurb,image_url,event_type,status,is_active,deleted_at,cancel_reason",
    plan_ref:"eq."+id,status:"eq.approved",is_active:"eq.true",deleted_at:"is.null",cancel_reason:"is.null",limit:"2"
  }, env, fetcher);
  if (!row || !REF.test(row.city_slug)) return null;
  const city = await select("cities",{select:"slug,name,is_live",slug:"eq."+row.city_slug,is_live:"eq.true",limit:"2"},env,fetcher);
  return buildPreview(row,city,id);
}

export async function handle(request, env, fetcher = fetch, Rewriter = HTMLRewriter) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  if (url.origin !== SITE || !["/event/","/event"].includes(url.pathname) || request.method !== "GET" || !REF.test(id) || url.searchParams.getAll("id").length !== 1) return fetcher(request);
  // Query with anonymous access only, never forward browser credentials to Supabase.
  // Preserve the complete static Next.js document (and CSP, scripts, booking UI).
  const [origin, preview] = await Promise.all([fetcher(request), loadPreview(id,env,fetcher).catch(()=>null)]);
  if (!preview || !origin.ok || !origin.headers.get("content-type")?.includes("text/html")) return origin;
  const headers = new Headers(origin.headers);
  headers.delete("content-length"); headers.delete("etag"); headers.delete("last-modified");
  headers.set("cache-control","no-store"); // never serve another event's or obsolete metadata
  return new Rewriter()
    .on('meta[property^="og:"],meta[name^="twitter:"],meta[name="description"],link[rel="canonical"]',{element(e){e.remove();}})
    .on("head",{element(e){e.prepend(metaHtml(preview),{html:true});}})
    .transform(new Response(origin.body,{status:origin.status,statusText:origin.statusText,headers}));
}
export default {fetch(request,env){return handle(request,env);}};
