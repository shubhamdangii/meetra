import type { SupabaseClient } from "@supabase/supabase-js";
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
const visitorKey = "mg-audience-visitor-v1";
const sessionKey = "mg-audience-session-v1";
const optOutKey = "mg-audience-internal-v1";
const validUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export function isLikelyAnalyticsBot(userAgent: string, webdriver = false) {
  return webdriver || /bot|crawler|spider|slurp|headless|preview|facebookexternalhit|whatsapp\//i.test(userAgent);
}
export type AudienceSession = {id:string; at:number; source:Source};
export function nextAudienceSession(previous: unknown, now: number, source: Source, randomId: () => string): AudienceSession {
  const s = previous as Partial<AudienceSession> | null;
  return s && validUuid(s.id) && typeof s.at === "number" && now >= s.at && now-s.at < ttl && sources.includes(s.source as Source)
    ? {id:s.id,at:now,source:s.source as Source} : {id:randomId(),at:now,source};
}
export function audienceOptOut() {
  try { localStorage.setItem(optOutKey,"1"); return true; } catch { return false; }
}
export function audienceOptedOut() {
  try {
    if (new URLSearchParams(location.search).get("analytics") === "off") audienceOptOut();
    return localStorage.getItem(optOutKey) === "1";
  } catch { return true; }   // fail closed if storage is unavailable
}
function visitorId() {
  try {
    const existing=localStorage.getItem(visitorKey);
    if(validUuid(existing)) return existing;
    const value=crypto.randomUUID();
    localStorage.setItem(visitorKey,value);
    return value;
  } catch { return null; }
}
let checkedDevice: {key:string; promise:Promise<boolean>} | null=null;
export async function syncAudienceDevice(client: SupabaseClient | null, authId: string | null): Promise<boolean> {
  // Check all signed-in accounts, not only those with an unlocked Admin Desk.
  if(!conversionEnabled() || !client || isLikelyAnalyticsBot(navigator.userAgent,navigator.webdriver)) return true;
  const optedOut=audienceOptedOut();
  if (!authId) return optedOut;
  const visitor=visitorId();
  if(!visitor) return true;
  const checkKey=authId+":"+visitor;
  if(checkedDevice?.key!==checkKey){
    const promise=(async()=>{
      try {
        const {data,error}=await client.rpc("sync_audience_device",{p_visitor_id:visitor});
        if(error) throw error;
        if(data===true) audienceOptOut();
        return data!==false;
      } catch {
        if(checkedDevice?.key===checkKey) checkedDevice=null;
        return true; // uncertain authenticated role: never collect
      }
    })();
    checkedDevice={key:checkKey,promise};
  }
  return (await checkedDevice.promise) || optedOut || audienceOptedOut();
}
function audienceContext(path:string, city?:string) {
  const visitor=visitorId();
  if(!visitor) return null;
  try {
    const now=Date.now();
    const source=conversionSource(document.referrer,new URLSearchParams(location.search).get("utm_source") || "");
    const previous=JSON.parse(localStorage.getItem(sessionKey)||"null");
    const session=nextAudienceSession(previous,now,source,()=>crypto.randomUUID());
    localStorage.setItem(sessionKey,JSON.stringify(session));
    const landingCity=firstKnownCity(city,conversionCity(path),selectedCity());
    // Existing signup/request attribution stays compatible; no old aggregate visit write.
    sessionStorage.setItem(key,JSON.stringify({source:session.source,city:stored()?.city??landingCity,at:now}));
    return {visitor,session,city:landingCity};
  } catch { return null; }
}
let lastAudiencePage="";
export function resetAudiencePage(){lastAudiencePage="";}
export function recordAudienceActivity(client:SupabaseClient|null,authId:string|null,path:string,route:string,kind:"view"|"join",eventRef?:string,city?:string) {
  if(!client || !conversionEnabled() || document.visibilityState!=="visible" || audienceOptedOut() || isLikelyAnalyticsBot(navigator.userAgent,navigator.webdriver)) return;
  const pageKey=path+":"+route+":"+(eventRef||"");
  if(kind==="view"){
    if(lastAudiencePage===pageKey) return;
    lastAudiencePage=pageKey;
  }
  const resetFailed=()=>{if(kind==="view"&&lastAudiencePage===pageKey)lastAudiencePage="";};
  const context=audienceContext(path,city);
  if(!context){resetFailed();return;}
  const args={p_hit_id:crypto.randomUUID(),p_visitor_id:context.visitor,p_session_id:context.session.id,p_city:context.city,p_source:context.session.source,p_route:route,p_event_ref:eventRef??null,p_kind:kind};
  void (async()=>{
    if(await syncAudienceDevice(client,authId)){resetFailed();return;}
    // The server re-checks authorization and the internal-browser exclusion.
    if(!await retryAttributionWrite(()=>client.rpc("record_audience_hit",args),()=>conversionEnabled()&&!audienceOptedOut())) resetFailed();
  })().catch(resetFailed);
}
function currentAttributionSource(): Source {
  const a=stored();
  if(a) return a.source;
  try {
    const s=JSON.parse(localStorage.getItem(sessionKey)||"null") as AudienceSession|null;
    if(s&&validUuid(s.id)&&Date.now()>=s.at&&Date.now()-s.at<ttl&&sources.includes(s.source))return s.source;
  }catch{}
  return "direct_unknown";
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
  void retryAttributionWrite(() => client.rpc("record_conversion_signup",{p_city:firstKnownCity(selectedCity(), city, a?.city),p_source:currentAttributionSource()}));
}
export function recordConversionRequest(client: SupabaseClient, id: number) {
  if (!conversionEnabled()) return;
  const source = currentAttributionSource();
  void retryAttributionWrite(() => client.rpc("record_conversion_request",{p_request_id:id,p_source:source}));
}

