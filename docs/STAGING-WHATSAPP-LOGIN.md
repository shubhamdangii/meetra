# Free inbound WhatsApp login — staging pilot

Only the isolated staging Supabase project `xzpujadspyhrtassekkd` and staging site
`https://shubhamdangii.github.io/meetra-staging/` are supported. Production remains unchanged.
The user enters their Indian mobile number, opens a prefilled one-time WhatsApp
message and sends it themselves. No SMS, outgoing OTP, outbound template or
automated reply is sent. A Meta Cloud API sender with incoming messages enabled is
still required; a normal personal WhatsApp number alone cannot authenticate the
webhook. Use the Meta test sender with approved test recipients before enabling
any live sender; availability/pricing of Meta and Supabase services are separate.

## Deploy safely
1. Apply migration `20261212010000_secure_wa_login.sql` only to staging. The
   staging verification script checks permissions, one-time redemption, expiry
   and rate limiting in a transaction (synthetic rows rolled back).
2. Deploy `wa-login` and `wa-webhook` to the staging project only with
   `--project-ref xzpujadspyhrtassekkd --no-verify-jwt`. Do not run config push
   (it could override Google settings). No changes to the booking webhook.
3. In the staging Edge Function secrets set these dedicated names:
   `WA_LOGIN_STAGE_PROJECT_REF=xzpujadspyhrtassekkd`,
   `WA_LOGIN_STAGE_ORIGIN=https://shubhamdangii.github.io`,
   `WA_LOGIN_DISPLAY_NUMBER` (digits including country code),
   `WA_LOGIN_PHONE_NUMBER_ID`, `WA_LOGIN_APP_SECRET`,
   `WA_LOGIN_VERIFY_TOKEN` (random at least 32 characters).
   Set `WA_LOGIN_ENABLED=true` only after all values are configured.
   Never commit or print secrets. No WhatsApp access token is required for inbound-only auth.
4. In Meta developer dashboard set callback URL to
   `https://xzpujadspyhrtassekkd.supabase.co/functions/v1/wa-webhook`,
   set the same verify token and subscribe to the messages field. Use a
   separate staging app/test number, not a production webhook.
5. Set `NEXT_PUBLIC_STAGING_WHATSAPP_LOGIN=true` in the isolated build and
   `NEXT_PUBLIC_STAGING_GOOGLE_LOGIN=true` only once independent staging Google OAuth is configured.
   Preserve existing email/Google providers and production configuration.

## Security model
- 128-bit random exact message and 256-bit independent browser secret, both stored hashed.
- Recipient ID and signed Meta sender must match; timestamp checked; five-minute expiry
  applies even after webhook verification, atomic one-time claim prevents replay.
- Four requests per phone/account in ten minutes, 120 globally per five minutes.
- Link only while signed into the existing confirmed email account, matching the
  session user at start and claim. Binding has unique auth ID and phone.
- No account takeover via editable contacts. If an existing profile contact
  matches an unbound number, the member must use Google/email and link first.
  An incorrect contact on another profile may require support review (never automatic merge).
- New WhatsApp-only users have a random non-deliverable placeholder email;
  explicit server auth identity binding is required for subsequent login.
- Banned, host and admin accounts cannot use the pilot. Existing MFA unchanged.
- No code, token, raw webhook or personal number logged by these functions.
- Actual user-initiated login can still be vulnerable to social engineering;
  users must never send a code someone else requested.

## Acceptance tests before activating real usage
Check correct and incorrect sender, invalid signature/recipient, expired and
replayed message, wrong browser secret, simultaneous poll, new signup,
existing account explicit link, conflict with another account, returning login,
and Google/email login unaffected. Test with synthetic staging accounts only.
