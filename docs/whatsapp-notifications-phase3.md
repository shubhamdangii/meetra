# WhatsApp notifications — Phase 3 outbox
No network sender, scheduled jobs or paid usage is enabled. This migration adds opt-in consent, a private transactional queue and manual reminder generation. Booking and payment changes and event changes enqueue references, not phone numbers or payment credentials. Existing website notifications remain intact.

## Staging checks
Apply after phases 1 and 2 in a disposable database. Verify opt-in is authenticated and defaults off, opt-out suppresses queued work, verified phones only, booking transitions, repeated payment callbacks, event changes and cancellation, reminder dedupe, capacity, and RLS. Preview aggregate counts using service-role wa_notification_preview; call wa_queue_due_reminders manually.

## Before real messages
Add a verified consent UI and STOP handling; approved Meta utility templates, a bounded worker with atomic claims and provider delivery reconciliation, current-state/consent rechecks, retry policy and budget limits. Event cancellation ordering may require using the authoritative cancellation operation rather than a trigger if requests are cancelled before the event status changes. No provider credentials or real phone numbers in GitHub. Do not deploy until staging tests pass.
