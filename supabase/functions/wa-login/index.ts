// Browser -> inbound WhatsApp challenge -> one-time Supabase session.
// Explicitly gated to an isolated staging project. No outgoing OTP or SMS.
import { admin, anonClient, randomSecret, safeEqual, sha256Hex } from "../_shared/common.ts";
import { configured, stageOrigin, waJson, waNumber } from "../_shared/wa-auth-env.ts";
import { indianPhone, validId, validSecret } from "../_shared/wa-auth-policy.ts";

const unavailable = () => waJson({ status: "error", error: "WhatsApp login is not available. Continue with your existing login method." });
const existing = () => waJson({ status: "error", error: "Use your existing Google or email login and verify your WhatsApp number in Profile first." });
async function member(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return error ? null : data.user;
}
async function eligible(id: string) {
  const { data, error } = await admin.rpc("wa_member_eligible", { p_user: id });
  if (error) throw error;
  return data === true;
}
async function lookup(phone: string) {
  const { data, error } = await admin.rpc("wa_account_lookup", { p_phone: phone });
  if (error || !data) throw new Error("Account lookup failed");
  return data as { owner: string | null; binding: string | null; contact: boolean };
}
async function reserve(phone: string, id: string) {
  const { error } = await admin.from("wa_login_bindings").insert({ phone, auth_id: id });
  if (!error) return true;
  if (error.code !== "23505") throw error;
  const { data, error: readError } = await admin.from("wa_login_bindings").select("auth_id").eq("phone", phone).maybeSingle();
  if (readError) throw readError;
  return data?.auth_id === id;
}
Deno.serve(async (req) => {
  if (!configured) return waJson({ error: "WhatsApp login isn't set up on staging yet." }, 503);
  if (req.headers.get("origin") !== stageOrigin) return waJson({ error: "Forbidden" }, 403);
  if (req.method === "OPTIONS") return waJson({});
  if (req.method !== "POST") return waJson({ error: "Use POST" }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 8192) return waJson({ error: "Too large" }, 413);
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) return waJson({ error: "Bad request" }, 400);
    if (body.action === "start") {
      const phone = indianPhone(body.phone);
      if (!phone || (body.purpose !== undefined && body.purpose !== "link" && body.purpose !== "login")) return waJson({ error: "Enter a valid Indian mobile number." }, 400);
      let linkUserId: string | null = null;
      if (body.purpose === "link") {
        const user = await member(req);
        if (!user) return waJson({ error: "Please log in first." }, 401);
        if (!await eligible(user.id) || !user.email_confirmed_at ||
            (user.phone && user.phone.replace(/^\+/, "") !== phone)) return unavailable();
        linkUserId = user.id;
      }
      const code = randomSecret(16), secret = randomSecret();
      const { data, error } = await admin.rpc("wa_start_challenge", {
        p_phone: phone, p_message_hash: await sha256Hex(code), p_secret_hash: await sha256Hex(secret), p_user: linkUserId,
      });
      if (error) throw error;
      if (!data) return waJson({ error: "Too many attempts. Wait a few minutes and try again." }, 429);
      return waJson({ ...data, secret, code, waNumber: "+" + waNumber,
        waLink: `https://wa.me/${waNumber}?text=${encodeURIComponent("MINGLOS LOGIN " + code)}` });
    }
    if (body.action !== "poll" || !validId(body.id) || !validSecret(body.secret)) return waJson({ error: "Bad request" }, 400);
    const secretHash = await sha256Hex(body.secret);
    const { data: r, error } = await admin.from("wa_login_challenges").select("*").eq("id", body.id).maybeSingle();
    if (error) throw error;
    if (!r || !safeEqual(r.secret_hash, secretHash)) return waJson({ error: "Not found" }, 404);
    if (r.purpose === "link") {
      const user = await member(req);
      if (!user || user.id !== r.link_user_id) return waJson({ error: "Forbidden" }, 403);
    }
    const now = new Date().toISOString();
    if (r.expires_at <= now) return waJson({ status: "expired" });
    if (r.status !== "verified") return waJson({ status: r.status });
    const { data: claim, error: claimError } = await admin.from("wa_login_challenges").update({ status: "used" })
      .eq("id", r.id).eq("secret_hash", secretHash).eq("status", "verified")
      .gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
    if (claimError) throw claimError;
    if (!claim) return waJson({ status: "used" });
    const phone = r.expected_phone;
    const account = await lookup(phone);
    if (r.purpose === "link") {
      const user = await member(req);
      if (!user || user.id !== r.link_user_id || !user.email_confirmed_at || !await eligible(user.id) ||
          (user.phone && user.phone.replace(/^\+/, "") !== phone)) return unavailable();
      if ((account.owner && account.owner !== user.id) || (account.binding && account.binding !== user.id)) return existing();
      // Unique phone AND unique auth_id reserve only one number for this member,
      // even if two distinct link challenges are completed concurrently.
      if (!await reserve(phone, user.id)) return existing();
      const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { phone: "+" + phone, phone_confirm: true });
      if (updateError) throw updateError;
      return waJson({ status: "done", linked: true, phone: "+" + phone });
    }
    let id = account.owner;
    if (id) {
      // Never log into an existing email/Google account solely from an editable
      // profile phone or an unconfirmed auth phone. Explicit signed linking is required.
      if (account.binding !== id) return existing();
    } else {
      if (account.binding || account.contact) return existing();
      // Random, non-deliverable email; cannot collide with an earlier public signup.
      const email = "wa-" + randomSecret(32) + "@wa.meetra.invalid";
      const { data, error: createError } = await admin.auth.admin.createUser({ phone: "+" + phone, phone_confirm: true, email, email_confirm: true });
      if (createError || !data.user) throw new Error("Account creation failed");
      id = data.user.id;
      if (!await reserve(phone, id)) return existing();
    }
    if (!await eligible(id)) return unavailable();
    const { data: u, error: userError } = await admin.auth.admin.getUserById(id);
    if (userError || !u.user || !u.user.phone_confirmed_at || !u.user.email_confirmed_at ||
        u.user.phone?.replace(/^\+/, "") !== phone || !u.user.email) return unavailable();
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
    if (linkError || link.user?.id !== id || !link.properties.hashed_token) throw new Error("Session creation failed");
    const { data: s, error: signError } = await anonClient().auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
    if (signError || !s.session || s.user?.id !== id) throw new Error("Session creation failed");
    return waJson({ status: "done", session: { access_token: s.session.access_token, refresh_token: s.session.refresh_token } });
  } catch {
    // Never log a phone, challenge, token, secret or raw webhook/auth response.
    return waJson({ error: "Couldn't complete WhatsApp verification. Try again or use Google/email." }, 500);
  }
});
