import { CONFIG } from "./config";
import { bookingPriceText, bookingPriceLabel, cityName, eventUrl, fmtDay, type MeetEvent } from "./events";
import { publicAreaLabel } from "./geo";

/** Canonical public address, not the current page (which may contain a return URL or private parameters). */
export const publicEventLink = (event: MeetEvent | string, siteUrl = CONFIG.siteUrl) =>
  siteUrl.replace(/\/+$/, "") + eventUrl(event);

export function eventShareContent(event: MeetEvent, siteUrl = CONFIG.siteUrl) {
  const url = publicEventLink(event, siteUrl);
  const title = event.title;
  const price = bookingPriceText(event);
  const label = bookingPriceLabel(event);
  const text = [
    title,
    `📅 ${fmtDay(event.date)} ${event.date.getFullYear()} · ${event.time}${event.end ? " – " + event.end : ""}`,
    `📍 ${publicAreaLabel(event.area, cityName(event.city))}`,
    `🎟️ ${price} · ${label}`,
    "",
    "View meetup & request a seat:",
    url,
  ].join("\n");
  return { title, url, text };
}

export const whatsappShareLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** Older or embedded browsers can reject Clipboard API access; try a synchronous selection fallback. */
export async function copyShareText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fallback below */ }
  const previous = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  // A modal dialog makes the rest of the page inert, so select within it.
  (document.querySelector("dialog[open]") ?? document.body).appendChild(field);
  try { field.focus(); field.select(); field.setSelectionRange(0, text.length); return document.execCommand("copy"); }
  catch { return false; }
  finally { field.remove(); if (previous instanceof HTMLElement) previous.focus(); }
}

/** Put the URL inside the actual message. Some recipient apps ignore the separate url field. */
export async function shareEventText(text: string): Promise<"shared" | "copied" | "cancelled" | "manual"> {
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ text });
      return "shared";
    }
  } catch (error) {
    if ((error as Error)?.name === "AbortError") return "cancelled";
  }
  return await copyShareText(text) ? "copied" : "manual";
}
