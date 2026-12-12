import type { SupabaseClient } from "@supabase/supabase-js";
export type WaReq = { id: string; secret: string; code: string; waNumber: string; waLink: string; expiresAt: string };
export function validWaRequest(value: unknown): value is WaReq {
  if (!value || typeof value !== "object") return false;
  const r = value as WaReq;
  return typeof r.id === "string" && /^[a-f0-9-]{36}$/.test(r.id) &&
    /^[a-f0-9]{64}$/.test(r.secret) && /^[a-f0-9]{32}$/.test(r.code) &&
    /^\+[1-9]\d{7,14}$/.test(r.waNumber) &&
    r.waLink === `https://wa.me/${r.waNumber.slice(1)}?text=${encodeURIComponent("MINGLOS LOGIN " + r.code)}` &&
    Number.isFinite(Date.parse(r.expiresAt)) && Date.parse(r.expiresAt) > Date.now();
}
export async function waCall(client: SupabaseClient, body: Record<string, unknown>) {
  try {
    const { data, error } = await client.functions.invoke("wa-login", { body });
    if (!error) return data;
    // Supabase supplies a Response for non-2xx functions; keep only our safe error message.
    const response = error.context;
    if (response instanceof Response) {
      const result = await response.json().catch(() => null);
      return { status: "error", error: typeof result?.error === "string" ? result.error : "WhatsApp verification is unavailable. Try again." };
    }
    return null; // transient network error
  } catch { return null; }
}
