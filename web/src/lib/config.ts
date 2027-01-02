/* =========================================================
   SITE SETTINGS - change the brand, cities and contact here.
   Everything on every page reads from this file.
   ========================================================= */
// A staging build must explicitly identify its own backend and site. Never fall back to production.
export const IS_STAGING = process.env.NEXT_PUBLIC_APP_ENV === "staging";
const stageUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const stageKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const stageSite = process.env.NEXT_PUBLIC_SITE_URL ?? "";
function stagingConfigValid() {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/i.test(stageUrl) || stageUrl.includes("eqzwolwhecotwiphmjrd")) return false;
  try {
    const site = new URL(stageSite);
    if (site.protocol !== "https:" || site.hostname === "minglos.in" || site.hostname === "www.minglos.in" || site.username || site.password) return false;
    if (stageKey.startsWith("sb_publishable_")) return true;
    const payload = JSON.parse(atob(stageKey.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
    return payload.role === "anon" && payload.ref === new URL(stageUrl).hostname.split(".")[0];
  } catch { return false; }
}
if (IS_STAGING && !stagingConfigValid()) throw new Error("STAGING: a separate Supabase URL, matching public key and staging website URL are required.");

export const CONFIG: {
  brand: string; tagline: string; whatsapp: string; email: string; instagram: string; whatsappCommunity: string;
  defaultCity: string; cities: Record<string, { name: string; tag: string; live: boolean; description?: string; image_url?: string | null; timezone?: string; latitude?: number | null; longitude?: number | null }>;
  showSampleNotice: boolean; samplePlans: boolean; siteUrl: string; supabaseUrl: string; supabaseAnonKey: string; loginWithGoogle: boolean; googleClientId: string; loginWithWhatsApp: boolean; mobileVerification: boolean; vapidPublicKey: string;
} = {
  brand: "minglos",                 // shown as "minglos." everywhere
  tagline: "Hosted meetups for people coming solo.",
  whatsapp: process.env.NEXT_PUBLIC_MINGLOS_WHATSAPP || "",        // your WhatsApp number with country code, no +
  email: "support.minglos@gmail.com",
  instagram: "https://instagram.com/minglos.in",
  whatsappCommunity: "https://chat.whatsapp.com/",

  defaultCity: "",
  cities: {},

  // Set to false once you replace the sample reviews/stories with real ones.
  showSampleNotice: true,

  // LAUNCH SWITCH. true = the website also shows the example plans written in data.ts
  // (a plan almost every day). Set to false at launch so ONLY the plans your team adds
  // in Admin → Launch plans are shown, i.e. only plans that will really happen.
  samplePlans: false,   // real events only now (no made-up dates or seat counts); the examples still show in "Pick an event"

  siteUrl: IS_STAGING ? stageSite.replace(/\/$/, "") : "https://minglos.in",   // used for the sitemap and search engines

  /* ---------- LOGIN (Supabase) ----------
     From Supabase → Project Settings → API.
     ✅ SAFE to put here (the site is public): the Project URL and the
        "anon" / "publishable" key. They can only do what the database's
        security rules allow.
     ❌ NEVER put the "service_role" / "secret" key, the database password
        or any payment key in this file or anywhere in this repo.
     Leave both empty and login stays switched off. */
  supabaseUrl: IS_STAGING ? stageUrl : process.env.NEXT_PUBLIC_SUPABASE_URL || "https://eqzwolwhecotwiphmjrd.supabase.co",          // e.g. "https://abcdefgh.supabase.co"
  supabaseAnonKey: IS_STAGING ? stageKey : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVxendvbHdoZWNvdHdpcGhtanJkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyMzcwMDQsImV4cCI6MjExMDgxMzAwNH0.vLSh3R25fNUzIN9UJ_VMlrd1KU_PWATJyQzy03HO-5w",      // e.g. "eyJhbGciOi…" or "sb_publishable_…"
  loginWithGoogle: !IS_STAGING || process.env.NEXT_PUBLIC_STAGING_GOOGLE_LOGIN === "true",
  // Google OAuth "Client ID" (public, safe to share; the client SECRET never goes here). On the live domain the
  // Google button talks to Google directly, so Google's screen says "minglos.in" instead of the Supabase address.
  googleClientId: IS_STAGING ? "" : "992008775171-ldqvv337belj45mo7b56bjkk521vg4sf.apps.googleusercontent.com",
  vapidPublicKey: IS_STAGING ? "" : "BD0VsBuhWW5t20gjGrNrx9CPhYd1as12jZESKk93XrUdIWD_uWhnyMU90-i79-6F8T9NBgOS4EqKefNG7KS2Cl8", // public half of the admin push key (safe to share; the private half is a Supabase secret)
  mobileVerification: IS_STAGING ? process.env.NEXT_PUBLIC_STAGING_WHATSAPP_LOGIN === "true" : process.env.NEXT_PUBLIC_PRODUCTION_WHATSAPP_LOGIN === "true" && (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://eqzwolwhecotwiphmjrd.supabase.co").replace(/\/$/, "") === "https://eqzwolwhecotwiphmjrd.supabase.co",
  loginWithWhatsApp: IS_STAGING ? process.env.NEXT_PUBLIC_STAGING_WHATSAPP_LOGIN === "true" : process.env.NEXT_PUBLIC_PRODUCTION_WHATSAPP_LOGIN === "true" && (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://eqzwolwhecotwiphmjrd.supabase.co").replace(/\/$/, "") === "https://eqzwolwhecotwiphmjrd.supabase.co", // production flag stays OFF until the signed hook, rate limits and real test OTP are verified
  // Renflair receives signed Auth hook requests server-side; no provider credential belongs in this bundle.
};
