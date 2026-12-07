Minglos combined regression — 7 December 2026

Tested application commit: `7b3c482b7529162e5cb977126f53f2b3b415530b`.

Final result: all 18 suite groups passed after test-harness corrections. No new application defect was confirmed. No application or production database change was needed for this audit.

| Suite | Final result |
|---|---|
| `admin-state-regression.cjs` | Pass |
| `payment-regression.cjs` | Pass |
| `payment-webhook-regression.cjs` | Pass |
| `notification-worker-regression.cjs` | Pass |
| `payment-db-regression.cjs` | Pass |
| `memories-db-regression.cjs` | Pass |
| `swipe-db-regression.cjs` | Pass |
| `notification-reminder-db-regression.cjs` | Pass |
| `santa-isolated-db.cjs` | Pass |
| `navigation-regression.cjs` | Pass on rerun: connected journeys at 320px and 1366px |
| `booking-regression.cjs` | Pass |
| `admin-desk-regression.cjs` | Pass |
| `profile-regression.cjs` | Pass |
| `memories-regression.cjs` | Pass |
| `notifications-regression.cjs` | Pass |
| `games-regression.cjs` | Pass |
| `santa-room-regression.cjs` | Pass on unfiltered rerun: five isolated sessions and account switching |
| `swipe-regression.cjs` | Pass |

Connected journey

The added navigation regression follows visible UI links: Home → Explore → event → free seat request → My Plans → party games → Trivia → game list → past events → photo diary. It checks the optional-host placeholder, request persistence, game answer reveal, review totals and horizontal bounds at 320px and 1366px.

Live checks

14 read-only page/viewport checks passed: Home, Explore, Games, Past events, Discover, My Plans and Admin at 390px and 1366px. All returned HTTP 200, with no captured page errors or horizontal overflow. Admin correctly redirected the signed-out browser to login. The deployed service worker reported build `1796638157-7b3c482`.

The prerendered HTML referenced 14 distinct local link paths; all target export files existed. This covers static targets, not every possible dynamic record or query combination.

Test-harness corrections

- Initial connected journey selected a hidden desktop My Plans link on mobile. It now clicks the visible navigation link; both connected journeys passed on rerun.
- The shared game filter intentionally excluded Santa from the regular-games suite. The dedicated Santa-room suite was therefore rerun without that filter, and all lifecycle/privacy checkpoints executed and passed.

Verification boundaries

Signed-in browser tests use isolated mock accounts, API responses and provider callbacks. Database tests use disposable PostgreSQL fixtures; the Santa database suite passed 66 assertions. Live checks were signed-out and read-only. No live booking, review, vote, payment or push test was submitted.

Still pending: real Google-account journeys; physical Android/iPhone push delivery and notification taps; production multi-device realtime rehearsal; real payment-provider verification. QR/check-in and Razorpay webhook configuration remain deferred. General host-dashboard behaviour was not rehearsed with a real host account in this audit.

Reproduction

Build once with `NEXT_PUBLIC_BASE_PATH="" npm run build --prefix web`. Browser audit scripts require `CHROMIUM_MODULE` pointing to an installed `@sparticuz/chromium@158.0.0` module. Database audit scripts require `PGLITE_MODULE` pointing to `@electric-sql/pglite@0.6.1`. Run scripts sequentially because several share a localhost port. Set `GAMES_FILTER="^(?!.*Santa)"` only for `games-regression.cjs`; clear it for `santa-room-regression.cjs`.
