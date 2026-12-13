/** Only fixed metric names and coarse routes leave the browser; no search terms, URLs, IDs or user identity. */
import { CONFIG } from "./config";
export type SiteMetric = "page_view" | "lcp_ms" | "interaction_ms" | "cls_milli" | "referral_search" | "referral_ai" | "booking_request" | "booking_payment";
export const searchReferral = (referrer: string): "referral_search" | "referral_ai" | null => {
  let host: string;
  try { host = new URL(referrer).hostname.toLowerCase(); } catch { return null; }
  const is = (domain: string) => host === domain || host.endsWith("." + domain);
  if (["chatgpt.com","chat.openai.com","perplexity.ai","gemini.google.com","copilot.microsoft.com","claude.ai"].some(is)) return "referral_ai";
  if (["google.com","google.co.in","bing.com","duckduckgo.com","search.yahoo.com","brave.com"].some(is)) return "referral_search";
  return null;
};
export function reportSiteMetric(route: string, metric: SiteMetric, value?: number) {
  if (typeof navigator === "undefined" || !(process.env.NEXT_PUBLIC_APP_ENV === "staging" || process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED === "true") || !CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey || navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return;
  void fetch(CONFIG.supabaseUrl.replace(/\/$/,"")+"/rest/v1/rpc/record_site_metric", {
    method: "POST", keepalive: true, credentials: "omit", referrerPolicy: "no-referrer",
    headers: { "Content-Type":"application/json", apikey: CONFIG.supabaseAnonKey, Authorization: "Bearer " + CONFIG.supabaseAnonKey },
    body: JSON.stringify({ p_route: route, p_metric: metric, p_milliseconds: value === undefined ? null : Math.min(60000, Math.max(0, Math.round(value))) })
  }).catch(() => {});
}
/** CLS is the largest session window, not the sum of all page shifts. */
export function clsWindow(entries: readonly { startTime: number; value: number; hadRecentInput: boolean }[]) {
  let largest = 0, first = -1, last = -1, score = 0;
  for (const entry of entries) {
    if (entry.hadRecentInput) continue;
    if (first < 0 || entry.startTime - last >= 1000 || entry.startTime - first >= 5000) { first = entry.startTime; score = 0; }
    last = entry.startTime;
    score += entry.value;
    largest = Math.max(largest, score);
  }
  return largest;
}
