import { SUPABASE_URL } from "./common.ts";
import { validStage, validPhone, validSignature } from "./wa-auth-policy.ts";
export const stageOrigin = Deno.env.get("WA_LOGIN_STAGE_ORIGIN") ?? "";
export const waNumber = Deno.env.get("WA_LOGIN_DISPLAY_NUMBER") ?? "";
export const phoneId = Deno.env.get("WA_LOGIN_PHONE_NUMBER_ID") ?? "";
export const appSecret = Deno.env.get("WA_LOGIN_APP_SECRET") ?? "";
export const verifyToken = Deno.env.get("WA_LOGIN_VERIFY_TOKEN") ?? "";
export const configured = Deno.env.get("WA_LOGIN_ENABLED") === "true" &&
  validStage(SUPABASE_URL, Deno.env.get("WA_LOGIN_STAGE_PROJECT_REF") ?? "", stageOrigin) &&
  validPhone(waNumber) && /^\d+$/.test(phoneId) && appSecret.length >= 32 && verifyToken.length >= 32;
export function waJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Content-Type": "application/json", "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": stageOrigin, "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  } });
}
export const signed = (raw: string, signature: string) => validSignature(raw, signature, appSecret);
