"use client";
import { useEffect, useState } from "react";
import { useAuth } from "../AuthProvider";
import { usePublicEventPath } from "../PublicEventLinks";
import { CONFIG } from "@/lib/config";
import { copyShareText } from "@/lib/event-sharing";
import type { PublicVenue } from "@/lib/public-venue";

const blank: PublicVenue = { venue_name: "", street_address: "", locality: "", region: "", postal_code: "" };
const fields = [
  ["venue_name", "Public venue name", 120], ["street_address", "Public street address", 240],
  ["locality", "City / locality", 100], ["region", "State", 100], ["postal_code", "PIN code", 6],
] as const;

/** This form never reads private event_locations, even for the main admin. */
type ListingEvent = { name: string; city: string; date: string; end: string; bookingCloses: string; description: string; price: number; priceType: string; seats: number; confirmed: number; pending: number; waitlisted: number; ref: string };
export function PublicVenueEditor({ planId, eligible, event }: { planId: number; eligible: boolean; event: ListingEvent }) {
  const { client } = useAuth();
  const publicPath = usePublicEventPath(event.ref);
  const [storedVenue, setStoredVenue] = useState<PublicVenue | null>(null);
  const [draft, setDraft] = useState<PublicVenue>(blank);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!client) return;
    let active = true;
    void client.from("event_public_venues").select("venue_name,street_address,locality,region,postal_code").eq("plan_id", planId).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) { setMessage("Could not load public venue. Reopen the event to retry."); return; }
        setDraft(data ?? blank); setStoredVenue(data ?? null); setSaved(!!data); setLoaded(true);
      });
    return () => { active = false; };
  }, [client, planId]);
  async function save() {
    if (!client || !loaded || busy || !eligible || !confirmed) return;
    const venue = Object.fromEntries(fields.map(([key]) => [key, draft[key].trim()])) as PublicVenue;
    if (venue.venue_name.length < 2 || venue.street_address.length < 5 || venue.locality.length < 2 || venue.region.length < 2 || !/^[1-9][0-9]{5}$/.test(venue.postal_code)) {
      setMessage("Complete the public venue fields and enter a valid six-digit PIN."); return;
    }
    setBusy(true); setMessage("");
    try {
      const { error } = await client.from("event_public_venues").upsert({ plan_id: planId, ...venue }, { onConflict: "plan_id" });
      if (error) throw error;
      setDraft(venue); setStoredVenue(venue); setSaved(true); setConfirmed(false);
      setMessage("Saved. The public event page and Google markup update on the next site build.");
    } catch { setMessage("Could not save the public venue. No change confirmed."); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!client || !loaded || busy || !saved) return;
    setBusy(true); setMessage("");
    try {
      const { error } = await client.from("event_public_venues").delete().eq("plan_id", planId);
      if (error) throw error;
      setSaved(false); setStoredVenue(null); setDraft(blank); setConfirmed(false);
      setMessage("Removed. The next site build removes the public venue and Event markup. Search caches may retain old information.");
    } catch { setMessage("Could not remove the public venue. Please retry."); }
    finally { setBusy(false); }
  }
  const copyListing = async () => {
    if (!storedVenue || !eligible || !publicPath.startsWith("/e/") || Date.parse(event.date) <= Date.now() || Date.parse(event.bookingCloses) <= Date.now()) return;
    const url = CONFIG.siteUrl + publicPath;
    const dt = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) + " IST";
    const text = [
      `Event: ${event.name} · ${event.city}`, "Organizer: Minglos",
      `Description: ${event.description}`, `Starts: ${dt(event.date)}`, `Ends: ${dt(event.end)}`,
      `Venue: ${storedVenue.venue_name}, ${storedVenue.street_address}, ${storedVenue.locality}, ${storedVenue.region} ${storedVenue.postal_code}`,
      `Booking price: ${event.priceType === "free" ? "₹0 booking fee; check separate activity costs" : "₹" + event.price + " · " + event.priceType}`,
      `Total capacity (NOT external allocation): ${event.seats}; confirmed: ${event.confirmed}; pending: ${event.pending}; waitlisted: ${event.waitlisted}`,
      "External inventory: 0 until a dedicated allocation is confirmed. Never advertise the full shared capacity on more than one platform.",
      `Official event: ${url}`, `Existing event artwork: ${url}share.jpg`,
      "Before submission: check ticket price/inclusions, cancellation policy, organizer approval, booking deadline and external seat allocation."
    ].join("\n");
    setMessage(await copyShareText(text) ? "Listing draft copied. Review all fields before submitting to a marketplace." : "Clipboard unavailable. Please try again.");
  };
  return <details className="adm-note">
    <summary><b>Google Event SEO</b> · {saved ? "Public venue saved" : "Public venue not supplied"}</summary>
    <p>Only add a commercial or public venue that you have permission to show to everyone, including search engines. Never enter a private meeting point, arrival instructions, or a residential address.</p>
    {!eligible && <p>Assign an active host, complete the event verification, and use the mixed audience setting before enabling Google Event markup.</p>}
    <fieldset disabled={!loaded || busy || !eligible}>
      {fields.map(([key, label, max]) => <label className="field" key={key}><span>{label}</span><input maxLength={max} inputMode={key === "postal_code" ? "numeric" : undefined} value={draft[key]} onChange={e => { setDraft(old => ({ ...old, [key]: e.target.value })); setConfirmed(false); }} /></label>)}
      <label className="check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> I explicitly approve these venue details for public display and search.</label>
      <button type="button" className="btn btn-ink btn-sm" disabled={!confirmed} onClick={save}>Save public venue</button>
    </fieldset>
    {saved && <button type="button" className="btn btn-white btn-sm" disabled={busy || !loaded} onClick={remove}>Remove public venue</button>}
    {saved && eligible && <div className="acts"><button type="button" disabled={!publicPath.startsWith("/e/") || busy || Date.parse(event.date) <= Date.now() || Date.parse(event.bookingCloses) <= Date.now()} onClick={copyListing}>Copy marketplace listing draft</button><a href="https://publish.district.in/" target="_blank" rel="noopener noreferrer">District organizer</a><a href="https://in.bookmyshow.com/list-your-show/" target="_blank" rel="noopener noreferrer">BookMyShow organizer</a></div>}
    {message && <p role="status">{message}</p>}
  </details>;
}
