// Production only. Supabase generates, binds, expires and verifies the OTP.
// The function defaults to an allowlisted pilot; no public signup until explicitly enabled.
// The public gateway accepts only a Standard Webhooks signature from Auth.
const PRODUCTION_URL = "https://eqzwolwhecotwiphmjrd.supabase.co";
const ENDPOINT = "https://whatsapp.renflair.in/V1.php";
type Settings = { projectUrl?: string; secret?: string; apiKey?: string; allowedPhone?: string; allowedPhone2?: string; openSignups?: boolean; serviceRoleKey?: string };
type EnvReader = (name: string) => string | undefined;
const encoder = new TextEncoder();
const failure = (status: number, message: string) => new Response(JSON.stringify({ error: { http_code: status, message } }), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const indianPhone = (value: unknown) => typeof value === "string" && /^\+?91[6-9]\d{9}$/.test(value) ? value.replace(/^\+/, "") : null;

// Standard Webhooks v1: HMAC-SHA256 over id.timestamp.raw-body, 5 minute replay window.
export async function verifySignature(request: Request, body: string, secret: string, now: number) {
  const id = request.headers.get("webhook-id");
  const ts = request.headers.get("webhook-timestamp");
  const signature = request.headers.get("webhook-signature");
  if (!id || !ts || !signature || !/^\d+$/.test(ts) || Math.abs(now / 1000 - Number(ts)) > 300) return false;
  try {
    const material = secret.replace(/^v1,/, "");
    if (!material.startsWith("whsec_")) return false;
    const bytes = Uint8Array.from(atob(material.slice(6)), c => c.charCodeAt(0));
    if (bytes.length < 32) return false;
    const key = await crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const data = encoder.encode(`${id}.${ts}.${body}`);
    for (const entry of signature.split(/\s+/)) {
      const [version, value] = entry.split(",");
      if (version !== "v1" || !value) continue;
      try { if (await crypto.subtle.verify("HMAC", key, Uint8Array.from(atob(value), c => c.charCodeAt(0)), data)) return true; } catch { /* invalid signature */ }
    }
  } catch { /* invalid configuration */ }
  return false;
}

// HTTP 2xx is not in itself proof that the provider accepted the message.
// Only an explicit affirmative JSON result is accepted; unknown results fail closed.
export function accepted(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  if (r.error || r.success === false || (typeof r.status === "string" && /^(error|failed|failure|rejected|denied|invalid)$/i.test(r.status))) return false;
  return r.success === true || (typeof r.status === "string" && /^(success|sent|queued|accepted)$/i.test(r.status));
}

// Only keyed hashes reach the isolated production RPC. A reservation is atomic and
// deliberately retained when delivery is uncertain, so retries cannot spend extra credit.
async function reserveDelivery(request: Request, phone: string, settings: Settings, send: typeof fetch): Promise<"allowed" | "limited" | "unavailable"> {
  try {
    const key = await crypto.subtle.importKey("raw", encoder.encode(settings.secret!), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
    const digest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))), b => b.toString(16).padStart(2,"0")).join("");
    const [phoneHash, requestHash] = await Promise.all([digest("renflair:production:phone:"+phone), digest("renflair:production:webhook:"+request.headers.get("webhook-id"))]);
    const response = await send(new URL("/rest/v1/rpc/renflair_reserve_production_otp_delivery", PRODUCTION_URL), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(1500),
      headers: {"Content-Type":"application/json", Accept:"application/json", apikey:settings.serviceRoleKey!, Authorization:"Bearer "+settings.serviceRoleKey!},
      body: JSON.stringify({p_phone_hash:phoneHash,p_request_hash:requestHash}),
    });
    if (!response.ok) return "unavailable";
    const result: unknown = await response.json();
    return result === true ? "allowed" : result === false ? "limited" : "unavailable";
  } catch { return "unavailable"; }
}

export async function handleSms(request: Request, settings: Settings, send: typeof fetch = fetch, now = Date.now()) {
  if (request.method !== "POST") return failure(405, "Method not allowed");
  const allowedPhone = indianPhone(settings.allowedPhone);
  const allowedPhone2 = indianPhone(settings.allowedPhone2);
  const open = settings.openSignups === true;
  if (settings.projectUrl?.replace(/\/$/, "") !== PRODUCTION_URL || !settings.secret || !settings.apiKey || !settings.serviceRoleKey || (!open && (!allowedPhone || (settings.allowedPhone2 !== undefined && !allowedPhone2)))) return failure(503, "WhatsApp verification is unavailable");
  // Auth payloads are small. Never log a webhook body, full provider URL, OTP or API key.
  if (Number(request.headers.get("content-length") || "0") > 32768) return failure(413, "Request too large");
  const body = await request.text();
  if (body.length > 32768) return failure(413, "Request too large");
  if (!await verifySignature(request, body, settings.secret, now)) return failure(401, "Invalid webhook signature");
  let data: { user?: { phone?: unknown; phone_change?: unknown }; sms?: { otp?: unknown; phone?: unknown } };
  try { data = JSON.parse(body); } catch { return failure(400, "Invalid webhook payload"); }
  if (!data || typeof data !== "object") return failure(400, "Invalid webhook payload");
  // Current Auth explicitly supplies sms.phone, including phone-change requests.
  // Never infer a recipient from user.phone: older payloads might describe the previous phone.
  const phone = indianPhone(data.sms?.phone);
  const otp = data.sms?.otp;
  if (!phone || typeof otp !== "string" || !/^\d{6}$/.test(otp)) return failure(400, "Invalid phone or code");
  if (!open && phone !== allowedPhone && phone !== allowedPhone2) return failure(403, "WhatsApp verification is limited to authorized test numbers");
  const reservation = await reserveDelivery(request, phone, settings, send);
  if (reservation === "limited") return failure(429, "Too many code requests. Please wait before trying again.");
  if (reservation !== "allowed") return failure(503, "WhatsApp verification is temporarily unavailable");
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({ API: settings.apiKey, PHONE: phone.slice(2), OTP: otp, COUNTRY: "91" }).toString();
  try {
    const res = await send(url, { method: "GET", redirect: "error", signal: AbortSignal.timeout(2500), headers: { Accept: "application/json" } });
    if (!res.ok || !accepted(await res.json())) return failure(502, "WhatsApp delivery could not be confirmed");
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  } catch { return failure(502, "WhatsApp delivery could not be confirmed"); }
}

export function settingsFromEnv(env: EnvReader): Settings {
  return { projectUrl: env("SUPABASE_URL"), secret: env("RENFLAIR_PRODUCTION_HOOK_SECRET"), apiKey: env("RENFLAIR_PRODUCTION_API_KEY"), allowedPhone: env("RENFLAIR_PRODUCTION_ALLOWED_PHONE"), allowedPhone2: env("RENFLAIR_PRODUCTION_ALLOWED_PHONE_2"), openSignups: env("RENFLAIR_PRODUCTION_OPEN_INDIAN_SIGNUPS") === "true", serviceRoleKey: env("SUPABASE_SERVICE_ROLE_KEY") };
}
// The handler can be unit tested in Node without starting the Deno Edge runtime.
if ("Deno" in globalThis) {
  const deno = (globalThis as unknown as { Deno: { env: { get: EnvReader }; serve: (handler: (req: Request) => Promise<Response>) => void } }).Deno;
  deno.serve(req => handleSms(req, settingsFromEnv(name => deno.env.get(name))));
}
