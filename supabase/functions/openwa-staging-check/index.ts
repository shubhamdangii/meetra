// Isolated staging-only OpenWA smoke check. Never reads booking or customer data.
const STAGING_ORIGIN = "https://xzpujadspyhrtassekkd.supabase.co";
const reply = (outcome: string, status = 200, extra = {}) =>
  Response.json({ outcome, ...extra }, { status, headers: { "Cache-Control": "no-store" } });
const phone = (value: unknown) => typeof value === "string" && /^[1-9]\d{7,14}$/.test(value);
const equal = (a: string, b: string) => {
  if (!b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

export async function handler(
  req: Request,
  env: (key: string) => string | undefined,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (env("SUPABASE_URL")?.replace(/\/$/, "") !== STAGING_ORIGIN) return reply("wrong_environment", 403);
  if (req.method !== "POST") return reply("method_not_allowed", 405);
  const hook = env("OPENWA_STAGING_HOOK_SECRET") ?? "";
  if (hook.length < 32 || !equal(req.headers.get("X-OpenWA-Smoke-Secret") ?? "", hook))
    return reply("forbidden", 403);
  let input: { action?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 256) return reply("invalid_request", 400);
    input = JSON.parse(raw);
  } catch { return reply("invalid_request", 400); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== 1 || typeof input.action !== "string" || !["check", "send-one-test"].includes(input.action))
    return reply("invalid_request", 400);

  let origin = "";
  try {
    const base = new URL(env("OPENWA_STAGING_URL") ?? "");
    if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash ||
        base.pathname !== "/" || base.hostname === "localhost" || base.port ||
        !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(base.hostname)) throw new Error();
    origin = base.origin;
  } catch { return reply("not_configured", 503); }
  const key = env("OPENWA_STAGING_API_KEY") ?? "";
  const session = env("OPENWA_STAGING_SESSION_ID") ?? "";
  const expected = env("OPENWA_STAGING_EXPECTED_PHONE") ?? "";
  if (!key || !/^[a-z0-9-]{1,128}$/i.test(session) || !phone(expected)) return reply("not_configured", 503);
  const path = origin + "/api/sessions/" + encodeURIComponent(session);
  const headers = { "X-API-Key": key, "Content-Type": "application/json" };
  try {
    const res = await fetcher(path, { method: "GET", headers, redirect: "error", signal: AbortSignal.timeout(10000) });
    if (!res.ok) return reply("session_check_failed", 502, { provider_status: res.status });
    const data = await res.json();
    if (data?.status !== "ready" || data?.engineLoaded !== true || data?.restriction)
      return reply("session_not_ready", 503);
    if (String(data?.phone ?? "").replace(/^\+/, "") !== expected) return reply("unexpected_sender", 409);
  } catch { return reply("session_check_failed", 502); }
  if (input.action === "check") return reply("ready");

  // A separate opt-in and one configured test recipient are required. No arbitrary targets or text.
  const recipient = env("OPENWA_STAGING_TEST_RECIPIENT") ?? "";
  const nonce = env("OPENWA_STAGING_TEST_IDEMPOTENCY_KEY") ?? "";
  if (env("OPENWA_STAGING_SEND_ENABLED") !== "true" || !phone(recipient) || recipient === expected ||
      !/^[a-z0-9-]{16,100}$/i.test(nonce)) return reply("send_disabled", 503);
  try {
    const res = await fetcher(path + "/messages/send-text", {
      method: "POST",
      headers: { ...headers, "Idempotency-Key": nonce },
      redirect: "error",
      body: JSON.stringify({ chatId: recipient + "@c.us", text: "Minglos staging: WhatsApp connection test. No booking or payment was made.", linkPreview: false }),
      signal: AbortSignal.timeout(25000),
    });
    // Never auto-retry a failed or uncertain send. A 2xx is acceptance, not delivery.
    if (!res.ok) return reply("send_not_verified", 502, { provider_status: res.status });
    const data = await res.json();
    if (typeof data?.messageId !== "string" || !data.messageId) return reply("send_not_verified", 502);
    return reply("accepted", 200, { delivery: "not_verified" });
  } catch { return reply("send_not_verified", 502); }
}

if (typeof Deno !== "undefined") Deno.serve(req => handler(req, key => Deno.env.get(key)));
