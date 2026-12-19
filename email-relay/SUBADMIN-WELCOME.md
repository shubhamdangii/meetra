# Sub Admin welcome (Minglos)

* Existing verified account: as soon as an approved city assignment is inserted,
  the existing bell/realtime toast (and opted-in browser push) receives a personal
  congratulations. The menu refreshes automatically for an online recipient.
* An email-only invitation sends an accurate invitation, not a claim that an account
  already exists; verified first sign-in adds the personal in-app welcome.
* The separate private email outbox resolves registered recipients from verified
  auth addresses, and recipients without an account from the actual approved invite.
  A role cancellation/removal prevents unsent mail. An additional city is a new
  assignment. Duplicate adds and ambiguous delivery outcomes cannot resend a mail.
* No historical notifications or mail are generated, and existing booking,
  reminder, host-promotion, admin approval or MFA behavior is not modified.

## Release steps

1. Audit the exact migration in isolated staging. The staging DB test uses
   rollback-only synthetic records and temporarily disables outbound push inside
   the transaction. Do not test by assigning real people in production.
2. Apply the reviewed SQL in production. Email remains disabled without
   `subadmin_welcome_email_enabled=true`. In-app notifications work immediately.
3. Deploy `supabase/functions/subadmin-welcome-email` with the existing
   `BOOKING_EMAIL_RELAY_SECRET` and JWT gateway verification. Set
   `SUBADMIN_WELCOME_EMAIL_MODE=production` on the production project only.
   On staging, the mode must be staging and the explicit recipient allowlist
   `SUBADMIN_WELCOME_EMAIL_ALLOWED_RECIPIENTS` must contain only approved test
   inboxes. The wrong project/mode always fails closed.
4. Add `subadmin-welcome-sender.js` as a new file in the existing authorized
   Minglos Apps Script sender. It uses the pre-existing relay URL/anon key/secret
   properties, script lock and Gmail quota. Add **one** 1-minute time-driven
   trigger for `deliverMinglosSubAdminWelcomes`. Do not alter the existing
   booking/reminder/host-promotion triggers. Verify disabled authenticated
   claim returns an empty queue and verify sender functionality with a
   specifically authorized controlled test inbox before enabling.
5. Activate only for new assignments:
   `insert into private.app_settings(key,value) values('subadmin_welcome_email_enabled','true') on conflict(key) do update set value=excluded.value;`
   Disable instantly using the same setting with value 'false'. The queue is
   instant, the relay normally polls within approximately a minute, and
   provider/inbox delivery can take longer.
6. Existing roles are unchanged. Phone-only/unverified addresses receive only
   an in-app notice until a genuine email is available; no mail is sent to
   WhatsApp placeholder addresses. No WhatsApp messages are introduced.
