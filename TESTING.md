# TESTING — current QA checklist

Updated 2 January 2027 IST · Shubham-approved repository cleanup. Historical test transcripts are archived in Git, not copied into this active checklist. Follow [MINGLOS-HANDOFF.md](MINGLOS-HANDOFF.md), [CLAUDE.md](CLAUDE.md) and [pre-launch rules](docs/PRE-LAUNCH.md). An item is ticked only with exact-revision evidence; historical success does not establish current actual account success.

## Current staging release

- [x] Exact published source b26d01756bc103916765a586dcd081a87b08fe79; [53251721941](https://github.com/shubhamdangii/meetra-staging/actions/runs/53251721941) build/typecheck/unit tests, isolated booking/payment/QR, Chromium and WebKit customer UI suites, Pages deployment/exact published revision all PASS.
- [x] Six mobile fixes: compact footer and profile, photo-only Past Experiences, form scroll, city chooser and always-present Request your plan. Desktop/tablet protected. [Chromium screenshots](https://github.com/shubhamdangii/meetra-staging/actions/runs/53251721941/artifacts/18447029019) · [WebKit screenshots](https://github.com/shubhamdangii/meetra-staging/actions/runs/53251721941/artifacts/18447621165). Artifact binaries not manually reviewed; no physical handset test claimed.
- [ ] Actual physical iPhone/Android smoke, manual before/after screenshots and full authenticated role journeys on exact current source. Prior role audit blocked by invalid_credentials / isolation guard; do not bypass guard, alter real accounts or claim real-role verification from fixtures.
- [ ] Actual public Safari runtime/console diagnostic recheck (historical cancelled-fetch/access-control issue during navigation); check only on exact current public version. Production release not authorized.
- [ ] Actual staging WhatsApp OTP receipt and owner-entered verification, Google real account/provider, approved isolated role lifecycle, gateway merchant migration/refunds, device push/QR camera where applicable. See open tracks in handoff.

## Safe test execution

Use the current normal staging source SHA, NOT an old candidate or assumed source branch. Test isolated fixtures, no real account/payment/booking/notification/production DB writes. Do not run seed/reset/clean-for-launch/QA against production. Confirm exact isolated project/environment and explicit scope before using any mutating script. Never expose keys/credentials; see CLAUDE.md and source scripts for actual configuration. For migrations, show exact SQL, get approval, verify target and record migration version; historical migration instructions remain in archive.

From web/ with appropriate authorized isolated config: npm ci; npm run typecheck; npm run test:unit; npm run build; npm run test:smoke; use existing test:db, test:host-apply, test:host-profile, test:event-times, test:cities, test:admin-cities, test:host-app-notify, test:santa and test:plan-ideas where affected, via synthetic/rolled-back DB fixtures. npm run test:e2e / qa:test only in approved isolated environment. Use existing scripts/ui-ux-audit.mjs, tests/audit/booking-regression.cjs, staging-four-role-audit.mjs and relevant role tests; inspect current CLI/config rather than assume flags. Normal hosting workflow is canonical for exact staging export gates.

Mandatory Playwright full iPhone WebKit and Android Chromium device descriptors/touch/UA/DPR, phone 320/360/390/412/430; protect 768/1024 touch/1366. Reproduce→red→green, normal/slow/empty/error, scroll/overflow/sticky/safe-area, forms/keyboard/touch/back, accessibility/images, console/network; exact mobile screenshots and public version verification. Do not confuse resized desktop with device emulation or emulation with actual handset. Retain gates; release hold on any required failure. See handoff for detailed current QA rules.

## Feature × role checklist for next authorized real-role audit

Unticked items below are audit coverage targets, not new bugs and not claims prior features failed. Older evidence is retained in archived TESTING.md; current role evidence must be refreshed before marking checked. Where wording refers to older UI, assert current approved equivalent and preserve rights/guards.

## Access
- [ ] Typing private URLs (admin, saved, profile, ticket, host) while logged out shows no private data _(logged-out)_
- [ ] Member typing /admin/ or /host/ is turned away _(user)_
- [ ] Host typing /admin/ is turned away _(host)_
## Navigation
- [ ] Account menu shows the right items (Admin desk) _(admin)_
- [ ] Account menu shows the right items (City desk) _(sub-admin)_
- [ ] Account menu shows the right items (Add a plan) _(host)_
- [ ] Account menu shows the right items (no team items) _(user)_
- [ ] Mobile bottom bar (Home, Explore, My plans, Account) _(admin)_
- [ ] Mobile bottom bar (Home, Explore, My plans, Account) _(sub-admin)_
- [ ] Mobile bottom bar (Home, Explore, My plans, Account) _(host)_
- [ ] Mobile bottom bar (Home, Explore, My plans, Account) _(user)_
- [ ] Logout, then log in as a different role (menu, bottom bar, data follow the new role) _(admin -> user -> host)_
## Host
- [ ] Create a brand-new event from scratch _(host)_
- [ ] Create an event with the optional Maps link _(host)_
- [ ] Add a new date to an existing event and send it to the team _(host)_
- [ ] A waiting request is not public yet _(host/user)_
- [ ] Team approves the new date (Approvals) _(admin)_
- [ ] Approved date goes live in Explore _(user)_
- [ ] Host desk lists own events only _(host)_
- [ ] Host sees who is coming to own event (count and photos, no names) _(host)_
- [ ] Host cannot see another host's event or guests _(host)_
## User
- [ ] Free event offers a request form with no payment _(user)_
- [ ] Empty name does not send a request (sad path) _(user)_
- [ ] Request a seat; double click sends once; refresh keeps it pending _(user)_
- [ ] Team approves the seat request (Seat requests) _(admin)_
- [ ] Notification and "You're in" after approval _(user)_
- [ ] Cancel the booking from Your plans _(user)_
- [ ] Past plans list with the host review prompt _(user)_
- [ ] Past event page says it ended and takes no request _(user)_
## Admin
- [ ] Set an event inactive, hidden from users, set active again _(admin)_
- [ ] Assign a host (sent for the other admin's approval) _(admin)_
- [ ] Dashboard counts an inactive event correctly _(admin)_
## Sub-admin
- [ ] City desk shows only the city tools _(sub-admin)_
- [ ] Sees only own-city requests; cannot change another city's event _(sub-admin)_
- [ ] Main admin can see the other city _(admin)_
## Public
- [ ] Public pages load without errors or sideways scroll (9 pages) _(logged-out)_
- [ ] Past date shows 'ended', no request button, offers the next date _(logged-out)_
- [ ] Lists mark events whose booking has closed _(logged-out)_
- [ ] Map zooms and pans _(logged-out)_
- [ ] Swipe deck matches Explore _(logged-out)_
- [ ] Other public checks (gallery, host form, menus, games, deep link) _(logged-out)_
- [ ] Landing page loads, no console errors (deployed site) _(logged-out)_
## End-to-end chains
- [ ] Chain 1: host proposes an event with every field filled (title, categories, dates/times, repeat, address, Maps link, seats, price, house rules) and again with optional fields empty _(host)_
- [ ] Chain 2: the request arrives in the admin desk with all the host's data; the Maps link opens _(admin)_
- [ ] Chain 3: second admin approval (QA_admin2); event live on Explore, event page, host desk, dashboard counts, Events library with identical details _(admin)_
- [ ] Chain 4: assign a host via the picker; host desk, event page and dashboard counts agree _(admin/host)_
- [ ] Chain 5: QA_user requests a seat; host and admin see it; approve; notification and seat counts agree on every screen _(user/host/admin)_
- [ ] Chain 6: add a date, edit a date, change schedule, cancel, delete, set inactive; every screen updates _(host/admin)_
- [ ] Chain 7: console clean and identical data on every role's screen after each step _(all)_
## Payments & refunds (admin Payments tab)
- [ ] Payments tab shows totals, and each payment with payment ID, order ID, booking, customer, amount, method, date and status _(admin)_
- [ ] Refund sheet shows original, already refunded and balance; blocks empty reason, amount over balance, bad number; double click sends one request; amount sent in paise _(admin)_
- [ ] Full refund sends the whole balance _(admin)_
- [ ] Refund management lists the 5 statuses, who started and approved, Razorpay refund ID, errors; "Check again" sends one call _(admin)_
- [ ] Refund request in Approvals shows paid, refunded, refund now, left after, reason, Approve and Reject _(admin)_
- [ ] Migration 20261129040000 applied on live (2026-11-29) - dry run in a rolled-back transaction first, then applied
- [ ] Edge functions pay-refund, payments, razorpay-webhook deployed (2026-11-29) - without credentials: pay-refund 403, webhook 503 "not set up"
- [ ] Live Payments tab as main admin, phone (375 px) and desktop, real data and refund sheet (view only, nothing sent) - browser pane, localhost
- [ ] Refund rules on live, 23/23 PASS in one rolled-back transaction (nothing saved, no notification delivered): start partial, Pending Approval, balance, maker-checker row, audit log, notification to other admin, duplicate blocked, own approval blocked, withdraw -> Rejected, over-balance / zero / empty reason blocked, Processing -> Part refunded -> Refunded, database blocks over-refund, fully refunded can't refund again, analytics, member cannot read payments / refunds / start a refund
- [ ] Razorpay checkout opens in Test Mode (ribbon seen); a failed Netbanking try left the order as "created"
- [ ] Successful Test Mode payment - NOT DONE: the browser pane blocks Razorpay's bank popup; the owner has to click Success himself
- [ ] Webhook sync (payment.failed / captured, refund.*) - NOT TESTED: RAZORPAY_WEBHOOK_SECRET not set yet (owner)
- [ ] Dashboard refund approve / reject by the other admin, Razorpay refund API, processed - NOT TESTED: notifies akash, waiting for "akash is informed"
- [ ] Automatic refund on decline/cancel with the new refunds table - NOT TESTED (needs the paid test seat)

## Additional high-risk and device coverage

- [ ] Host application and admin approval, host city/profile/photo, ownership/RLS, rejected/pending/approved lifecycle; no other hosts' private data.
- [ ] Seat request eligibility, free/paid/manual, one request per action/idempotency, approval/waitlist/cancellation/refund, expiry/capacity/repeated dates, codes/QR check-in.
- [ ] Admin/City Admin scopes: role-specific tools, host/venue/date approval, event activation/inactive count, review/moderation, payment/refund, audit/activity, authorization denial, inbox/notifications.
- [ ] Profile optional/required fields and verified phone/email, account deletion and export/privacy, no unverified account merge.
- [ ] Notification opt-in/recovery, private chat/room permissions, multiplayer, Santa game, guides/search/city routing, SEO metadata and staging noindex, performance/loading, legal pages and authentic event photos.
- [ ] Current normal staging public and isolated synthetic datasets; separate production smoke only with explicit owner approval. Do not send real notifications or gateway actions during test.
- [ ] Physical camera QR and OS device permissions, real slow network/keyboard/toolbars if required; report unavailable device/provider as NOT TESTED.

## Maintain this file

Use it as a concise current checklist, not a release-history journal. Record one exact revision, latest results and links, with separate outstanding coverage/limitations. Archive outdated reports via immutable Git snapshot before replacing; no repeated old logs. The repository's existing qa report generator can produce a fresh checklist in TESTING.md; use only in isolated authorized environment and do not merge accumulated historical output back. Keep regression programs untouched. See [historical full TESTING.md](https://github.com/shubhamdangii/meetra/blob/804cdb9beb30fe90a598903a32cd3d8478b4449a/TESTING.md) for exact older test commands, evidence, bug and rollback notes when required; do not read by default.
