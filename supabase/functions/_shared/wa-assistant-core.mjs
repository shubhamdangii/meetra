// Deterministic, zero-LLM-cost pilot. Do not pass login codes or personal data to an AI.
const SITE = "https://minglos.in";
export function intentFor(text) {
  const normalized = String(text ?? "").trim().toLowerCase().replace(/[!?.,]+$/g, "");
  const commands = {
    events: ["events","meetups","upcoming events","upcoming meetups","event","plans"],
    bookings: ["bookings","my bookings","my booking","my seats","booking status","meri booking"],
    profile: ["profile","my profile","profile status","meri profile"],
    help: ["hi","hello","hey","help","menu","namaste","namaskar"],
  };
  return Object.keys(commands).find(key => commands[key].includes(normalized)) ?? null;
}
const clean = (s) => String(s ?? "").replace(/[\r\n\t]+/g, " ").slice(0, 120);
const date = (s) => {
  const d = new Date(s);
  return s && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat("en-IN", {
    timeZone:"Asia/Kolkata", dateStyle:"medium", timeStyle:"short"
  }).format(d) : "";
};
export function renderReply(intent, snapshot = {}) {
  if (intent === "help") return "Hi! 👋 Welcome to Minglos.\nReply EVENTS for meetups, BOOKINGS for your seats, or PROFILE for your profile checklist.\n" + SITE;
  if (intent === "events") {
    const rows = Array.isArray(snapshot.events) ? snapshot.events : [];
    return rows.length ? "Upcoming Minglos meetups:\n" + rows.slice(0,5).map(e => 
      "• " + clean(e.title) + " — " + clean(e.city_slug) + " | " + date(e.starts_at) +
      "\n" + SITE + "/event/?id=" + encodeURIComponent(String(e.plan_ref))).join("\n")
      : "No open meetups found right now. Check " + SITE + "/events/";
  }
  if (snapshot.linked !== true) return "Please log in to your Minglos account and verify this WhatsApp number first: " + SITE + "/profile/";
  if (intent === "bookings") {
    const rows = Array.isArray(snapshot.bookings) ? snapshot.bookings : [];
    const status = {pending:"Request pending",approved:"Seat confirmed",waitlisted:"Waiting list",declined:"Not confirmed",cancelled:"Cancelled",attended:"Attended"};
    return (rows.length ? "Your recent bookings:\n" + rows.slice(0,8).map(b =>
      "• " + clean(b.title ?? b.plan_ref) + ": " + (status[b.status] ?? "Check website") + " (" + clean(b.party_size) + " seat(s))").join("\n")
      : "No bookings found.") + "\nManage seats: " + SITE + "/saved/";
  }
  if (intent === "profile") {
    const p = snapshot.profile ?? {};
    const missing = Array.isArray(p.missing) ? p.missing.map(clean).join(", ") : "";
    return "Your profile score: " + clean(p.score ?? "Unavailable") + "/100.\n" +
      (missing ? "Consider completing: " + missing + "." : "No missing fields in the checklist.") +
      "\nUpdate securely: " + SITE + "/profile/";
  }
  return null;
}
