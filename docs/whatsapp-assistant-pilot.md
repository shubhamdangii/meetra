# Minglos WhatsApp assistant — pilot (not production)
This branch starts the end-to-end system with an intentionally read-only pilot.
The main branch and current login behavior are unchanged. No LLM calls or proactive
messages are introduced in this milestone.

## What is implemented
- Exact commands: HELP, EVENTS, BOOKINGS, PROFILE (some English/Hinglish aliases).
- Events are read from approved, active, future custom plans.
- Own booking statuses and profile checklist require an Auth-confirmed phone matching
  a verified profile phone. No role is elevated and no arbitrary user ID is accepted.
- Incoming Meta signatures continue to be verified by the existing webhook.
- Test number allowlist, five-minute freshness check and persistent message dedupe.
- Service-only snapshot RPC with no public execution grants.

## Staging checks (do not run on production yet)
1. Apply the pilot migration to a disposable Supabase staging project. Check schema
   compatibility, both verified/unverified phone lookups and access denied for anon
   and authenticated roles. No real member data or credentials in test logs.
2. Deploy the branch webhook to the staging project; keep its existing Meta secrets in
   Supabase secrets, never source control. Use a Meta test sender.
3. Set WA_ASSISTANT_PILOT=true and WA_ASSISTANT_TEST_NUMBERS to comma-separated
   international digits of authorized testers only. Leaving either unset disables replies.
4. Test invalid signatures, replayed messages, old timestamps, existing login codes,
   own booking visibility and wrong-account protection. Verify Meta delivery and cost.
5. Run the pure unit tests: node --test supabase/functions/_shared/wa-assistant-core.test.mjs.
6. Periodically remove old deduplication rows after the retry window on staging;
   delivery retries/status reconciliation and retention automation belong in the next stage.

## End-to-end remaining work
- Add a durable inbox/outbox, delivery retry/status reconciler, approved Meta templates,
  opt-in and opt-out controls, per-member rate limits and admin spend controls.
- Use existing booking rules and verified member scope for explicit confirmation-based
  request, cancellation, reconfirmation and profile field updates. Do not grant an
  LLM direct database/admin access or permit it to approve seats, infer payments or bypass RLS.
- Use existing Razorpay checkout/refund flows; verify payment webhooks, never collect
  card or banking credentials in WhatsApp.
- Hook committed database state transitions to notifications, deduped by event/transition:
  approval, cancellation, waitlist, payment/refund, reschedule/location and review reminders.
- Add small LLM intent parser only on ambiguous conversations; no personal profile data,
  login codes, keys or raw chat history in prompts; validate proposed operations and require
  explicit confirmation before writes. Keep routine commands deterministic.
- Add human handover, admin controls/audit and usage reports, staged integration tests,
  privacy review and rollout. Do not enable paid usage until the owner approves.
