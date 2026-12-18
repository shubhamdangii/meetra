import "@/components/approved-ux.css";
import "./member-ui.css";
import "./account-event-controls.css";
import type { Metadata, Viewport } from "next";
import { Caveat, Inter, Manrope, Plus_Jakarta_Sans } from "next/font/google";
import { PublicEventLinks } from "@/components/PublicEventLinks";
import { getPublicHosts, getPublicMemories } from "@/lib/content-seo.server";
import { GOURANSH_LIVE_PLAN_REF } from "@/lib/eventAlbums";
import { getPublicEventSeo, getPublicMeetupCities } from "@/lib/event-seo.server";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { SiteAnalytics } from "@/components/SiteAnalytics";
import { AppProvider } from "@/components/AppProvider";
import { AuthProvider } from "@/components/AuthProvider";
import { Footer, Header } from "@/components/Chrome";
import { ScrollFX, ScrollProgress, ScrollUpFX } from "@/components/fx";
import { InstallBanner, PwaSetup } from "@/components/InstallApp";
import { NotificationsProvider } from "@/components/Notifications";
import { CONFIG } from "@/lib/config";
import { HOME_DESCRIPTION, HOME_TITLE, OPEN_GRAPH, TWITTER } from "@/lib/seo";

// Fonts are downloaded at build time and served from our own site (no Google Fonts requests from visitors).
// Keep the existing brand and hero, with Manrope headings and Inter for readable UI.
// All four are SIL Open Font License fonts, served locally by Next.js.
const brand = Plus_Jakarta_Sans({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-brand", display: "swap" });
const display = Manrope({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Inter({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-body", display: "swap" });
const hand = Caveat({ subsets: ["latin"], weight: ["600"], variable: "--font-hand", display: "swap", preload: false });

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const metadata: Metadata = {
  metadataBase: new URL(CONFIG.siteUrl),   // share and canonical links become full https://minglos.in addresses
  title: { default: HOME_TITLE, template: `%s · ${CONFIG.brand}` },
  description: HOME_DESCRIPTION,
  // Public domain ownership verification for Bing Webmaster Tools (production only).
  ...(process.env.NEXT_PUBLIC_APP_ENV === "staging" ? {} : { verification: { other: { "msvalidate.01": "FF573069AF6A22CFF5E8AF1E65DB9DCF" } } }),
  openGraph: { ...OPEN_GRAPH, title: HOME_TITLE, description: HOME_DESCRIPTION },
  twitter: { ...TWITTER, title: HOME_TITLE, description: HOME_DESCRIPTION },
  // a real image file: Google shows it next to minglos in search results (it can't use an inline SVG)
  icons: { icon: [{ url: `${BASE}/favicon.ico?v=2`, sizes: "any" }, { url: `${BASE}/favicon.svg?v=2`, type: "image/svg+xml" }, { url: `${BASE}/favicon-32x32.png?v=2`, sizes: "32x32", type: "image/png" }, { url: `${BASE}/favicon-192x192.png`, sizes: "192x192", type: "image/png" }], apple: `${BASE}/icons/apple-touch-icon.png?v=3` },
  referrer: "strict-origin-when-cross-origin",
  manifest: `${BASE}/manifest.webmanifest`,
  appleWebApp: { capable: true, title: CONFIG.brand, statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#304404", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-visual" };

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
    <html lang="en" className={`${brand.variable} ${display.variable} ${body.variable} ${hand.variable}`}>
      <head>
        {supabase && <link rel="preconnect" href={supabase} crossOrigin="anonymous" />}
        <link rel="stylesheet" href={`${BASE}/styles.css?v=full-20261216-low-priority`} />
        <link rel="stylesheet" href={`${BASE}/mobile.css?v=3`} />
        <link rel="stylesheet" href={`${BASE}/spacing-explore.css?v=3`} />
        <link rel="stylesheet" href={`${BASE}/mobile-discovery.css?v=19-footer`} />
        <link rel="stylesheet" href={`${BASE}/your-plans.css?v=1`} />
        <link rel="stylesheet" href={`${BASE}/customer-ux.css?v=4`} />
        <link rel="stylesheet" href={`${BASE}/typography.css?v=1`} />
        <link rel="stylesheet" href={`${BASE}/free-booking.css?v=1`} />
        <link rel="stylesheet" href={`${BASE}/responsive-wrap.css?v=1`} />
        <link rel="stylesheet" href={`${BASE}/brand.css?v=3`} />
        {process.env.NODE_ENV === "production" && <meta httpEquiv="Content-Security-Policy" content={CSP} />}
      </head>
      <body>
        <a className="skip-to-content" href="#main">Skip to content</a>
        <AuthProvider>
          <PublicEventLinks events={eventPaths} hosts={hostPaths} memories={memoryPaths}>
          <AppProvider>
          <NotificationsProvider>
            <ScrollProgress />
            <ScrollFX />
            <SiteAnalytics />
            <GoogleAnalytics />
            <ScrollUpFX />
            <Header />
            <main id="main" tabIndex={-1}>{children}</main>
            <Footer meetupCities={cities.map(({ slug, name }) => ({ slug, name }))} />
            <PwaSetup />
            <InstallBanner />
          </NotificationsProvider>
          </AppProvider>
          </PublicEventLinks>
        </AuthProvider>
      </body>
    </html>
  );
}

