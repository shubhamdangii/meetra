// Pure helpers shared by both functions and the security tests.
export const PROD_REF = "eqzwolwhecotwiphmjrd";
export const STAGE_REF = "xzpujadspyhrtassekkd";
export function validStage(url: string, ref: string, origin: string): boolean {
  try {
    const api = new URL(url), site = new URL(origin);
    return ref === STAGE_REF &&
      api.origin === `https://${ref}.supabase.co` &&
      site.protocol === "https:" && site.origin === origin &&
      !["minglos.in", "www.minglos.in"].includes(site.hostname);
  } catch { return false; }
}
export function indianPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const number = value.trim().replace(/^\+?91(?=[6-9]\d{9}$)/, "");
  return /^[6-9]\d{9}$/.test(number) ? "91" + number : null;
}
export function parseLoginMessage(value: unknown): string | null {
  return typeof value === "string" && value.length === 46 ? /^MINGLOS LOGIN ([a-f0-9]{32})$/.exec(value)?.[1] ?? null : null;
}
export function validPhone(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{7,14}$/.test(value);
}
export function validId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
}
export function validSecret(secret: unknown): secret is string {
  return typeof secret === "string" && /^[a-f0-9]{64}$/.test(secret);
}
export function incomingMessages(payload: unknown, recipient: string): { from: string; code: string; timestamp: string }[] {
  const p = payload as { object?: string; entry?: unknown[] };
  if (p?.object !== "whatsapp_business_account" || !Array.isArray(p.entry)) return [];
  const messages: { from: string; code: string; timestamp: string }[] = [];
  for (const e of p.entry) {
    const entry = e as { changes?: unknown[] };
    if (!Array.isArray(entry?.changes)) continue;
    for (const c of entry.changes) {
      const change = c as { field?: string; value?: { metadata?: { phone_number_id?: string }; messages?: unknown[] } };
      if (change?.field !== "messages" || change.value?.metadata?.phone_number_id !== recipient || !Array.isArray(change.value.messages)) continue;
      for (const m of change.value.messages) {
        const msg = m as { type?: string; from?: unknown; timestamp?: string; text?: { body?: unknown } };
        const code = parseLoginMessage(msg?.text?.body);
        if (msg?.type !== "text" || !validPhone(msg.from) || !code || !/^\d{10}$/.test(msg.timestamp ?? "")) continue;
        messages.push({ from: msg.from, code, timestamp: new Date(Number(msg.timestamp) * 1000).toISOString() });
      }
    }
  }
  return messages;
}
export async function validSignature(raw: string, signature: string, appSecret: string): Promise<boolean> {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature) || signature.length !== 71 || !appSecret) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const hash = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const expected = "sha256=" + Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return difference === 0;
}
