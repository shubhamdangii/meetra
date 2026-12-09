// Search and share tags in one place: every public page gets its own title, description, canonical URL and
// share preview (WhatsApp, Instagram, X), all with the same minglos share image. The site address comes from
// metadataBase in the root layout, so paths here are relative ("/events/").
import type { Metadata } from "next";
import { CONFIG } from "./config";

export const LIVE_CITIES = "Ahmedabad, Jaipur & Bhilwara";   // the live cities (update when a city goes live)
export const HOME_TITLE = `${CONFIG.brand} · Meetups for people coming solo in ${LIVE_CITIES}`;
export const HOME_DESCRIPTION = `Small hosted meetups for people coming solo in Ahmedabad, Gandhinagar, Jaipur and Bhilwara: dinners, game nights, walks, sports and trips. Come alone, leave with a group.`;

export const SHARE_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: `${CONFIG.brand}: hosted meetups for people coming solo` };
export const OPEN_GRAPH: NonNullable<Metadata["openGraph"]> = { type: "website", siteName: CONFIG.brand, locale: "en_IN", images: [SHARE_IMAGE] };
export const TWITTER: NonNullable<Metadata["twitter"]> = { card: "summary_large_image", images: [SHARE_IMAGE.url] };

/** Title, description, canonical URL and share tags for a public page. path is the page's own address, e.g. "/events/".
 *  No title = the home page. Pages whose content depends on ?id= (event, host, game) don't use this: one canonical
 *  for all of them would tell Google they are the same page. */
export function pageMeta(o: { title?: string; description: string; path: string }): Metadata {
  const full = o.title ? `${o.title} · ${CONFIG.brand}` : HOME_TITLE;
  return {
    title: o.title ? o.title : { absolute: HOME_TITLE },
    description: o.description,
    alternates: { canonical: o.path },
    openGraph: { ...OPEN_GRAPH, title: full, description: o.description, url: o.path },
    twitter: { ...TWITTER, title: full, description: o.description },
  };
}

/** Home page: who we are, for Google (Organization + WebSite). */
export const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${CONFIG.siteUrl}/#org`, name: CONFIG.brand, url: `${CONFIG.siteUrl}/`,
      logo: `${CONFIG.siteUrl}/icons/icon-512.png`, email: CONFIG.email,
      sameAs: [CONFIG.instagram].filter((u) => /^https:\/\//.test(u)) },
    { "@type": "WebSite", "@id": `${CONFIG.siteUrl}/#site`, name: CONFIG.brand, url: `${CONFIG.siteUrl}/`, inLanguage: "en-IN",
      publisher: { "@id": `${CONFIG.siteUrl}/#org` } },
  ],
};

/** JSON for a <script type="application/ld+json">, safe inside HTML ("<" can't close the tag). */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

/** A plain first line for the home page heading (the visible heading is made of moving words). */
export const HOME_H1 = `Meetups for people coming solo in ${LIVE_CITIES}.`;
