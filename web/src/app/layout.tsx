import type { Metadata, Viewport } from "next";
import { Caveat, Plus_Jakarta_Sans } from "next/font/google";
import { AppProvider } from "@/components/AppProvider";
import { AuthProvider } from "@/components/AuthProvider";
import { Footer, Header } from "@/components/Chrome";
import { ScrollFX, ScrollProgress, ScrollUpFX } from "@/components/fx";
import { InstallBanner, PwaSetup } from "@/components/InstallApp";
import { NotificationsProvider } from "@/components/Notifications";
import { CONFIG } from "@/lib/config";

// Fonts are downloaded at build time and served from our own site (no Google Fonts requests from visitors).
// Plus Jakarta Sans for everything, Caveat for sticker captions. Both free Google Fonts (SIL Open Font License).
const display = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], style: ["normal", "italic"], variable: "--font-display", display: "swap" });
const hand = Caveat({ subsets: ["latin"], weight: ["600"], variable: "--font-hand", display: "swap", preload: false });

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const live = "India";

export const metadata: Metadata = {
  title: { default: `${CONFIG.brand} · Hosted meetups in ${live}`, template: `%s · ${CONFIG.brand}` },
  description: `Small hosted meetups for people coming solo: dinners, games nights, walks, sports and trips in ${live}.`,
  openGraph: { title: `${CONFIG.brand} · Hosted meetups for people coming solo`, description: "100+ small hosted plans every month. Come alone, leave with a group chat." },
  icons: { apple: `${BASE}/icons/apple-touch-icon.png`, icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='24' fill='%235E6B3B'/><text x='50' y='72' font-size='64' text-anchor='middle' fill='%23F6F3EC' font-family='Arial' font-weight='900'>m</text></svg>" },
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
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://*.razorpay.com",   // Next.js startup data + Razorpay Checkout
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://*.googleusercontent.com https://tile.openstreetmap.org https://*.razorpay.com",
  "font-src 'self'",
  `connect-src 'self' ${supabase} ${supabase.replace("https://", "wss://")} https://*.razorpay.com`,
  `media-src 'self' blob: ${supabase}`,   // Secret Santa gift-opening videos (private, signed links)
  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://*.razorpay.com https://maps.google.com https://www.google.com",   // payment window + exact-location map
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${hand.variable}`}>
      <head>
        <link rel="stylesheet" href={`${BASE}/styles.css?v=full-20261208-host-wizard`} />
        <link rel="stylesheet" href={`${BASE}/mobile.css?v=3`} />
        <link rel="stylesheet" href={`${BASE}/spacing-explore.css?v=3`} />
        <link rel="stylesheet" href={`${BASE}/mobile-discovery.css?v=7`} />
        <link rel="stylesheet" href={`${BASE}/your-plans.css?v=1`} />
        <link rel="stylesheet" href={`${BASE}/customer-ux.css?v=1`} />
        {process.env.NODE_ENV === "production" && <meta httpEquiv="Content-Security-Policy" content={CSP} />}
      </head>
      <body>
        <a className="skip-to-content" href="#main">Skip to content</a>
        <AuthProvider>
          <AppProvider>
          <NotificationsProvider>
            <ScrollProgress />
            <ScrollFX />
            <ScrollUpFX />
            <Header />
            <main id="main" tabIndex={-1}>{children}</main>
            <Footer />
            <PwaSetup />
            <InstallBanner />
          </NotificationsProvider>
          </AppProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
