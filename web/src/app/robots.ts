import type { MetadataRoute } from "next";
import { CONFIG } from "@/lib/config";

export const dynamic = "force-static";

// Second sitemap: every upcoming event, always current (supabase/functions/sitemap). Google accepts a
// sitemap on another host when this robots.txt names it.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin/", "/ticket/", "/profile/", "/login/"] }], sitemap: [`${CONFIG.siteUrl}/sitemap.xml`, `${CONFIG.supabaseUrl}/functions/v1/sitemap`] };
}
