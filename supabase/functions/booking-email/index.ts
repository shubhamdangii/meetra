import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { bookingEmailTemplate, bookingWaitlistTemplate } from "./template.js";

const database = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const relaySecret = Deno.env.get("BOOKING_EMAIL_RELAY_SECRET") ?? "";
const recipient = Deno.env.get("BOOKING_EMAIL_TEST_RECIPIENT") ?? "";
type Job = { id: string; token: string; kind: string; email: string; title: string; plan_ref?: string; party_size?: number; starts_at?: string; amount?: number; refund_amount?: number; expired?: boolean };
function bookingMail(job: Job) {
  const to=job.email.trim();
  if(to.length>254||!/^([^@\s,;<>]+)@([^@\s,;<>]+)\.([^@\s,;<>]+)$/.test(to))return null;
  const mail=bookingEmailTemplate(job);
  return mail?{to,...mail}:null;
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
    let {data,error}=await database.rpc("claim_booking_emails_v2");
    if(error?.code==="PGRST202"||error?.code==="42883")({data,error}=await database.rpc("claim_booking_emails"));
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
