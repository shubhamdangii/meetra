# Booking waitlist email copy
The existing Supabase outbox already enqueues requested for a pending
approval request and waitlisted for capacity-based waiting. Do not change
the stored status or create another dispatcher. The existing claimant is
public.claim_booking_emails(); it serves only verified email addresses
to the service role. It retries safe failures, avoids duplicate claims and
skips superseded jobs (e.g. immediate approval sends the latest status instead
of a stale waitlist email).

Update the existing authorized sender, not a new relay. Add the global
bookingWaitlistTemplate(job) function from booking-waitlist-template.js.
In the sender's existing template-selection path, select this function's result
for the requested and waitlisted kinds; when it returns null fall back to
the existing payment, confirmation, decline and cancellation template.
Pass subject, body and htmlBody to the existing Gmail send call. Preserve the
existing claim/finish outcome handling, polling trigger and secrets. Do not
send a second message, change recipients or create a second trigger.

The template deliberately does not claim that an approval, payment or QR pass
has already happened. Its URL points to Your plans, not directly to checkout.
No production relay updates or test sends are performed by installing this
source into Git; the operator must update the authorized relay project and
verify the updated template with a controlled test booking.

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
