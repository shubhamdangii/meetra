import type { PublicVenue } from "./public-venue";

export type Marketplace = "district" | "bookmyshow";
export type ListingEvent = { name: string; city: string; category: string; categoryOther?: string | null; date: string; end: string; bookingCloses: string; description: string; price: number; priceType: string; seats: number; confirmed: number; pending: number; waitlisted: number; ref: string; active: boolean };

const categories: Record<string, string> = {
  games: "Games / social experiences", food: "Food & dining / social experiences", chai: "Food & dining / social experiences",
  music: "Music / live experiences", sports: "Sports / fitness", fitness: "Sports / fitness",
  art: "Art / creative workshops", workshop: "Workshops / experiences", books: "Books / social experiences",
  outing: "Activities / experiences", trips: "Outdoor experiences", comedy: "Comedy", dance: "Dance / experiences",
  film: "Film / screenings", nightlife: "Nightlife / social experiences", night: "Nightlife / social experiences",
  networking: "Networking / meetups", tech: "Technology / meetups", volunteer: "Community / volunteering",
};

export function listingBlockers(event: ListingEvent, publicPath: string, now = Date.now()): string[] {
  const start = Date.parse(event.date), end = Date.parse(event.end), close = Date.parse(event.bookingCloses);
  const blockers: string[] = [];
  if (!event.active) blockers.push("Publish and activate the event.");
  if (!/^\/e\/[a-z0-9][a-z0-9-]*\/$/.test(publicPath)) blockers.push("Create the official public event link.");
  if (!(Number.isFinite(now) && start > now && end > start)) blockers.push("Confirm a future start and end time.");
  if (!(close > now && close <= start)) blockers.push("Set an open booking deadline before the event.");
  if (!event.name.trim() || !event.city.trim()) blockers.push("Complete the event title and city.");
  if (!Number.isFinite(event.price) || event.price < 0) blockers.push("Confirm the booking fee.");
  return blockers;
}
export function canPrepareListing(event: ListingEvent, publicPath: string, now = Date.now()) {
  return listingBlockers(event, publicPath, now).length === 0;
}

export function marketplaceDraft(event: ListingEvent, venue: PublicVenue, siteUrl: string, publicPath: string, platform: Marketplace, now = Date.now()) {
  if (!canPrepareListing(event, publicPath, now)) return null;
  const url = new URL(publicPath, siteUrl);
  const referral = new URL(url);
  referral.searchParams.set("utm_source", platform);
  referral.searchParams.set("utm_medium", "referral");
  referral.searchParams.set("utm_campaign", "meetup_listing");
  const dt = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) + " IST";
  const category = event.category === "other" ? event.categoryOther?.trim() || "Social experiences" : categories[event.category] || "Social experiences";
  const title = event.name.toLocaleLowerCase().includes(event.city.toLocaleLowerCase()) ? event.name : event.name + " · " + event.city;
  const price = event.priceType === "free" ? "₹0 booking fee; confirm any separate venue/activity charges" :
    event.priceType === "estimate" ? "Estimated spend ₹" + event.price + " — not a confirmed ticket price" :
    "₹" + event.price + (event.priceType === "reservation" ? " booking fee; confirm any extras" : " per person; confirm inclusions");
  const platformName = platform === "district" ? "District" : "BookMyShow";
  return [
    platformName + " — DRAFT ONLY (not an approved external listing)",
    "Title: " + title, "Organizer: Minglos",
    "Suggested category: " + category + " (select the closest available platform category)",
    "Description: " + (event.description.trim() || "[Add verified activity details before submitting]"),
    "Starts: " + dt(event.date), "Ends: " + dt(event.end), "Booking closes: " + dt(event.bookingCloses),
    "Public venue: " + [venue.venue_name, venue.street_address, venue.locality, venue.region + " " + venue.postal_code].join(", "),
    "Minglos price: " + price,
    "Tickets: external allocation NOT approved (0 available for external sale). Confirm separately before publication.",
    "Official event: " + url.href, "Optional referral URL (only if platform permits outbound links): " + referral.href,
    "Existing landscape artwork: " + new URL("share.jpg", url).href,
    "Review before submission: verified schedule, host, audience/age rules, price and inclusions, cancellation terms, capacity allocation, artwork dimensions, and marketplace terms.",
    platform === "district" ? "District: verify configured event/ticket type and discovery category; free/RSVP and paid onboarding differ." : "BookMyShow: confirm organizer access, correct experience category, venue/schedule, ticket types and banner requirements.",
  ].join("\n");
}

/** Editorial calendar pitch: never includes attendee identities, private meeting instructions, or a capacity promise. */
export function editorialListingDraft(event: ListingEvent, venue: PublicVenue, siteUrl: string, publicPath: string, now = Date.now()) {
  if (!canPrepareListing(event, publicPath, now)) return null;
  const url = new URL(publicPath, siteUrl);
  const dt = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) + " IST";
  return ["Subject: Local events calendar consideration — " + event.name + " · " + event.city,
    "Hello, we are Team Minglos, a platform for small social meetups. Would you consider including this upcoming experience in your local calendar?",
    "Event: " + event.name + " · " + event.city,
    "Date and time: " + dt(event.date) + " to " + dt(event.end),
    "Approved public venue: " + [venue.venue_name,venue.locality,venue.region].join(", "),
    "Official details and booking: " + url.href,
    "Public event artwork: " + new URL("share.jpg",url).href,
    "Please refer readers to the official event page for pricing, inclusions, audience and current availability. No seat is guaranteed until booking is confirmed.",
    "Thank you, Team Minglos",
    "", "INTERNAL DRAFT — review details and remove this line before sending; request editorial consideration only. No paid placement or link guarantee."
  ].join("\n");
}
