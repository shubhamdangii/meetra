// NO outbound messages or OTPs. Only signed incoming login messages are accepted.
import { admin, safeEqual, sha256Hex } from "../_shared/common.ts";
import { configured, phoneId, signed, verifyToken } from "../_shared/wa-auth-env.ts";
import { incomingMessages } from "../_shared/wa-auth-policy.ts";
Deno.serve(async (req) => {
  if (!configured) return new Response("Unavailable", { status: 503 });
  const url = new URL(req.url);
  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" &&
      safeEqual(url.searchParams.get("hub.verify_token") ?? "", verifyToken);
    return new Response(ok ? url.searchParams.get("hub.challenge") ?? "" : "Forbidden", { status: ok ? 200 : 403 });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const raw = await req.text();
  if (raw.length > 256_000) return new Response("Too large", { status: 413 });
  if (!await signed(raw, req.headers.get("x-hub-signature-256") ?? "")) return new Response("Forbidden", { status: 403 });
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return new Response("Invalid JSON", { status: 400 }); }
  for (const msg of incomingMessages(payload, phoneId)) {
    const time = Date.now();
    if (Date.parse(msg.timestamp) > time + 30_000 || Date.parse(msg.timestamp) < time - 300_000) continue;
    const { error } = await admin.from("wa_login_challenges")
      .update({ status: "verified", verified_at: new Date(time).toISOString() })
      .eq("message_hash", await sha256Hex(msg.code)).eq("expected_phone", msg.from)
      .eq("status", "pending").gt("expires_at", new Date(time).toISOString())
      // Meta timestamps have second resolution.
      .lte("created_at", new Date(Date.parse(msg.timestamp) + 999).toISOString());
    if (error) return new Response("Retry", { status: 500 });
  }
  return new Response("ok");
});
