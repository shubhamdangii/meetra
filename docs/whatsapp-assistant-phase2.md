# WhatsApp assistant Phase 2 (staging only)

This extends the read-only pilot with explicit, confirmation-bound commands.
No Meta API calls, model usage or production deployment are required for development.

* EVENTS lists event refs; BOOK <ref> 1 (or 2) previews a free event request. The database
  checks availability, cutoff, duplicate requests and returns actual pending/waitlisted state.
* BOOKINGS lists eligible cancellation commands; CANCEL <ref> previews cancellation.
* SET name / profession / bio / city <value> previews one allowlisted profile update.
* CONFIRM <uuid> executes the exact stored action within 10 minutes. A new preview replaces the old one.
* Paid bookings, checkout records, and refund cases continue through the existing secure website.
* Both verified Auth and profile phones must match. No arbitrary member ID, admin status, phone
  or email changes are accepted. The existing login path is preserved.
* Transaction uses existing seat-allocation locks and payment checkout lock. A changed booking,
  event or profile invalidates a preview. Existing database triggers handle queue and site notifications.

## Staging verification before enabling
1. Apply both WhatsApp migrations only to a disposable Supabase staging project.
2. Test service-only RPC grants, unlinked/banned users, cross-account token attempts,
   concurrent duplicate confirms, expired tokens, stale event/booking/profile changes,
   full capacity, booking cutoff, paid event redirect, cancellation and profile score refresh.
3. Run node --test supabase/functions/_shared/wa-actions.test.mjs and the Phase 1 tests.
4. Once a Meta test sender is configured, use an explicit authorized test-number allowlist
   and set WA_ASSISTANT_PILOT=true and WA_ASSISTANT_ACTIONS_PILOT=true only on staging.
5. Rollback: unset the action flag. Do not deploy/enable production until the integration passes.
6. Before production, automate deletion of expired private.wa_pending_action records and
   stale inbound dedupe IDs. Pending previews contain the proposed public profile value;
   retain only as long as needed. Implement durable delivery/notification outbox and spend cap.

Still pending: proactive WhatsApp notifications, LLM parsing, full profile/private fields and
photos, paid checkout and refunds inside chat, management dashboard and human handover.
