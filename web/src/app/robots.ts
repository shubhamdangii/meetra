import type { MetadataRoute } from "next";
import { CONFIG, IS_STAGING } from "@/lib/config";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  if (IS_STAGING) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin/", "/ticket/", "/profile/", "/login/"] }], sitemap: `${CONFIG.siteUrl}/sitemap.xml` };
}
