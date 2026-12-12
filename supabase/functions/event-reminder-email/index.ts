// Only the already-authorized Gmail relay can call this service.
import { eventReminderTemplate } from "./template.js";
const env = (name: string) => Deno.env.get(name) ?? "";
const json = (payload: unknown, status = 200) => Response.json(payload, {status, headers: {"Cache-Control":"no-store"}});
async function equalSecret(actual: string, expected: string) {
  if (!actual || !expected) return false;
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [a,b] = await Promise.all([hash(actual),hash(expected)]);
  let difference = 0; for (let i=0;i<a.length;i++) difference |= a[i]^b[i]; return difference === 0;
}
async function rpc(name: string, args: Record<string, unknown> = {}) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!key || !env("SUPABASE_URL")) throw new Error("Missing backend configuration");
  const res = await fetch(env("SUPABASE_URL")+"/rest/v1/rpc/"+name, {
    method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer "+key, apikey:key}, body:JSON.stringify(args)
  });
  if (!res.ok) throw new Error("Backend request failed");
  return await res.json();
}
Deno.serve(async req => {
  if (req.method !== "POST") return json({error:"Method not allowed"},405);
  if (!await equalSecret(req.headers.get("x-booking-email-relay") ?? "",env("BOOKING_EMAIL_RELAY_SECRET"))) return json({error:"Unauthorized"},401);
  try {
    const body = await req.json();
    if (body.action === "claim") {
      const rows = await rpc("claim_event_reminder_emails");
      return json({jobs: rows.map((r: Record<string, unknown>) => {
        const mail = eventReminderTemplate(r);
        return {id:r.id, token:r.token, mail:mail ? {...mail,to:r.email} : null};
      })});
    }
    if (!/^[0-9]+$/.test(String(body.id)) || !/^[0-9a-f-]{36}$/i.test(String(body.token))) return json({error:"Invalid claim"},400);
    const args = {p_id:String(body.id),p_token:String(body.token)};
    if (body.action === "current" && typeof body.email === "string") return json({current:await rpc("event_reminder_email_is_current",{...args,p_email:body.email})});
    if (body.action === "finish" && ["accepted","rejected","ambiguous"].includes(body.outcome)) return json({finished:await rpc("finish_event_reminder_email",{...args,p_outcome:body.outcome})});
    return json({error:"Invalid action"},400);
  } catch { return json({error:"Reminder service unavailable"},503); }
});
