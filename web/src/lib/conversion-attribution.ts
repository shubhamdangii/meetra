import type { SupabaseClient } from "@supabase/supabase-js";
import { CONFIG } from "./config";
import { BROWSING_CITY_KEY } from "./browsing-city";
import { store } from "./store";
const sources = ["google","other_search","chatgpt","gemini","perplexity","other_ai","district","bookmyshow","social","whatsapp","referral","direct_unknown"] as const;
type Source = typeof sources[number];
const key = "mg-source-city-v1";
const ttl = 30 * 60_000;
const aliases: Record<string,Source> = { google:"google", bing:"other_search", duckduckgo:"other_search", chatgpt:"chatgpt", "chatgpt.com":"chatgpt", openai:"chatgpt", gemini:"gemini", perplexity:"perplexity", claude:"other_ai", copilot:"other_ai", district:"district", bookmyshow:"bookmyshow", bms:"bookmyshow", instagram:"social", facebook:"social", linkedin:"social", whatsapp:"whatsapp" };
export function conversionSource(referrer: string, campaign = ""): Source {
  const tagged = aliases[campaign.toLowerCase().trim()];
  if (tagged && Object.prototype.hasOwnProperty.call(aliases,campaign.toLowerCase().trim())) return tagged;
  let host: string;
  try { host = new URL(referrer).hostname.toLowerCase(); } catch { return "direct_unknown"; }
  const is = (...domains:string[]) => domains.some(d => host === d || host.endsWith("." + d));
  if (is("chatgpt.com","chat.openai.com")) return "chatgpt";
  if (is("gemini.google.com")) return "gemini";
  if (is("perplexity.ai")) return "perplexity";
  if (is("claude.ai","copilot.microsoft.com")) return "other_ai";
  if (is("google.com","google.co.in")) return "google";
  if (is("bing.com","duckduckgo.com","search.yahoo.com","search.brave.com")) return "other_search";
  if (is("district.in")) return "district";
  if (is("bookmyshow.com")) return "bookmyshow";
  if (is("whatsapp.com","wa.me")) return "whatsapp";
  if (is("instagram.com","facebook.com","linkedin.com","x.com","twitter.com")) return "social";
  if (is("minglos.in","github.io")) return "direct_unknown";
  return "referral";
}
export function conversionCity(path: string): string {
  return path.match(/^\/meetups\/([a-z0-9-]{1,60})(?:\/|$)/)?.[1] ?? "unknown";
}
/** Keep Ahmedabad/Gandhinagar in one reporting bucket; never infer location from GPS. */
export function reportingCity(city: unknown): string {
  if (city === "gandhinagar" || city === "ahmedabad-gandhinagar") return "ahmedabad";
  return typeof city === "string" && /^[a-z0-9-]{1,60}$/.test(city) ? city : "unknown";
}
export function firstKnownCity(...values: unknown[]): string {
  return values.map(reportingCity).find(city => city !== "unknown") ?? "unknown";
}
function selectedCity() { return store.get<unknown>(BROWSING_CITY_KEY, null); }
export function conversionEnabled() {
  return typeof navigator !== "undefined" && (process.env.NEXT_PUBLIC_APP_ENV === "staging" || process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED === "true") && navigator.doNotTrack !== "1" && !(navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl;
}
type Attribution = {source: Source; city: string; at: number};
function stored(): Attribution | null {
  try {
    const a = JSON.parse(sessionStorage.getItem(key) || "null") as Attribution | null;
    return a && Date.now()-a.at < ttl && Date.now() >= a.at && sources.includes(a.source) && /^[a-z0-9-]{1,60}$/.test(a.city) ? a : null;
  } catch { return null; }
}
export function recordConversionVisit(path: string) {
  if (!conversionEnabled() || stored() || !CONFIG.supabaseUrl || !CONFIG.supabaseAnonKey) return;
  const a: Attribution = {source: conversionSource(document.referrer,new URLSearchParams(location.search).get("utm_source") || ""), city: firstKnownCity(conversionCity(path), selectedCity()), at: Date.now()};
  try { sessionStorage.setItem(key,JSON.stringify(a)); } catch { return; }
  void fetch(CONFIG.supabaseUrl.replace(/\/$/,"")+"/rest/v1/rpc/record_conversion_visit", {
    method:"POST",credentials:"omit",keepalive:true,referrerPolicy:"no-referrer",
    headers:{"Content-Type":"application/json",apikey:CONFIG.supabaseAnonKey,Authorization:"Bearer "+CONFIG.supabaseAnonKey},
    body:JSON.stringify({p_city:a.city,p_source:a.source})
  }).catch(()=>{});
}
/** Request attribution deduplicates by request id and checks ownership, so one retry is safe. Visits are not retried; signups are idempotent by account. */
export async function retryAttributionWrite(write: () => PromiseLike<{error: unknown}>, enabled: () => boolean = conversionEnabled) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!enabled()) return false;
    try { if (!(await write()).error) return true; } catch { /* retry one idempotent write */ }
  }
  return false;
}
export function recordConversionSignup(client: SupabaseClient, city?: string|null) {
  if (!conversionEnabled()) return;
  const a = stored();
  void retryAttributionWrite(() => client.rpc("record_conversion_signup",{p_city:firstKnownCity(selectedCity(), city, a?.city),p_source:a?.source || "direct_unknown"}));
}
export function recordConversionRequest(client: SupabaseClient, id: number) {
  if (!conversionEnabled()) return;
  const source = stored()?.source || "direct_unknown";
  void retryAttributionWrite(() => client.rpc("record_conversion_request",{p_request_id:id,p_source:source}));
}
