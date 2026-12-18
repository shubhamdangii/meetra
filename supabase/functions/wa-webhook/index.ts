// Meta WhatsApp Cloud API webhook.
//   GET  → Meta's one-time check when you save the webhook (hub.verify_token must match WA_VERIFY_TOKEN)
//   POST → incoming messages. Every request must be signed by Meta with your App Secret
//          (X-Hub-Signature-256); unsigned or wrongly signed requests are ignored.
// When a message contains a waiting 6-digit code, that login request is marked
// verified with the sender's WhatsApp number.
import { admin, safeEqual } from "../_shared/common.ts";
import { intentFor, renderReply } from "../_shared/wa-assistant-core.mjs";
import { parseAction, actionReply } from "../_shared/wa-actions.mjs";

const VERIFY_TOKEN = Deno.env.get("WA_VERIFY_TOKEN") ?? "";
const APP_SECRET = Deno.env.get("WA_APP_SECRET") ?? "";
const ACCESS_TOKEN = Deno.env.get("WA_ACCESS_TOKEN") ?? "";      // optional: only for the "You're logged in" reply
const PHONE_NUMBER_ID = Deno.env.get("WA_PHONE_NUMBER_ID") ?? "";
// Disabled by default; explicit test-number allowlist prevents unexpected traffic/spend.
const ACTIONS_ENABLED = Deno.env.get("WA_ASSISTANT_ACTIONS_PILOT") === "true";
const ASSISTANT_ENABLED = Deno.env.get("WA_ASSISTANT_PILOT") === "true";
const PILOT_NUMBERS = new Set((Deno.env.get("WA_ASSISTANT_TEST_NUMBERS") ?? "").split(",").map(s => s.trim()).filter(s => /^[1-9][0-9]{7,14}$/.test(s)));

async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function reply(to: string, text: string) {
  if (!ACCESS_TOKEN || !PHONE_NUMBER_ID) return;
  try {
    await fetch(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } }),
    });
  } catch (e) { console.error("reply failed", e); }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" && VERIFY_TOKEN &&
      safeEqual(url.searchParams.get("hub.verify_token") ?? "", VERIFY_TOKEN);
    return ok ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 })
              : new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const raw = await req.text();
  const sig = (req.headers.get("x-hub-signature-256") ?? "").replace(/^sha256=/, "");
  if (!APP_SECRET || !sig || !safeEqual(sig, await hmacHex(APP_SECRET, raw))) {
    console.warn("Rejected webhook: bad or missing signature");
    return new Response("Forbidden", { status: 403 });
  }

  let payload: any;
  try { payload = JSON.parse(raw); } catch { return new Response("ok"); }

  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      for (const msg of change?.value?.messages ?? []) {
        const from = String(msg?.from ?? "").replace(/\D/g, "");
        const text = String(msg?.text?.body ?? msg?.button?.text ?? "");
        const code = text.match(/\b(\d{6})\b/)?.[1];
        if (!from) continue;
        const action = ACTIONS_ENABLED && ASSISTANT_ENABLED && PILOT_NUMBERS.has(from) ? parseAction(text) : null;
        if (!code || action) {
          if (ASSISTANT_ENABLED && ACCESS_TOKEN && PHONE_NUMBER_ID && PILOT_NUMBERS.has(from)
              && String(change?.value?.metadata?.phone_number_id ?? "") === PHONE_NUMBER_ID) {
            try {
              const intent = intentFor(text);
              const id = String(msg?.id ?? "");
              const timestamp = Number(msg?.timestamp);
              // Do not reply to old/replayed deliveries or unsupported commands.
              if ((!intent && !action) || !id || id.length > 256 || !Number.isFinite(timestamp)
                  || Math.abs(Date.now() / 1000 - timestamp) > 300) continue;
              const { error: claimError } = await admin.from("wa_assistant_inbound").insert({ message_id: id });
              if (claimError) { if (claimError.code !== "23505") console.error("Assistant claim failed"); continue; }
              if (action) {
                const { data, error } = await admin.rpc("wa_assistant_action", { p_phone: from, p_command: action });
                if (error) { console.error("Assistant action failed"); await reply(from, "Could not complete the action. Reply BOOKINGS or PROFILE to verify its status."); continue; }
                await reply(from, actionReply(data));
                continue;
              }
              const snapshot = intent === "help" ? {} : await admin.rpc("wa_assistant_snapshot", { p_phone: from, p_intent: intent });
              if ("error" in snapshot && snapshot.error) { console.error("Assistant lookup failed"); continue; }
              const data = "data" in snapshot ? snapshot.data : snapshot;
              let response = renderReply(intent, data);
              if (response && ACTIONS_ENABLED) {
                if (intent === "help") response += "\nBOOK <event-ref> 1, CANCEL <event-ref>, SET name <value>, SET profession <value>, SET bio <value>, SET city <slug>. All changes require CONFIRM.";
                if (intent === "events" && Array.isArray(data?.events)) response += "\nTo request one seat (free events only):\n" + data.events.map((e: {plan_ref:string}) => "BOOK " + e.plan_ref + " 1").join("\n");
                if (intent === "bookings" && data?.linked === true && Array.isArray(data.bookings)) response += "\nTo cancel a free eligible booking:\n" + data.bookings.filter((b: {status:string}) => ["pending","waitlisted","approved"].includes(b.status)).map((b: {plan_ref:string}) => "CANCEL " + b.plan_ref).join("\n");
              }
              if (response) await reply(from, response);
            } catch { console.error("Assistant pilot failed"); }
          }
          continue;
        }

        const { data } = await admin.from("wa_login_requests")
          .update({ status: "verified", phone: from, verified_at: new Date().toISOString() })
          .eq("code", code).eq("status", "pending").gt("expires_at", new Date().toISOString())
          .select("purpose").maybeSingle();

        await reply(from, data
          ? (data.purpose === "link" ? "✅ Number verified! Go back to meetra." : "✅ You're logged in! Go back to meetra.")
          : "That code didn't work or has expired. Go back to meetra and tap \"Continue with WhatsApp\" again.");
      }
    }
  }
  return new Response("ok");   // always 200 so Meta doesn't retry
});
