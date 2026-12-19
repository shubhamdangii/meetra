# Booking waitlist email copy
The existing Supabase outbox already enqueues requested for a pending
approval request and waitlisted for capacity-based waiting. Do not change
the stored status or create another dispatcher. The existing claimant is
public.claim_booking_emails(); it serves only verified email addresses
to the service role. It retries safe failures, avoids duplicate claims and
skips superseded jobs (e.g. immediate approval sends the latest status instead
of a stale waitlist email).

The live booking-email Edge Function performs template selection. Its source
lives in `supabase/functions/booking-email/` and imports the ESM copy of
`booking-waitlist-template.js`. For requested and waitlisted jobs it returns
the branded subject, plain body, and htmlBody. Other booking statuses keep
their existing copy. The existing Apps Script Code.gs sender passes
`htmlBody` only when present, using the existing MailApp sender, claim/finish
handling, polling trigger and secrets. No second dispatcher is needed.

The template does not claim approval, payment or QR pass has happened.
The approved test action renders a dummy request, prefixes its subject
with [TEST], and creates no booking. The test was successfully executed
with a temporary, explicitly approved admin recipient override; that
override was removed afterward. Future test runs use the configured
BOOKING_EMAIL_TEST_RECIPIENT. Do not run the claimant for a test.

## Scheduled event reminders (separate from booking email)
Apply the new migration only after review. It defaults to disabled. Deploy
`supabase/functions/event-reminder-email` using the existing booking relay
shared secret, configured as `BOOKING_EMAIL_RELAY_SECRET` in Edge Functions
secrets. Keep gateway JWT verification on. Add `event-reminder-sender.js`
as a separate file in the existing authorized Apps Script project and a
five-minute time-driven trigger for `deliverMinglosEventReminders`. It shares
the existing script lock, mail quota and MailApp authorization (with a separate HTML send function); never edit the existing
booking trigger. Verify the authenticated disabled claim returns no jobs, then
enable using `insert into private.app_settings values
('event_reminder_email_enabled','true') on conflict (key) do update set value='true';`.
Disable instantly using the same setting with value 'false'. No booking is
modified and no historical reminders are backfilled. Ambiguous send outcomes
are intentionally not retried.
