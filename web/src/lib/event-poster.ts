import QRCode from "qrcode";
import { cityName } from "./events";
import { publicAreaLabel } from "./geo";
import { publicEventLink } from "./event-sharing";

export type PosterEvent = {
  plan_ref: string; title: string; city_slug: string; area: string;
  starts_at: string; ends_at: string; booking_closes_at: string;
  price: number; price_type: string; status: string; display_status: string;
  is_active?: boolean; audience?: string;
};
export const POSTER_WIDTH = 2480;
export const POSTER_HEIGHT = 3508;

export function canCreateRegistrationPoster(e: PosterEvent, now = Date.now()) {
  return !!e.plan_ref && e.status === "approved" && e.display_status === "active" &&
    e.is_active !== false && new Date(e.ends_at).getTime() > now &&
    Math.min(new Date(e.booking_closes_at).getTime(), new Date(e.starts_at).getTime() - 3600_000) > now;
}

const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]!));
const chars = (s: string) => Array.from(s);
function lines(s: string, max: number, count: number): string[] {
  const words = s.trim().replace(/\s+/g, " ").split(" ").flatMap(w => {
    const a = chars(w); return Array.from({ length: Math.ceil(a.length / max) }, (_, i) => a.slice(i * max, (i + 1) * max).join(""));
  });
  const result: string[] = []; let line = "";
  for (const w of words) {
    if (chars(line + " " + w).length > max && line) { result.push(line); line = w; }
    else line = line ? line + " " + w : w;
  }
  if (line) result.push(line);
  if (result.length > count) { result.length = count; result[count - 1] = chars(result[count - 1]).slice(0, max - 1).join("") + "…"; }
  return result;
}
const label = (s: string, x: number, y: number, size: number, fill: string, weight = 400, maxWidth = 0) => {
  const estimated = chars(s).length * size * 0.84;
  if (maxWidth && estimated > maxWidth) size = Math.floor(size * maxWidth / estimated);
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}">${xml(s)}</text>`;
};
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" });
const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "numeric", day: "numeric" });

export function registrationPoster(e: PosterEvent, siteUrl?: string) {
  const url = publicEventLink(e.plan_ref, siteUrl);
  const start = new Date(e.starts_at), end = new Date(e.ends_at);
  const when = date.format(start);
  const hours = `${time.format(start)} – ${dayKey.format(start) === dayKey.format(end) ? "" : date.format(end) + " · "}${time.format(end)} IST`;
  const place = publicAreaLabel(e.area, cityName(e.city_slug));
  const fee = e.price_type === "free" || e.price === 0 ? "FREE BOOKING · ₹0" :
    `${e.price_type === "estimate" ? "~" : ""}₹${e.price.toLocaleString("en-IN")} · ${({"reservation":"Booking fee","per person":"Per person","estimate":"Estimated total"} as Record<string,string>)[e.price_type] ?? "See event for pricing"}`;
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
  const quiet = 4, grid = qr.size + quiet * 2;
  let path = "";
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.get(y, x)) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  const qrContents = `<rect width="${grid}" height="${grid}" fill="#fff"/><path d="${path}" fill="#16122b"/>`;
  const qrSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 ${grid} ${grid}" shape-rendering="crispEdges">${qrContents}</svg>`;
  const titleLines = lines(e.title, 25, 8);
  const titleSize = Math.min(145, Math.floor(340 / Math.max(1, titleLines.length)));
  const titleGap = Math.min(132, Math.floor(360 / Math.max(1, titleLines.length)));
  const titleStart = 435 - Math.floor((titleLines.length - 1) * titleGap / 2) + Math.floor(titleSize / 3);
  const ink = "#20182e", cream = "#fffaf0", sun = "#ffd44f";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${POSTER_WIDTH}" height="${POSTER_HEIGHT}" viewBox="0 0 1240 1754" font-family="Arial, DejaVu Sans, sans-serif">
  <rect width="1240" height="1754" fill="${cream}"/>
  <path d="M0 0H1240V710H0z" fill="${ink}"/>
  <circle cx="1140" cy="60" r="185" fill="#a69be7"/><circle cx="1140" cy="60" r="132" fill="${sun}"/>
  <path d="M1140 -28v176M1052 60h176M1078 -2l124 124M1202 -2l-124 124" stroke="${ink}" stroke-width="12" stroke-linecap="round"/>
  ${label("minglos.",70,118,70,sun,800)}
  ${label("MEET NEW PEOPLE • MAKE REAL MEMORIES",70,205,30,"#e6dff8",700,920)}
  ${titleLines.map((s,i)=>label(s,70,titleStart+i*titleGap,titleSize,cream,800,1100)).join("")}
  ${label(e.audience === "women" ? "WOMEN-ONLY MEETUP" : e.audience === "men" ? "MEN-ONLY MEETUP" : "GOOD COMPANY STARTS HERE.",70,666,35,sun,700,1100)}
  <rect x="56" y="744" width="1128" height="330" rx="28" fill="#f1e9fa"/>
  ${label(when,92,818,51,ink,800,1056)}
  ${label(hours,92,881,35,ink,600,1056)}
  ${lines(place,46,2).map((s,i)=>label(s,92,940+i*44,37,ink,500,1056)).join("")}
  ${label(fee,92,1045,34,ink,800,1056)}
  <rect x="56" y="1108" width="1128" height="518" rx="36" fill="${sun}"/>
  <rect x="86" y="1140" width="450" height="450" rx="24" fill="white"/>
  <svg x="111" y="1165" width="400" height="400" viewBox="0 0 ${grid} ${grid}" shape-rendering="crispEdges">${qrContents}</svg>
  ${label("Scan to",570,1250,68,ink,800,578)}
  ${label("join us.",570,1330,76,ink,800,578)}
  ${label("Open event details",570,1400,33,ink,600,578)}
  ${label("and request your seat.",570,1448,33,ink,600,578)}
  ${label("Approval required.",570,1515,29,ink,400,578)}
  ${label("Extras may apply.",570,1555,29,ink,400,578)}
  ${label(new URL(url).hostname,70,1700,35,ink,800,1100)}
  </svg>`;
  return { url, svg, qrSvg, filename: `minglos-${e.plan_ref.replace(/[^a-z0-9_-]/gi, "-").slice(0,100)}` };
}
