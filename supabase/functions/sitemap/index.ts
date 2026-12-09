// Event sitemap for Google: every upcoming public event on minglos.in, always up to date (the website itself is a
// static build, so it can't list events added after the last deploy). robots.txt on minglos.in points here, which is
// how Google accepts a sitemap on another host.
//   GET -> XML sitemap. Public: reads with the anon key, so row level security decides what is visible.
import { anonClient } from "../_shared/common.ts";

const SITE = "https://minglos.in";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Use GET", { status: 405 });
  const db = anonClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: plans, error }, { data: cities, error: cityError }] = await Promise.all([
    db.from("custom_plans").select("id,plan_ref,title,city_slug,starts_on,ends_at,is_active,updated_at")
      .eq("status", "approved").is("deleted_at", null).gte("starts_on", today).order("starts_on"),
    db.from("cities").select("slug").eq("is_live", true),
  ]);
  // never answer "no events" because a read failed: Google would drop the event pages
  if (error || cityError) return new Response("Could not read events", { status: 503 });
  const live = new Set((cities ?? []).map((c) => c.slug));
  const now = Date.now();
  // same rules as the website's event list (web/src/lib/events.ts buildEvents, isDiscoveryEvent) and id (customPlanId)
  const urls = (plans ?? [])
    .filter((c) => c.is_active !== false && live.has(c.city_slug) && !/^QA\s+TEST\s+ONLY\b/i.test(String(c.title ?? "").trim())
      && (!c.ends_at || new Date(c.ends_at).getTime() > now))
    .map((c) => ({
      loc: `${SITE}/event/?id=${encodeURIComponent(c.plan_ref || `x${c.id}-${c.city_slug}-${String(c.starts_on).replace(/-/g, "")}`)}`,
      lastmod: c.updated_at ? new Date(c.updated_at).toISOString().slice(0, 10) : undefined,
    }));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
    + urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}<changefreq>daily</changefreq></url>`).join("\n")
    + `\n</urlset>\n`;
  return new Response(req.method === "HEAD" ? null : xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
});
