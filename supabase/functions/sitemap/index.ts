// Compatibility endpoint for the old event sitemap URL.
// The website's static export is the source of truth: it lists canonical routes
// only after their HTML has been generated. Never advertise an unpublished route.
const SITEMAP = "https://minglos.in/sitemap.xml";

Deno.serve(async (req: Request) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Use GET", { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  try {
    const upstream = await fetch(SITEMAP, {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!upstream.ok) throw new Error("Published sitemap unavailable");
    const xml = await upstream.text();
    if (!/<urlset\b[^>]*>[\s\S]*<\/urlset>\s*$/.test(xml) || !/<loc>https:\/\/minglos\.in\//.test(xml)) {
      throw new Error("Published sitemap is invalid");
    }

    return new Response(req.method === "HEAD" ? null : xml, {
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  } catch {
    return new Response("Published sitemap unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "300" },
    });
  }
});
