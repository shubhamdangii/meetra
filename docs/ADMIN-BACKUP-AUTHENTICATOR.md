# Admin backup authenticator: staged rollout only

This adds a second independent TOTP factor (not a bypass or recovery code). Phase 2 enforcement remains enabled. The existing Admin security dialog lists verified devices, accepts a fresh code from an existing device, creates a new QR, and verifies the new device. For removal, verify the factor you will keep; the last verified TOTP cannot be removed through ordinary Auth endpoints. Removal ends all project admin grants and requires a fresh login. Device changes write security activity and an in-app notification. External email alert delivery is not part of this change.

## Backend guarantees

The public RPCs accept no user/session identity or timestamp from the client. A request is bound to the authenticated admin session, requires a signed TOTP verification timestamp newer than its start and a currently verified factor linked to the real Auth session. The authorization is for one exact owned factor and operation, expires in two minutes, and is consumed atomically by the database trigger. Verified-factor mutations are serialized per account. The trigger also covers direct Auth REST verification/deletion, and blocks a third verified TOTP or deletion of the last TOTP. The native Auth enrollment endpoint can create an *unverified* factor; it cannot activate a second verified admin TOTP without the grant. Non-admin member factors are unaffected. Never expose service-role keys or grant access to the private tables/functions.

## Required staging gates (before production)

1. Use a separate Supabase project or local Supabase stack with disposable accounts. Confirm the deployed Auth version uses auth.sessions.factor_id, the native MFA verify flow updates auth.mfa_factors.status, the database owner can install the trigger, and the project allows two verified TOTP factors.
2. Run the database fixture and browser regression below. Additionally test against the *real isolated* GoTrue HTTP API: password-only enroll/verify/remove; AAL2 session without fresh step-up; authorized enrollment; third factor; same-factor and last-factor removal; stale/revoked sessions; cancellation and retry; member MFA; email-provider changes and first-factor recovery. No real admin accounts, codes or secrets are test fixtures.
3. Confirm both main admins can unlock the new admin grant check with their existing factor, including after a new login. Confirm each independently can enroll and log in with a second device. Confirm the native Auth responses, notification records, and Phase 2 flag.
4. Only after explicit deployment approval: apply the new migration separately, verify primary-factor login, then deploy the feature frontend. Do not run a blanket migration push. If a migration or staging check fails, stop; do not disable Phase 2.

## Recovery changes after this migration

The existing emergency recovery guide remains applicable **until this migration is applied**. After rollout, the Supabase owner must authorize factor removal before using Dashboard Authentication > Users > Remove MFA factors. Independently verify the affected owner's identity and secure their first-factor credentials, then revoke their sessions. From the privileged SQL editor, with the precise affected auth user UUID verified, run:

```sql
select private.admin_mfa_emergency_recovery('<verified affected user UUID>'::uuid);
```

This grants five-minute, factor-specific removal permits, revokes project admin grants and does not change enforcement. The owner must then use the dashboard to remove only that user's factors, confirm removal, and have them re-enroll from a trusted device. Recover one user and verify login before recovering the other. Never expose this function through the application; authorized SQL owner only. If the owner is locked out of Supabase itself use the independent Supabase account recovery process first. The procedure should be tested in staging before production.

## Tests

```sh
PGLITE_MODULE=/path/to/@electric-sql/pglite node web/tests/audit/admin-backup-authenticator-db.cjs
cd web
npm run typecheck
NEXT_PUBLIC_BASE_PATH="" npm run build
CHROMIUM_MODULE=/path/to/@sparticuz/chromium/build/index.js node tests/audit/admin-backup-authenticator-browser.cjs
```

The PostgreSQL WASM fixture simulates signed claims and Auth table mutations; the browser suite uses isolated HTTP mocks. Neither alone establishes compatibility with the deployed Auth provider. Do not treat the passing fixture as a production authorization/security audit.
