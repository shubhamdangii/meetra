/** Optional GA4: only consented, coarse, explicitly allowlisted events. */
import { conversionSource, conversionCity, reportingCity } from "./conversion-attribution";
import { CITY_CATEGORY_LABELS } from "./city-seo";
export const MEASUREMENT_ID = "G-D3HJGC1K87";
export const GA_PREFERENCE = "mg-ga4-consent-v1";
export const GA_CHANGED = "mg-ga4-consent-change";
const publicRoutes: Record<string,string> = {"":"home",events:"explore",e:"event",event:"event",meetups:"explore",guides:"guides",swipe:"discover",discover:"discover",games:"games",game:"game",past:"past",about:"about",hosts:"hosts",merch:"merch",partners:"partners"};
export function gaRoute(pathname: string): string | null {
  const [first="",second] = pathname.split("/").filter(Boolean);
  if (first==="events" && second) return "event";
  if (first==="games" && second) return "game";
  return Object.hasOwn(publicRoutes,first) ? publicRoutes[first] : null;
}
const cities = new Set(["ahmedabad","bhilwara","delhi","jaipur","mumbai"]);
const publicTopics = new Set(["strangers","make-friends","blind-date","couples","solo","weekend",...Object.keys(CITY_CATEGORY_LABELS)]);
/** Keep the exact canonical landing path only for known public SEO collections. Never send event IDs, private routes, query strings or arbitrary path parts. */
export function gaPublicPath(pathname: string): string | null {
  const route = gaRoute(pathname);
  if (!route) return null;
  const match = pathname.match(/^\/meetups\/([a-z-]+)(?:\/([a-z-]+))?\/?$/);
  if (match && cities.has(match[1]) && (!match[2] || publicTopics.has(match[2]))) return `/meetups/${match[1]}/${match[2] ? match[2] + "/" : ""}`;
  return route === "home" ? "/" : `/${route}/`;
}
export const gaCity = (city?: string | null) => { const normalized = reportingCity(city); return cities.has(normalized) ? normalized : "unknown"; };
export function gaPageCity(path: string, selected?: string | null) { const city = gaCity(conversionCity(path)); return city === "unknown" ? gaCity(selected) : city; }
export function gaPrivacyAllowed(n: Pick<Navigator,"doNotTrack"> & {globalPrivacyControl?:boolean}) { return n.doNotTrack !== "1" && !n.globalPrivacyControl; }
export function gaPreference(): "allow" | "decline" | null {
  try { const value = localStorage.getItem(GA_PREFERENCE); return value === "allow" || value === "decline" ? value : null; } catch { return null; }
}
export function gaAvailable() { return typeof window !== "undefined" && location.hostname === "minglos.in" && process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED === "true" && gaPrivacyAllowed(navigator); }
export function setGaPreference(value: "allow" | "decline") {
  try { localStorage.setItem(GA_PREFERENCE,value); } catch {}
  if(value==="decline"){disableGa();try{sessionStorage.removeItem("mg-ga4-signup-pending");sessionStorage.removeItem(signupKey);}catch{}}
  window.dispatchEvent(new Event(GA_CHANGED));
}
type GAWindow = Window & {dataLayer?: unknown[]; gtag?: (...args: unknown[])=>void; "ga-disable-G-D3HJGC1K87"?:boolean};
const gaWindow = () => window as GAWindow;
let configured=false, currentRoute="", currentPath="/", currentCity="unknown", source="direct_unknown";
const signupKey="mg-ga4-signup-pending-v2";
const signupSeenKey="mg-ga4-signup-seen-v2";
const signupWindowMs=30*60_000;
export function gaSource(referrer:string, campaign:string) {
  const tag=campaign.toLowerCase().trim();
  let host="";try{host=new URL(referrer).hostname.toLowerCase();}catch{}
  if(tag==="instagram"||host==="instagram.com"||host.endsWith(".instagram.com"))return "instagram";
  if(tag==="facebook"||host==="facebook.com"||host.endsWith(".facebook.com"))return "facebook";
  return conversionSource(referrer,campaign);
}
const medium=()=>source==="google"||source==="other_search"?"organic":source==="instagram"||source==="facebook"||source==="social"?"social":source==="direct_unknown"?"(none)":"referral";
const params = () => ({page_location:"https://minglos.in"+currentPath,page_title:currentRoute,page_referrer:"",minglos_city:currentCity,minglos_source:source,campaign_source:source==="direct_unknown"?"(direct)":source,campaign_medium:medium()});
export function disableGa() { if(typeof window!=="undefined") gaWindow()["ga-disable-G-D3HJGC1K87"]=true; }
function consented() { return gaAvailable() && gaPreference()==="allow"; }
export function configureGa(route: string, city: string) {
  if(!consented() || !gaRoute(location.pathname) || document.visibilityState!=="visible") { disableGa(); return false; }
  const path=gaPublicPath(location.pathname);
  if (!path || gaRoute(location.pathname)!==route) { disableGa(); return false; }
  const w=gaWindow();
  currentRoute=route; currentPath=path; currentCity=gaCity(city);
  w["ga-disable-G-D3HJGC1K87"]=false;
  if(!configured) {
    source=gaSource(document.referrer,new URLSearchParams(location.search).get("utm_source")||"");
    w.dataLayer=w.dataLayer||[];
    w.gtag=function(){ w.dataLayer!.push(arguments); };
    w.gtag("consent","default",{analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
    w.gtag("js",new Date());
    w.gtag("config",MEASUREMENT_ID,{...params(),send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});
    const script=document.createElement("script"); script.async=true; script.src="https://www.googletagmanager.com/gtag/js?id="+MEASUREMENT_ID; script.referrerPolicy="no-referrer"; document.head.appendChild(script);
    configured=true;
  } else w.gtag?.("set",params());
  return true;
}
type AnalyticsEvent = "page_view" | "meetup_view" | "sign_up" | "seat_request" | "seat_rebook" | "seat_cancel" | "payment_confirmed" | "discover_vote" | "discover_pass" | "discover_save" | "discover_undo" | "game_start";
export function gaEvent(event: AnalyticsEvent, city?: string | null) {
  if(!configured || !consented() || gaRoute(location.pathname)!==currentRoute || gaPublicPath(location.pathname)!==currentPath || gaWindow()["ga-disable-G-D3HJGC1K87"]) return;
  gaWindow().gtag?.("event",event,{...params(),minglos_city:gaCity(city ?? currentCity),send_to:MEASUREMENT_ID});
}

/** Deduplicate a fresh verified account across tabs without storing or sending account IDs.
 * Only the creation time is used locally, within the same 30-minute window. */
function freshSignup(at: number, now=Date.now()) {
  return Number.isFinite(at) && at>0 && now>=at && now-at<signupWindowMs;
}
function signupReady() {
  return configured && consented() && gaRoute(location.pathname)===currentRoute &&
    gaPublicPath(location.pathname)===currentPath && !gaWindow()["ga-disable-G-D3HJGC1K87"] &&
    typeof gaWindow().gtag==="function";
}
export async function queueGaSignup(createdAt: number) {
  if(!consented() || !freshSignup(createdAt))return;
  try{sessionStorage.setItem(signupKey,String(createdAt));await flushGaSignup();}catch{}
}
export async function flushGaSignup() {
  if(!signupReady())return;
  const send=()=>{
    if(!signupReady())return;
    try{
      const at=Number(sessionStorage.getItem(signupKey));
      const now=Date.now();
      if(!freshSignup(at,now)){sessionStorage.removeItem(signupKey);return;}
      let seen: number[]=[];
      try {
        const stored: unknown=JSON.parse(localStorage.getItem(signupSeenKey)||"[]");
        if(Array.isArray(stored))seen=stored.filter((value):value is number=>typeof value==="number"&&freshSignup(value,now));
      }catch{}
      if(!seen.includes(at)){
        // Claim before sending; Web Locks serializes the claim across supported browsers.
        localStorage.setItem(signupSeenKey,JSON.stringify([...seen,at].slice(-64)));
        gaEvent("sign_up");
      }
      sessionStorage.removeItem(signupKey);
    }catch{}
  };
  try{
    if(navigator.locks?.request)await navigator.locks.request("mg-ga4-signup-v2",send);
    else send();
  }catch{}
}
