# WhatsApp Cloud API readiness — zero-cost, staging-first

Status: design and test plan only. No production send, paid message, permanent token, database migration, or Meta template submission is enabled by this document.

## Verified staging schema

`public.user_private` stores phone and phone_verified_at; current app policies resolve membership via `private.current_user_id()` rather than assuming auth.uid() is the public user ID. `public.member_notification_preferences` does not currently contain WhatsApp consent. `public.seat_requests` has event_id, user_id, and status. Existing private phone fields must never be exposed to unrelated members.

## Consent specification

- Two independent optional, unchecked permissions: reservation/service updates and promotional event announcements. Not required for booking or signup; email and Your plans remain available.
- Require a verified WhatsApp number and explicit action by the authenticated member. Do not infer consent from a phone on file, past bookings, offline event attendance, or the 91/86 contact list.
- Proposed append-only consent event records: member user ID (FK to public.users), category (utility or marketing), action (grant or withdraw), server timestamp, policy/version identifier, evidence source, and server-generated number binding (keyed hash of normalized verified number; no plaintext duplication). Current consent is the latest event for category and current verified number; missing, unverifiable, withdrawn, changed number and unclear state are all denied.
- Keep the table in a non-exposed schema; RLS enabled as defense in depth; no anonymous or general authenticated direct grants. Server-side authenticated consent endpoint derives user ID from the existing trusted mapping, validates verified current number, takes user-selected category and action, and writes server-generated metadata. Never accept user-provided ID, phone-verification state or timestamp. Implement a narrowly scoped authenticated read of own consent state, no public access. Do not give server credentials to the browser.
- Handle withdrawal in profile and inbound opt-out (including STOP) before any further send. Review retention/deletion with legal owner; keep only necessary consent evidence. No old-contact backfill. No bulk marketing automation.
- In sender, default disabled and test mode only (verified allowlisted test recipient), check current consent and eligibility immediately before sending, block regulated offerings and ambiguous categories (including alcohol-inclusive events), ensure correct approved template, prevent duplicates by durable logical event key, avoid retrying permanent errors and respect provider limits. No payment changes or production activation.

## Draft utility templates (not submitted; Meta category decision applies)

All templates are for an existing user's specific booking, never promotion. Example values: Guest, Board Games & Chai, MG-TEST-001, 27 Dec 2026. Avoid real customer data in tests.

| Template name | Body | Trigger |
| --- | --- | --- |
| minglos_booking_requested | Hi {{1}}, Minglos received your seat request for {{2}}. Your reference is {{3}}. Check Your plans for the status: https://minglos.in/saved/ | Seat request recorded |
| minglos_booking_approved | Hi {{1}}, your seat request for {{2}} has been approved. Booking reference: {{3}}. Check Your plans for the latest reservation details: https://minglos.in/saved/ | Approval recorded |
| minglos_payment_confirmed | Hi {{1}}, Minglos has verified your payment for booking {{2}}. Check Your plans for your confirmed booking and pass: https://minglos.in/saved/ | Verified payment only |
| minglos_event_reminder | Hi {{1}}, this is a reminder for your confirmed booking {{2}} on {{3}}. Check Your plans for the latest meeting details: https://minglos.in/saved/ | Confirmed eligible booking, scheduled once |
| minglos_booking_cancelled | Hi {{1}}, your Minglos booking {{2}} has been cancelled. Check Your plans for details and any applicable refund updates: https://minglos.in/saved/ | Cancellation recorded |
| minglos_refund_update | Hi {{1}}, the refund status for your Minglos booking {{2}} has been updated. View the current status in Your plans: https://minglos.in/saved/ | Actual refund state transition |

No promotional template is being submitted or used. OTP requires Meta authentication-specific template approval and a separate security design, not utility messaging.

## Required verification before deployment

- Test staging user A vs user B, unauthenticated denial, server-only writes and non-forgeable evidence.
- Grant utility only; marketing remains denied. Withdraw utility; subsequent sends denied immediately. Changed/unverified phone denies sends. Repeated event produces only one attempt. Regulated or ambiguous event denies sends.
- Tests use mock provider and no outbound customer traffic. Real free Meta test uses test sender and the approved allowlisted recipient only, after explicit temporary-token authorization. Do not store token in repository, staff browser UI, or client bundle.
- Signed delivery webhook verification, idempotent status update and no raw secrets/phone leakage in logs; acceptance by provider is distinct from delivered status.
- Production activation depends on verification, eligible production number, explicit user budget approval, correct legal identity and consent capture, approved templates and staging test pass. No billing setup until separately approved.

References: https://business.whatsapp.com/policy and https://supabase.com/docs/guides/database/postgres/row-level-security .
