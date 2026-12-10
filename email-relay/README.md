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
