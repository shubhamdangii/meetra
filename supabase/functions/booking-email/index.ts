import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { bookingWaitlistTemplate } from "./template.js";

const database = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const relaySecret = Deno.env.get("BOOKING_EMAIL_RELAY_SECRET") ?? "";
const recipient = Deno.env.get("BOOKING_EMAIL_TEST_RECIPIENT") ?? "";
const copy = {
  requested: ["We received your seat request", "Your request for {title} is pending. You can check for updates in My Plans."],
  waitlisted: ["You’re on the waiting list", "You’re on the waiting list for {title}. Check My Plans for updates."],
  payment_pending: ["Seat held – payment instructions", "Your request for {title} was approved. Your seat is held, not yet confirmed. Open My Plans for payment instructions. If Pay Here is available, use the QR in your booking and submit the payment screenshot there. For bookings without Pay Here, follow the official instructions from Minglos. Pay once and wait for bank credit verification; there is no transaction-number form. Open Your Plans for your status."],
  confirmed: ["Your seat is confirmed", "Your seat for {title} is confirmed. Open My Plans for your door pass and meetup details."],
  declined: ["Update on your seat request", "We couldn’t confirm your request for {title}. You can find your latest booking status in My Plans."],
  cancelled: ["Your booking was cancelled", "Your booking for {title} was cancelled. You can find the latest details in My Plans."],
} as const;

type Job = { id: string; token: string; kind: keyof typeof copy; email: string; title: string };
function bookingMail(job: Job) {
  const to = job.email.trim();
  if (to.length > 254 || !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(to)) return null;
  const pair = copy[job.kind];
  if (!pair) return null;
  const [subject, message] = pair;
  const title = job.title.replace(/\s+/g, " ").trim().slice(0, 160) || "your meetup";
  const branded = bookingWaitlistTemplate({ kind: job.kind, title });
  if (branded) return { to, ...branded };
  const body = ["Hi,", "", message.replace("{title}", () => title), "", "My Plans: https://minglos.in/saved/", "", "Need help? Reply to this email.", "", "Minglos"].join("\n");
  return { to, subject: subject + " | Minglos", body };
}
function authorized(token: string) {
  if (relaySecret.length < 32 || token.length !== relaySecret.length) return false;
  let difference = 0;
  for (let i = 0; i < relaySecret.length; i++) difference |= token.charCodeAt(i) ^ relaySecret.charCodeAt(i);
  return difference === 0;
}
Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Use POST", { status: 405 });
  if (!authorized(request.headers.get("x-booking-email-relay") ?? "")) return new Response("Forbidden", { status: 403 });
  const payload = await request.json().catch(() => null);
  if (payload?.action === "test" && recipient) {
    const sample = bookingWaitlistTemplate({ kind: "requested", title: "Minglos test meetup (no booking created)" })!;
    return Response.json({ mail: { to: recipient, ...sample, subject: "[TEST] " + sample.subject } });
  }
  if (payload?.action === "claim") {
    const {data, error} = await database.rpc("claim_booking_emails");
    if (error) return new Response("Could not claim emails", {status: 503});
    return Response.json({jobs: ((data ?? []) as Job[]).map(job => ({id: job.id, token: job.token, mail: bookingMail(job)}))});
  }
  if (payload?.action === "finish") {
    const {id, token, outcome} = payload;
    if (typeof id !== "string" || !/^\d+$/.test(id) || typeof token !== "string" || !/^[0-9a-f-]{36}$/i.test(token)
      || !["accepted", "ambiguous", "rejected", "rate_limited"].includes(outcome)) return new Response("Invalid completion", { status: 400 });
    const {data, error} = await database.rpc("finish_booking_email", {p_id: id, p_token: token, p_outcome: outcome});
    return Response.json({recorded: data === true}, {status: error || data !== true ? 503 : 200});
  }
  return new Response("Invalid request", { status: 400 });
});
