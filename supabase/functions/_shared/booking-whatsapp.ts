// Shared pure functions. No secrets, user identifiers or phone numbers logged.
export const templateNames = {
  requested: "minglos_booking_requested",
  waitlisted: "minglos_booking_waitlisted",
  payment_pending: "minglos_payment_pending",
  confirmed_free: "minglos_booking_confirmed",
  payment_confirmed: "minglos_payment_confirmed",
  declined: "minglos_booking_declined",
  cancelled: "minglos_booking_cancelled",
  refund_processed: "minglos_refund_processed",
  event_photos_ready: "minglos_event_photos_ready",
  host_promoted: "minglos_host_promoted",
} as const;
export type Kind = keyof typeof templateNames;
export type Job = { id: string; token: string; kind: Kind; phone: string; title: string; event_date: string; reference: string; amount: number | null };
export type SendResult = { outcome: "accepted" | "rate_limited" | "rejected" | "ambiguous"; messageId?: string; providerStatus?: number; providerErrorCode?: number };
export const isPhone = (value: string) => /^[1-9][0-9]{7,14}$/.test(value);
export const optInCode = (body: string) => /^MINGLOS UPDATES ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(body.trim())?.[1] ?? null;
export async function validMetaSignature(secret: string, body: string, signature: string) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["verify"]);
  const bytes = Uint8Array.from(signature.slice(7).match(/.{2}/g)!, part=>parseInt(part,16));
  return crypto.subtle.verify("HMAC",key,bytes,new TextEncoder().encode(body));
}
export const isStop = (body: string) => /^(stop|unsubscribe|opt[ -]?out)$/i.test(body.trim());
const plain = (value: unknown, fallback: string) => String(value ?? "").replace(/\s+/g," ").trim().slice(0,180) || fallback;

export function senderMode(projectUrl: string, mode: string, recipients: string) {
  const staging = new Set(recipients.split(",").map(s=>s.trim()).filter(isPhone));
  // Fail closed for any unknown project or malformed URL.
  let origin = "";
  try { origin = new URL(projectUrl).origin; } catch { /* fail closed */ }
  const allowed = (mode === "staging" && origin === "https://xzpujadspyhrtassekkd.supabase.co" && staging.size > 0) ||
    (mode === "production" && origin === "https://eqzwolwhecotwiphmjrd.supabase.co");
  return { enabled: allowed, permits: (phone: string) => allowed && isPhone(phone) && (mode === "production" || staging.has(phone)) };
}
export function templatePayload(job: Job, mode: string) {
  if (!isPhone(job.phone) || !Object.hasOwn(templateNames,job.kind)) throw new Error("Invalid WhatsApp job");
  const url = mode === "production" ? "https://minglos.in/saved/" : "https://shubhamdangii.github.io/meetra-staging/saved/";
  const root = mode === "production" ? "https://minglos.in" : "https://shubhamdangii.github.io/meetra-staging";
  const fields = job.kind === "host_promoted" ? [plain(job.title,"Minglos member"),root+"/host/"] : [plain(job.title,"Your Minglos event"),plain(job.event_date,"See event details"),plain(job.reference,"See booking")];
  if (job.kind === "event_photos_ready") {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(job.reference)) throw new Error("Invalid event reference");
    fields.splice(2,1,root+"/event-photos/?id="+encodeURIComponent(job.reference));
  } else if (job.kind === "payment_confirmed" || job.kind === "refund_processed") {
    if (typeof job.amount !== "number" || !Number.isSafeInteger(job.amount) || job.amount <= 0) throw new Error("Invalid payment amount");
    fields.push("INR " + (job.amount / 100).toFixed(2));
  }
  if (job.kind !== "event_photos_ready" && job.kind !== "host_promoted") fields.push(url);
  return { messaging_product: "whatsapp", recipient_type: "individual", to: job.phone,
    type: "template", template: { name: templateNames[job.kind], language: { code: "en" },
      components: [{ type: "body", parameters: fields.map(text=>({type:"text",text})) }] } };
}

// Only the small, numeric provider error code is safe for staging diagnostics.
// Never log provider messages, raw response bodies, IDs, recipients or tokens.
export function providerErrorCode(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 999999 ? value : undefined;
}
export function deliveryDiagnostic(status: unknown, errors: unknown): {status: "sent"|"delivered"|"read"|"failed"; providerErrorCode?: number} | null {
  if (status !== "sent" && status !== "delivered" && status !== "read" && status !== "failed") return null;
  const error = status === "failed" && Array.isArray(errors) ? providerErrorCode(errors[0]?.code) : undefined;
  return error === undefined ? {status} : {status, providerErrorCode:error};
}

export async function sendTemplate(job: Job, mode: string, version: string, phoneId: string, token: string, request: typeof fetch = fetch): Promise<SendResult> {
  let payload;
  try { payload = templatePayload(job, mode); } catch { return { outcome:"rejected" }; }
  try {
    const response = await request(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method:"POST", headers:{ Authorization:`Bearer ${token}`, "Content-Type":"application/json" },
      body:JSON.stringify(payload), signal:AbortSignal.timeout(6000)
    });
    if (response.status === 429) return { outcome:"rate_limited", providerStatus:429 };
    // 5xx/timeouts may have been accepted before the connection failed.
    // Do not automatically retry these and risk duplicate messages.
    if (response.status >= 500) return { outcome:"ambiguous", providerStatus:response.status };
    let data;
    try { data = await response.json(); } catch { return { outcome: response.ok ? "ambiguous" : "rejected", providerStatus:response.status }; }
    if (!response.ok) {
      const code = providerErrorCode(data?.error?.code);
      const diagnostics = {providerStatus:response.status, ...(code === undefined ? {} : {providerErrorCode:code})};
      if (code !== undefined && [4,80007,130429,131056].includes(code)) return { outcome:"rate_limited", ...diagnostics };
      return { outcome:"rejected", ...diagnostics };
    }
    const messageId = data?.messages?.[0]?.id;
    return typeof messageId === "string" && messageId ? { outcome:"accepted", messageId } : { outcome:"ambiguous" };
  } catch { return { outcome:"ambiguous" }; }
}
