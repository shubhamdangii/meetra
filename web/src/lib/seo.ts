// Search and share tags in one place: every public page gets its own title, description, canonical URL and
// share preview for WhatsApp and other apps. The site address comes from
// metadataBase in the root layout, so paths here are relative ("/events/").
import type { Metadata } from "next";
import { brandPreviewPath } from "./brand-share";
import { CONFIG } from "./config";

export const LIVE_CITIES = "Ahmedabad/Gandhinagar, Bhilwara, Delhi, Jaipur & Mumbai";   // the live cities (update when a city goes live)
export const HOME_TITLE = "Minglos – Social Meetups, Events & Things to Do Near You";
export const HOME_DESCRIPTION = `Discover local social meetups, weekend events, board games, group dinners and new experiences. Come solo, meet new people and make friends with Minglos.`;

export const SHARE_IMAGE = { url: CONFIG.siteUrl + brandPreviewPath("home"), width: 1200, height: 630, type: "image/jpeg", alt: `${CONFIG.brand}: hosted meetups for people coming solo` };
export const OPEN_GRAPH: NonNullable<Metadata["openGraph"]> = { type: "website", siteName: "Minglos", locale: "en_IN", images: [SHARE_IMAGE] };
export const TWITTER: NonNullable<Metadata["twitter"]> = { card: "summary_large_image", images: [{ url: SHARE_IMAGE.url, alt: SHARE_IMAGE.alt }] };

/** Title, description, canonical URL and share tags for a public page. path is the page's own address, e.g. "/events/".
 * Omit the title for the home page. */
export function pageMeta(o: { title?: string; description: string; path: string; image?: string; alt?: string }): Metadata {
  const full = o.title ? `${o.title} · ${CONFIG.brand}` : HOME_TITLE;
  const image = o.image ? { url: /^https:\/\//.test(o.image) ? o.image : CONFIG.siteUrl + o.image, width: 1200, height: 630, alt: o.alt ?? o.title ?? CONFIG.brand, type: "image/jpeg" } : SHARE_IMAGE;
  return {
    title: o.title ? o.title : { absolute: HOME_TITLE },
    description: o.description,
    ...(process.env.NEXT_PUBLIC_APP_ENV === "staging" ? { robots: { index: false, follow: false } } : {}),
    alternates: { canonical: CONFIG.siteUrl + o.path },
    openGraph: { ...OPEN_GRAPH, title: full, description: o.description, url: CONFIG.siteUrl + o.path, images: [image] },
    twitter: { ...TWITTER, title: full, description: o.description, images: [{ url: image.url, alt: image.alt }] },
  };
}

/** Home page: who we are, for Google (Organization + WebSite). */
export const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${CONFIG.siteUrl}/#org`, name: "Minglos", alternateName: CONFIG.brand, description: HOME_DESCRIPTION, url: `${CONFIG.siteUrl}/`,
      logo: `${CONFIG.siteUrl}/icons/icon-512.png`, email: CONFIG.email, contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: CONFIG.email, url: `${CONFIG.siteUrl}/safety/#contact` },
      sameAs: [CONFIG.instagram].filter((u) => /^https:\/\//.test(u)) },
    { "@type": "WebSite", "@id": `${CONFIG.siteUrl}/#site`, name: "Minglos", url: `${CONFIG.siteUrl}/`, inLanguage: "en-IN",
      publisher: { "@id": `${CONFIG.siteUrl}/#org` } },
  ],
};

/** JSON for a <script type="application/ld+json">, safe inside HTML ("<" can't close the tag). */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

/** A plain first line for the home page heading (the visible heading is made of moving words). */
export const HOME_H1 = "Social meetups and events for people coming solo";

export function breadcrumbs(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [{ name: "Minglos", path: "/" }, ...items].map(({ name, path }, i) => ({
      "@type": "ListItem", position: i + 1, name, item: CONFIG.siteUrl + path,
    })),
  };
}

/** Machine-readable listing of the same public links rendered to visitors. */
export function itemList(path: string, items: readonly { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org", "@type": "ItemList", "@id": CONFIG.siteUrl + path + "#list",
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, url: CONFIG.siteUrl + item.path })),
  };
}
export function webPage(o: { name: string; description: string; path: string }) {
  return { "@context": "https://schema.org", "@type": "WebPage", "@id": CONFIG.siteUrl + o.path + "#page",
    name: o.name, description: o.description, url: CONFIG.siteUrl + o.path, inLanguage: "en-IN",
    isPartOf: { "@id": CONFIG.siteUrl + "/#site" }, publisher: { "@id": CONFIG.siteUrl + "/#org" } };
}
