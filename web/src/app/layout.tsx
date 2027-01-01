import "@/components/approved-ux.css";
import "./member-ui.css";
import "./account-event-controls.css";
import "./site-polish.css";
import "./mobile-modern.css";
import "./reference-mobile.css";
import "./reference-pages-mobile.css";
import "./customer-simple-mobile.css";
import "./customer-unified.css";
import type { Metadata, Viewport } from "next";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Caveat, Inter, Manrope, Montserrat, Plus_Jakarta_Sans, Poppins, Urbanist } from "next/font/google";
import { PublicEventLinks } from "@/components/PublicEventLinks";
import { getPublicHosts, getPublicMemories } from "@/lib/content-seo.server";
import { GOURANSH_LIVE_PLAN_REF } from "@/lib/eventAlbums";
import { getPublicEventSeo, getPublicMeetupCities } from "@/lib/event-seo.server";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { SiteAnalytics } from "@/components/SiteAnalytics";
import { AppProvider } from "@/components/AppProvider";
import { AuthProvider } from "@/components/AuthProvider";
import { Footer, Header } from "@/components/Chrome";
import { InstallBanner, PwaSetup } from "@/components/InstallApp";
import { NotificationsProvider } from "@/components/Notifications";
import { CONFIG, IS_STAGING } from "@/lib/config";
import { HOME_DESCRIPTION, HOME_TITLE, OPEN_GRAPH, TWITTER } from "@/lib/seo";

// Fonts are downloaded at build time and served from our own site (no Google Fonts requests from visitors).
// Keep the existing brand and hero, with Manrope headings and Inter for readable UI.
// The customer theme shares Montserrat and Urbanist; staff keeps its existing fonts.
const brand = Plus_Jakarta_Sans({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-brand", display: "swap", preload: false });
const display = Manrope({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Inter({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-body", display: "swap", preload: false });
const homeHeading = Montserrat({ subsets: ["latin"], variable: "--font-home-heading", display: "swap", preload: false });
const homeBody = Urbanist({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-home-body", display: "swap", preload: false });
const footerFont = Poppins({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-footer", display: "swap", preload: false });
const hand = Caveat({ subsets: ["latin"], weight: ["600"], variable: "--font-hand", display: "swap", preload: false });

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
// The generated release is shared by every exported HTML page and sw.js.
const APP_BUILD = (() => {
  try {
    const data = JSON.parse(readFileSync(path.join(process.cwd(), "public/app-version.json"), "utf8"));
    return typeof data.build === "string" && /^\d+-[0-9a-z]+$/.test(data.build) ? data.build : undefined;
  } catch { return undefined; } // dev and older test exports do not require a release marker
})();
export const metadata: Metadata = {
  ...(IS_STAGING ? { robots: { index: false, follow: false } } : {}),
  metadataBase: new URL(CONFIG.siteUrl),   // share and canonical links become full https://minglos.in addresses
  title: { default: HOME_TITLE, template: `%s · ${CONFIG.brand}` },
  description: HOME_DESCRIPTION,
  // Public domain ownership verification for Bing Webmaster Tools (production only).
  ...(process.env.NEXT_PUBLIC_APP_ENV === "staging" ? {} : { verification: { other: { "msvalidate.01": "FF573069AF6A22CFF5E8AF1E65DB9DCF" } } }),
  openGraph: { ...OPEN_GRAPH, title: HOME_TITLE, description: HOME_DESCRIPTION },
  twitter: { ...TWITTER, title: HOME_TITLE, description: HOME_DESCRIPTION },
  // a real image file: Google shows it next to minglos in search results (it can't use an inline SVG)
  icons: { icon: [{ url: `${BASE}/favicon.ico?v=4`, sizes: "any" }, { url: `${BASE}/favicon.svg?v=4`, type: "image/svg+xml" }, { url: `${BASE}/favicon-32x32.png?v=4`, sizes: "32x32", type: "image/png" }, { url: `${BASE}/favicon-192x192.png`, sizes: "192x192", type: "image/png" }], apple: `${BASE}/icons/apple-touch-icon.png?v=4` },
  referrer: "strict-origin-when-cross-origin",
  manifest: `${BASE}/manifest.webmanifest?v=4`,
  appleWebApp: { capable: true, title: CONFIG.brand, statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#234a85", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-visual" };

// Content Security Policy: the browser refuses anything not listed here (blocks injected
// scripts, unknown trackers, framing tricks). GitHub Pages can't send security headers,
// so it goes in a <meta> tag. Only in production builds (the dev server needs eval).
const supabase = CONFIG.supabaseUrl.replace(/\/$/, "");
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://*.razorpay.com https://www.googletagmanager.com",   // Next.js startup data + Razorpay Checkout
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://*.googleusercontent.com https://tile.openstreetmap.org https://*.razorpay.com https://www.google-analytics.com https://*.google-analytics.com",
  "font-src 'self'",
  `connect-src 'self' ${supabase} ${supabase.replace("https://", "wss://")} https://*.razorpay.com https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.googletagmanager.com`,
  `media-src 'self' blob: ${supabase}`,   // Secret Santa gift-opening videos (private, signed links)
  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://*.razorpay.com https://maps.google.com https://www.google.com",   // payment window + exact-location map
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [events, hosts, memories, cities] = await Promise.all([getPublicEventSeo(), getPublicHosts(), getPublicMemories(), getPublicMeetupCities()]);
  const eventPaths = Object.fromEntries(events.map(event => [event.id, event.path]));
  const hostPaths = Object.fromEntries(hosts.map(host => [host.id, host.path]));
  const memoryPaths = { [GOURANSH_LIVE_PLAN_REF]: "/past/goransh-live/", ...Object.fromEntries(memories.map(memory => [memory.id, memory.path])) };
  return (
    <html lang="en" className={`${brand.variable} ${display.variable} ${body.variable} ${hand.variable} ${homeHeading.variable} ${homeBody.variable} ${footerFont.variable}`}>
      <head>
        {APP_BUILD && <meta name="minglos-build" content={APP_BUILD} />}
        {supabase && <link rel="preconnect" href={supabase} crossOrigin="anonymous" />}
        <link rel="stylesheet" href={`${BASE}/site.css?v=${process.env.GITHUB_SHA?.slice(0, 12) || "local"}`} />
        {process.env.NODE_ENV === "production" && <meta httpEquiv="Content-Security-Policy" content={CSP} />}
      </head>
      <body>
        {IS_STAGING && <div role="status" style={{background:"#153457",color:"#fff",textAlign:"center",padding:"6px 10px",fontSize:12}}>STAGING · Test environment · Test bookings only · Do not transfer money</div>}
        <a className="skip-to-content" href="#main">Skip to content</a>
        <AuthProvider>
          <PublicEventLinks events={eventPaths} hosts={hostPaths} memories={memoryPaths}>
          <AppProvider>
          <NotificationsProvider>
            <SiteAnalytics />
            {!IS_STAGING && <GoogleAnalytics />}
            <Header />
            <main id="main" tabIndex={-1}>{children}</main>
            <Footer copyrightYear={new Date().getFullYear()} meetupCities={cities.map(({ slug, name }) => ({ slug, name }))} />
            {!IS_STAGING && <PwaSetup />}
            {!IS_STAGING && <InstallBanner />}
          </NotificationsProvider>
          </AppProvider>
          </PublicEventLinks>
        </AuthProvider>
      </body>
    </html>
  );
}


