# Direct host promotion (User Management)

Only a verified main admin with recent authenticator verification can use **User Management → Make host**. Confirm the member and active host city, and enter an audit reason. A currently verified, active signed-in member profile is required. Existing active hosts are not promoted twice; inactive or revoked hosts must use the existing review/restoration route. Pending host-creation approvals must be resolved first. If an open application exists it is approved with no automatic event assignment. The public host profile uses the member's existing public name, avatar and bio; it does not expose private contact information.

The transaction creates the host, one personal host_app_approved notification with /host/ link, a log entry, and delivery status rows. An existing application trigger deduplicates against the new notice. Email uses only the current verified login email (not a manually edited profile email), and WhatsApp requires a verified subscription plus the separate opt-in under Profile → WhatsApp notifications. No historical promotions are backfilled. Retries use claim tokens and a final current-host/recipient check; ambiguous sends are not retried.

## Isolated staging verification
- Apply migration 20261215100000_direct_host_promotion.sql to the staging database only after the previous booking WhatsApp migration. Both new channel flags default OFF.
- Run node --experimental-strip-types web/tests/audit/booking-whatsapp-api.mjs for pure WhatsApp templates and, in CI, disposable SQL regression; node --test email-relay/host-promotion-sender.test.cjs tests HTML and delivery outcomes.
- No temporary user is required in production. For controlled staging email/WhatsApp sends use synthetic users with authorized recipient allowlists, never copied production recipients. Keep flags OFF until the providers are configured.

## Email setup (required before marking email delivery live)
Deploy host-promotion-email as a JWT-verified Supabase Edge Function. Reuse the authorized relay secret BOOKING_EMAIL_RELAY_SECRET in the function secret store. Set HOST_PROMOTION_EMAIL_MODE to staging or production matching the exact project; in staging set HOST_PROMOTION_EMAIL_ALLOWED_RECIPIENTS to the specific authorized QA recipient(s). Never store credentials in Git. Add email-relay/host-promotion-sender.js to the existing authorized Apps Script relay, and schedule deliverMinglosHostPromotions with a five-minute time trigger. It uses the existing relay configuration/lock/quota; do not modify existing booking triggers. Verify authenticated disabled claim returns no jobs and verify a controlled staging delivery before enabling.

Only then set private app setting host_promotion_email_enabled to true. Setting it to false stops claims and final eligibility. For actual members with no verified non-placeholder email, status is skipped.

## WhatsApp setup (requires Meta approval and active configured sender)
Meta utility template name: minglos_host_promoted, language en, body:
> Hi {{1}}, congratulations! The Minglos Team has made you a host. Your Host desk is ready. Open it here: {{2}}. — The Minglos Team

Body variables: public display name and the environment-specific Host desk URL. No event or payment fields. Deploy host-promotion-whatsapp using the existing booking WhatsApp shared configuration and verification secret. Set private app setting host_promotion_whatsapp_worker_url to the authorized endpoint in that environment. Ensure the edge gateway and worker authenticate webhook calls as the existing booking worker does. Staging sends are restricted by the existing staging recipient allowlist. WhatsApp requires both booking WhatsApp transport enabled and host_promotion_whatsapp_enabled=true; the latter remains OFF until the approved template and controlled delivery have been verified. The signed Meta receipt handler's existing opaque receipt table updates delivery state through a new trigger.

Do not enable either external channel until its infrastructure and delivery test are confirmed. The in-app notification and host access work independently of the two external providers.
