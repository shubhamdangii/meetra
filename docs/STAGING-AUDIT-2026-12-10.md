# Minglos staging end-to-end audit — 2026-12-10

## Scope
Target: isolated staging only, 4 member accounts, 3 hosts, 2 main admins and 1 sub-admin. No production data changes, deployment, real payment or outbound messaging. Practice events and synthetic requests remain in staging. App code was not fixed; only the QA harness and manually dispatched staging-only test workflow were added/adjusted.

## Results
- 40/40 public page render checks including 20 routes at 1366px and 390px (run 1).
- 10/10 real browser logins; ten role/access checks; 17 authenticated route-render checks.
- Final functional run: 71 PASS, 2 FAIL, 2 BLOCKED. Combining the distinct public render checks from run 1 yields 111 passing checks, 2 failed and 2 grouped external/MFA blockers (not counting repeat runs).
- Local typecheck passed; 24/24 unit tests and 26/26 isolated PostgreSQL regression suites passed.
- Browser route checks verify HTTP success, staging banner, horizontal overflow and page errors. They are not exhaustive visual or click-by-click verification. Backend scenarios use the actual authenticated staging API.

## Confirmed gaps (staging)
| ID | Severity | Reproduction | Observed | Expected / fix direction |
|---|---|---|---|---|
| STG-01 | High | Create Secret Santa room with QA member; two other QA members join; host draws; joined member reads their assignments. | RPC creation/join/draw/status works; read of santa_pairs receives 42501 permission denied. The frontend loadGame makes this read and throws on any error. Repeated runs 1 and 4. | Grant only the required table privileges, retain existing RLS and verify own-pair/host/all-after-reveal privacy, outsider denial, room loading. Audit related Santa tables and storage grants. |
| STG-02 | High | Signed-in QA member swipes right on staging event; reload. | record_discover_swipe RPC PGRST202 (not found). The implementation is in db/discover_swipes.sql but staging bootstrap only applies supabase/migrations. Repeated runs 1 and 4. | Add a versioned migration for the required functions/columns, verify right/left/undo, unique counts, persistence, city leaderboard, anonymous-to-login transfer. |

No production impact is asserted. Do not grant broad permissions or bypass RLS.

## Additional observed safeguards
- Real staging rejects overlapping host schedules.
- Booking requests reject within the one-hour cutoff and require valid Q/A format. Earlier runs used invalid fixture inputs; dependent failures were excluded from the defect count. Corrected run 4 uses distinct slots and valid Q/A.
- Hostless event is public and accepts a request; approval is denied until a host is assigned. This is consistent with visibility without premature confirmation; verify desired policy before changing.
- Payment CTA disabled by staging design. Actual payment/refund/webhook, SMTP (including spam-folder prompt delivery), WhatsApp, device push delivery are not verified in a real sandbox. Actual two-admin authenticator enrollment/maker-checker also remains unverified. No secrets or real payments were used.
- Real device QR camera scan, concurrent actions across separate physical clients, file uploads, full admin sub-navigation and event host application CRUD, merch fulfilment, trending admin override, password reset/email verification, full Secret Santa reveal/media lifecycle and all UI interactions are not exhaustively verified by this live audit. Existing isolated tests do not substitute for these.

## Final live assertions
- PASS | Browser login admin1
- PASS | Browser login admin2
- PASS | Browser login subadmin
- PASS | Browser login host1
- PASS | Browser login host2
- PASS | Browser login host3
- PASS | Browser login user1
- PASS | Browser login user2
- PASS | Browser login user3
- PASS | Browser login user4
- PASS | Role access admin1
- PASS | Role access admin2
- PASS | Role access subadmin
- PASS | Role access host1
- PASS | Role access host2
- PASS | Role access host3
- PASS | Role access user1
- PASS | Role access user2
- PASS | Role access user3
- PASS | Role access user4
- PASS | Role UI admin1 /admin/
- PASS | Role UI admin1 /profile/
- PASS | Role UI admin2 /admin/
- PASS | Role UI subadmin /admin/
- PASS | Role UI host1 /host/
- PASS | Role UI host1 /profile/
- PASS | Role UI host2 /host/
- PASS | Role UI host3 /host/
- PASS | Role UI user1 /profile/
- PASS | Role UI user1 /saved/
- PASS | Role UI user1 /swipe/
- PASS | Role UI user1 /chat/
- PASS | Role UI user1 /santa/
- PASS | Role UI user1 /play/
- PASS | Role UI user2 /admin/
- PASS | Role UI user3 /host/
- PASS | Role UI user4 /saved/
- PASS | Member 1 creates seat request
- PASS | Member 2 creates independent seat request
- PASS | Duplicate request rejected
- PASS | Member cannot self-approve
- PASS | Other member cannot read private request
- PASS | Assigned host sees requests; unrelated host denied
- PASS | Admin can remind host
- PASS | Host approves member 1; member cannot see venue beforehand (checked separately)
- PASS | Stale concurrent admin approval rejected
- PASS | Admin independently approves member 2
- PASS | Full event enters waiting list
- PASS | Capacity cannot be exceeded; keep waiting list available
- PASS | Waitlisted member cannot access venue or ticket
- PASS | Confirmed member sees venue, door token resolves only to team
- PASS | Chat confirmed users and host, waiting user blocked
- PASS | Chat report and admin moderation queue
- PASS | Cancellation releases seat; FIFO promotion; old token invalid
- PASS | Promoted request approved by host
- PASS | Admin decline requires and records reason
- PASS | Withdraw and re-request same record
- PASS | Host reassignment transfers request history
- PASS | Hostless event visible and accepts request; measure approval result | Approval denied: 23514
- PASS | Paid event approval before payment; venue and ticket withheld
- PASS | Paid checkout intentionally disabled on staging
- PASS | Seat alerts toggled and persisted
- FAIL | Swipe interest persists | PGRST202 Could not find the function public.record_discover_swipe(p_device, p_direction, p_plan_ref) in the schema cache
- PASS | Admin directory protected from member and host
- PASS | Main admin directory accessible (staging MFA enrollment pending)
- PASS | Online game create, join, outsider denied
- FAIL | Secret Santa create/join/draw privacy | 42501 permission denied for table santa_pairs
- PASS | Secret Santa nonhost cannot redraw/delete
- PASS | Member notifications accessible without admin privilege
- PASS | Host cover/profile RPC
- PASS | Confirmed member your plans UI
- PASS | Confirmed member ticket UI
- PASS | Host desk with live test requests
- BLOCKED | Real payments/refunds, WhatsApp, push and SMTP delivery | External integrations disabled on staging; isolated regression tests only
- BLOCKED | Two-admin authenticator enrollment / actual MFA-protected maker-checker | Requires separate authenticator enrollment by both QA admins; no MFA bypass
- AUDIT SUMMARY {"PASS":71,"FAIL":2,"BLOCKED":2}

## Evidence
- [Run 1: public pages + initial diagnosis](https://github.com/shubhamdangii/meetra-staging/actions/runs/48612551012)
- [Run 2: host schedule protection](https://github.com/shubhamdangii/meetra-staging/actions/runs/48613401436)
- [Run 3: booking cutoff protection](https://github.com/shubhamdangii/meetra-staging/actions/runs/48613922248)
- [Run 4: corrected functional audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/48614359847)

## Release recommendation
Hold promotion to main until both confirmed staging gaps are fixed and re-tested; then run the blocked sandbox/device/MFA checks and full remaining UI scenarios. No production deployment requested or performed.

## Remediation — 2026-12-10
Both STG-01 and STG-02 fixed by additive migration `20261211000000_santa_swipe_api_parity.sql`. [Live targeted staging tests](https://github.com/shubhamdangii/meetra-staging/actions/runs/48616590362) passed: room reads before/after reveal, outsider/anonymous denial, early media and direct pair write denial, post-reveal media metadata permissions, and swipe right/left/undo, account/device deduplication, counts and guest claim. Production preflight confirmed exact matching Swipe function bodies, RLS, table/sequence privileges and index already present. [PR #157](https://github.com/shubhamdangii/meetra/pull/157) merged the migration and isolated regression test into main; no production database rewrite or test fixture promotion was needed. The earlier external integration/MFA and full UI verification limits remain.
