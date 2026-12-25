# WhatsApp Cloud API readiness — zero-cost, staging-first

Status as of 25 December 2026: minglos.in domain verified in Meta. A single authorized Meta test-account message was accepted by the API, but Meta's later delivery webhook on 25 Dec 2026 reported failed, error 131031 (Business Account locked). No resend was attempted. Business Support Home lists zero account issues and no reviewable activity violation; business verification remains in progress. This contradiction needs resolution via Meta's official support/review channel before any further outbound testing. No billing or production WhatsApp was enabled.

## Verified existing implementation

Do not create a second booking opt-in system. The existing staging database already has private booking_whatsapp_subscriptions, booking_whatsapp_challenges, booking_whatsapp_outbox and booking_whatsapp_receipts. Public authenticated RPCs start, read and stop the member's own booking subscription. The existing profile BookingWhatsAppSettings uses an explicit inbound WhatsApp challenge (15 minutes), shows only the last four digits and offers STOP/disconnect. Host-account notifications are an additional independent choice. A number on file, legacy whatsapp_ok, an old booking or offline attendance is not sufficient consent.

The main branch's existing `docs/BOOKING-WHATSAPP.md` and `supabase/functions/_shared/booking-whatsapp.ts` specify the actual template identifiers, parameter order and transport controls. Use those identifiers instead of inventing conflicting templates. No promotional messaging, OTP, bulk sends or automated reminders in this initial rollout; each needs separate design, eligibility and consent where applicable.

Read-only database checks: both staging (xzpujadspyhrtassekkd) and production have booking and photo WhatsApp disabled, with no configured booking worker URL or hook secret. Staging Edge Function inventory does not contain booking-whatsapp-worker or booking-whatsapp-webhook; the legacy wa-webhook is a separate login workflow and must not be overwritten. The original booking-specific worker/webhook implementation exists in repository history (59b4633). Review and restore only staging-isolated functionality, never silently restore production sending.

## Verified local mock regression

The exact main-branch shared helper and API test blobs were tested with Node 24:
- ten template payloads, correct amounts and staging links
- explicit opt-in parser and STOP
- sender staging allowlist and project isolation
- signature verification
- provider acceptance versus delivery status, rejected, rate limited and ambiguous responses

No network requests to Meta or real customer data in these tests. Full synthetic database regression remains pending until its disposable PGlite test dependency is available. A mock pass and API acceptance are not proof of a successful real booking notification.

## Remaining gates

1. Keep production disabled; do not add billing, tokens to Git, or customer recipients. Verify why the original worker/webhook are absent, then restore and audit the staging-only functions without touching legacy login webhook.
2. Resolve the provider-reported account lock through Meta's official support/review process, then verify real test delivery and business-verification eligibility. Connect a signed staging callback without replacing any existing callback unless explicitly approved. Make sure only the authorized test sender/recipient can send, even if configuration is incorrect.
3. Submit only necessary existing utility templates, matching exact names/variables in docs/BOOKING-WHATSAPP.md, after confirming test WABA rules and costs; no paid sends.
4. Test profile challenge, grant/withdraw, actual controlled free/sandbox booking transitions, durable deduplication, eligible event content and receipt updates. Verify unauthenticated/member isolation, fail closed for missing consent, no message to unverified or unapproved numbers and no stale or regulated-event sends. No paid booking or real customer traffic.
5. Update website privacy disclosure to accurately identify the provider, purpose and withdrawal options before enabling messaging. Keep marketing disabled. Confirm legal operator/address and partnership documents with the owners before editing legal identity or Meta business verification.
6. Production activation requires explicit approval, eligible production number and correct legal identity, approved templates, actual staging delivery and separately approved budget. Until then preserve email/in-app notifications and zero paid activity.

References: https://business.whatsapp.com/policy and docs/BOOKING-WHATSAPP.md.
