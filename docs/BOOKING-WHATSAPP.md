# Minglos transactional WhatsApp (staging first)

**Disabled by default.** No existing user is automatically subscribed, no old
booking is backfilled, and no credentials or real recipient data belong in Git.
This integration does not enable WhatsApp login or change payment/booking rules.
The existing email and in-app notification flows stay independent.

## Flow

Profile → Account settings → WhatsApp notifications → Connect WhatsApp →
open the WhatsApp link and send the prefilled verification message. The
authenticated profile creates a random single-use 15-minute challenge; Meta's
signed webhook proves control of the sending number and records opt-in. The UI
shows only the last four digits. Users can disconnect or reply STOP. The number
is not visible in profiles, event attendee circles, host requests or public APIs.

Booking state changes insert private outbox records. The scheduled worker
claims them, checks consent and the latest state again, then sends approved
utility templates. Free approval confirms the booking; paid approval requests
payment; a confirmed paid amount comes from the server's actual booking payment
state. Processed refunds have independent, deduplicated receipts. Templates
contain no private address, QR pass or other sensitive details. Payment and
refund totals are paise converted to INR; links open the authenticated Saved page.
Provider acceptance is not delivery: signed status receipts update the outbox.
Rate limits retry with backoff; ambiguous network outcomes are marked uncertain,
not automatically retried. Staging rejects destinations not explicitly allowed.

## Provision Meta (requires owner access)

1. Open the existing Minglos app in [Meta for Developers](https://developers.facebook.com/apps/).
   Add WhatsApp Business Platform, select a WABA, and start with Meta's test
   sender / owner-approved test recipient. Do not disconnect or migrate the
   owner's ordinary WhatsApp number. Use a dedicated business number for live
   operation or verify the applicable coexistence/migration options first.
2. Obtain the sender's Phone Number ID, the display number and authorized API
   access. For live use configure a suitably scoped system-user token following
   Meta guidance, and complete business/number verification as applicable.
3. Create the utility templates below in WhatsApp Manager, language **English
   (en)**, positional body variables, and wait until approved. No marketing.
   Sample variables: event title = Board Games & Chai; date = 13 Dec 2026,
   07:00 PM IST; reference = MG-123; amount = INR 99.00; link =
   https://minglos.in/saved/. Actual approval and pricing depend on Meta.
4. Set the following secrets in **staging** Supabase Edge Function Secrets
   (no tokens in chat, client JS, commit, or logs). Verify the project ref is
   xzpujadspyhrtassekkd before proceeding.

| Secret | Value |
|---|---|
| WA_BOOKING_ACCESS_TOKEN | Sender's access token |
| WA_BOOKING_PHONE_NUMBER_ID | Meta sender phone number ID |
| WA_BOOKING_APP_SECRET | Meta app secret for signature checks |
| WA_BOOKING_VERIFY_TOKEN | Newly generated high-entropy verification token (32+ chars) |
| WA_BOOKING_HOOK_SECRET | Independently generated 32+ character scheduler secret |
| WA_BOOKING_GRAPH_VERSION | Supported Graph API version, e.g. v27.0 if available |
| WA_BOOKING_MODE | staging |
| WA_BOOKING_ALLOWED_RECIPIENTS | Comma-separated Meta-approved QA recipient numbers, E.164 digits without plus |

5. Apply migration `20261212000000_booking_whatsapp.sql` in staging only.
   Deploy functions `booking-whatsapp-worker` and
   `booking-whatsapp-webhook` (JWT gateway check disabled; both implement
   their own authorization). The latter is the Meta callback URL:
   `https://xzpujadspyhrtassekkd.supabase.co/functions/v1/booking-whatsapp-webhook`.
   Verify the callback with WA_BOOKING_VERIFY_TOKEN and subscribe the
   WhatsApp account to the messages field. Don't overwrite an active callback
   for another app / use case; use a separate test app or route both if needed.
6. Set these private app_settings on the staging database through an authorized
   secret-management workflow. Do not log or print the hook secret:
   - booking_whatsapp_worker_url → staging function URL for booking-whatsapp-worker
   - booking_whatsapp_hook_secret → same value as WA_BOOKING_HOOK_SECRET
   - booking_whatsapp_display_number → actual test sender digits, no plus
   - booking_whatsapp_enabled → true **last**, once templates/functions are ready.
7. Log in as a QA user, connect using an allowlisted recipient, submit a
   free and paid request, exercise the approval/payment/refund transitions with
   controlled sandbox data, confirm real WhatsApp notifications and opt-out.
   No real payment or customer send in staging. Run the local regressions
   below in addition to the actual sender test.
8. Release only after approval. Production requires its own WABA/sender setup,
   secrets and verified callback, and WA_BOOKING_MODE=production. Never copy
   test secrets or opt-ins into production. Set booking_whatsapp_enabled=false
   to pause queueing/sends. Email and in-app updates remain available.

## Template copy (English, utility, pending Meta approval)

All templates include event/date/reference and direct account link. The first
three values are always ordered event, date, reference. Payment/refund templates
add amount before link. Do not change the variable order without updating tests.

| Name | Body |
|---|---|
| minglos_booking_requested | Minglos received your seat request for {{1}} on {{2}}. Reference: {{3}}. Your seat is not confirmed until approved. View updates: {{4}}. Reply STOP to opt out. |
| minglos_booking_waitlisted | You're on the waiting list for {{1}} on {{2}}. Reference: {{3}}. We'll update your booking when a seat is available. View updates: {{4}}. Reply STOP to opt out. |
| minglos_payment_pending | Your seat request for {{1}} on {{2}} is approved. Reference: {{3}}. Complete payment to confirm your booking: {{4}}. Reply STOP to opt out. |
| minglos_booking_confirmed | Your free booking for {{1}} on {{2}} is confirmed. Reference: {{3}}. View your booking: {{4}}. Reply STOP to opt out. |
| minglos_payment_confirmed | Your booking for {{1}} on {{2}} is confirmed. Reference: {{3}}. Payment received: {{4}}. View your booking: {{5}}. Reply STOP to opt out. |
| minglos_booking_declined | Your request for {{1}} on {{2}} was not approved. Reference: {{3}}. View updates: {{4}}. Reply STOP to opt out. |
| minglos_booking_cancelled | Your booking request for {{1}} on {{2}} has been cancelled. Reference: {{3}}. View updates: {{4}}. Reply STOP to opt out. |
| minglos_refund_processed | Minglos has processed a refund for {{1}} on {{2}}. Reference: {{3}}. Refund amount: {{4}}. View updates: {{5}}. Reply STOP to opt out. |

## Regression tests

- `node --experimental-strip-types web/tests/audit/booking-whatsapp-api.mjs`
- `PGLITE_MODULE=<file-url-to-pglite-entry> node web/tests/audit/booking-whatsapp-db.mjs`
  Install PGlite in an isolated dev directory if not available.
- `cd web && npm run typecheck && npm run test:unit`
- Test actual signed Meta callback with an allowlisted number and approved templates
  before enabling production. Reminder scheduling is not in this initial release.

## Staging delivery evidence for Meta review

The staging worker emits `booking_whatsapp_send_result`, and the signed
webhook emits `booking_whatsapp_delivery_status` for explicitly allowlisted
recipients. Only the provider HTTP status, lifecycle status and bounded numeric
error code are logged, never the recipient, message content, token or message
ID. A successful API submission alone is not delivery.

Record the real staging user journey continuously: sign in with a consenting
QA user, connect WhatsApp using the profile challenge, trigger a sandbox booking,
show the actual received confirmation on the approved test recipient, and
demonstrate STOP/disconnect. Keep credentials and unrelated personal data off
screen. Do not submit a mocked test, API acceptance or fabricated recording as
delivery evidence. Keep the booking sender disabled until configuration and
approved templates are verified. A test-only transport smoke check cannot
substitute for the full booking flow.

## Private event photos (disabled by default)

After creating and approving the Meta utility template `minglos_event_photos_ready` (English), a main administrator can enable `event_photo_whatsapp_enabled=true` in private app settings only after the existing booking WhatsApp sender is configured and verified. Missing/false disables this photo channel; there is no retroactive send. Each new/replaced album notifies eligible opted-in attendees only, with a login-gated Minglos link rather than a raw Drive URL. Unpublishing/replacing the album or losing booking eligibility blocks stale sends. Staging retains the existing recipient allowlist.

Template body: Your photos from {{1}} on {{2}} are ready! Open your private Minglos album: {{3}}. Reply STOP to opt out.

Minglos controls access to the event link, not access to a copied Drive folder URL. Hosts must restrict Drive sharing to the eligible recipients' Google accounts for genuinely private photos.
