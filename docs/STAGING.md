# Minglos staging workflow

Production remains https://minglos.in/ and uses only the main branch. Do not manually run the production Pages workflow on another ref. New work branches from staging, merges to staging after tests, and the tested staging commit is promoted to main only after explicit approval.

Staging is a **separate Supabase project** and **separate static hosting deployment**. Never use the production project ref eqzwolwhecotwiphmjrd, production DB password, payment keys, email delivery secrets, push credentials or OAuth client secret in staging.

## One-time provisioning (not yet complete)
1. Create `meetra-staging` in Supabase and choose a distinct database password. Provision the schema through migrations, with the three historical host-photo validators adjusted to the staging project ref, and substitute synthetic main-admin identities before the historical MFA migration. The MFA prepare/enforce migrations expect two confirmed accounts with enrolled factors; do not copy production auth identities, factors or sessions. Do not copy Vault secrets or Edge Function secrets. Verify RLS/grants and all scheduled jobs before enabling the API.
2. Copy public catalogue content only: cities, published upcoming and historic events, public event images, public game/trending settings and published merchandise. Preserve public content and dates, map host profiles to synthetic test host accounts, don't import real members, bookings, payment records, email/phone, chats, sessions, MFA, private media or admin audit data. Private venue details may be seeded as test fixtures. Create test admin, host, subadmin and member accounts, and synthetic booking/attendance/payment cases.
3. Create a separate Pages site (for example a separate meetra-staging hosting repo) or staging subdomain. Build only from the `staging` branch. Set:
   - `NEXT_PUBLIC_APP_ENV=staging`
   - `NEXT_PUBLIC_SUPABASE_URL=https://<staging-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY=<staging-publishable-key>`
   - `NEXT_PUBLIC_SITE_URL=<actual staging HTTPS site URL>`
   - `NEXT_PUBLIC_BASE_PATH=<hosting subpath or empty for separate domain>`
   Configure staging-only Supabase Auth redirect URLs. The deployment must use a separate Pages destination, not the main repo's production Pages site.
4. Confirm the stage banner, robots disallow, test login, independent data and free booking workflows. Google login, push enrollment, PWA install and real checkout are intentionally disabled in staging until independent sandbox integrations are configured. Enable sandbox Razorpay/test email only in the staging project, never with live credentials.
5. Run QA with `STAGING_SUPABASE_URL`, `STAGING_SUPABASE_ANON_KEY`, `STAGING_SITE_URL`. Link the local Supabase workspace to the staging pooler URL and supply a private `.secrets/staging-supabase.env` (never commit it); test/seed fails closed for the production ref.

## Promotion
- Staging checks run for pushes/PRs to staging; test all affected flows in the staging browser.
- Use PR staging -> main only after acceptance; production migration is applied separately after staging validation.
- Existing main-only build/deploy continues unchanged. Recheck live site with read-only smoke checks after release. Never create or alter real bookings merely to test.
