# MINGLOS — active handoff

**Last compacted: 2 January 2027 IST · Approved — Shubham.** This is the single current resume point shared by Shubham, Akash and all assistants. Read this file first, then the latest user instruction and the applicable repository rules. Do not load the historical handoff or entire test logs by default.

## 1. Current environment and ownership

| Item | Current verified checkpoint |
| --- | --- |
| Source | [shubhamdangii/meetra](https://github.com/shubhamdangii/meetra), shared documentation branch `staging` |
| Normal staging | [Open staging](https://shubhamdangii.github.io/meetra-staging/) · [published version](https://shubhamdangii.github.io/meetra-staging/ui-version.txt) |
| Exact published source | [b26d01756bc103916765a586dcd081a87b08fe79](https://github.com/shubhamdangii/meetra/commit/b26d01756bc103916765a586dcd081a87b08fe79) |
| Hosting | [meetra-staging](https://github.com/shubhamdangii/meetra-staging), normal workflow `.github/workflows/staging-bollytech.yml` |
| Last normal release | [53251721941](https://github.com/shubhamdangii/meetra-staging/actions/runs/53251721941) — build, isolated booking, both browser suites and deploy/exact-version verification PASS |
| Hosting pin commit | `1a690695fbe96357e70ee4b2713128e96d3603ba` |
| Production source main | Last inspected `9f69c282a2e656f590f8ca20f2c156aac68dd702`; production is not approved for changes |
| Independent previews | /design/ and /design1/ must stay unchanged; use normal staging for product acceptance |
| Owners | Shubham: owner and normal-staging approval for his scoped work; Akash: independently owned work and role/functional QA. Confirm the owner of each task, not assumptions about identity or approval. |

**Critical:** The shared source `staging` branch and the published staging source SHA are not necessarily the same. Before a product change, read the actual current normal workflow pins and public ui-version.txt, compare exact files/commits and inspect running releases. Base the isolated candidate on the exact published version (or verified latest integrated version). Never blindly reset or merge a stale branch. The documentation cleanup itself does not repin hosting.

## 2. Non-negotiable working rules

- Follow [CLAUDE.md](CLAUDE.md): before changing website files, explain each requested point, visible change, exact file paths and scope in short Hinglish; STOP for explicit Approved / Approved except. Writing tests solely to reproduce a bug is allowed before approval. No unrelated code or schema changes; migrations require exact SQL approval. Approval for one scope or staging does not authorize a new scope or production.
- **MOBILE-ONLY modernization:** Shubham and Akash must keep tablet/laptop/PC layouts and behavior locked unless explicitly authorized. Announce this at the start of UI work. Work on phone widths <=767px; verify at 768px and wider, including 1024px touch tablets. Preserve dedicated host/admin workspaces, booking and payment guards, role permissions and accessibility. Customer-facing Guest, registered User, Host and Admin should share the approved phone UI; role-specific functionality stays accessible. No duplicate page variants.
- Before UI improvement, inspect the matching real phone screenshots in [mobile reference](https://github.com/shubhamdangii/minglos-ui-reference/tree/main/ayvro/mobile), prefer [detailed](https://github.com/shubhamdangii/minglos-ui-reference/tree/main/ayvro/mobile/detailed) and [signed-out](https://github.com/shubhamdangii/minglos-ui-reference/tree/main/ayvro/mobile/signed-out). Compare current normal staging phone view with the reference before edits; if unavailable report limitation or ask only as needed. Do not substitute desktop screenshots. Use reference for hierarchy/interactions only, retaining original Minglos assets and distinct brand. Show before/after phone evidence.
- Inspect only relevant existing components, CSS and tests; reproduce the reported problem, make a minimal scoped change and retain existing features unless removal is explicitly approved. No extra dependencies, duplicate workflows, unused components or speculative redesign.
- Coordinate independent contributors. Use isolated candidate branch and exact-path diff. Protect Akash's active branches/work/QA scope and unrelated releases; Shubham permits deletion of demonstrably unused material regardless of author. Recheck current branch/pins and active jobs immediately before integration. Never cancel another owner's run; if conflict or scope changed, stop and coordinate.
- Staging is isolated from production. No real login/account resets, real payments, notifications, bookings, personal/customer data, secret reads/writes, provider actions, migrations, KYC or other external side effects without specific authorization. Use fixtures/synthetic users and transactions that roll back; never put credentials, OTPs or private data into Git, chat logs or screenshots. Preserve established business/legal disclosures and data retention.
- Reuse existing normal release workflow, preserve all build/unit/typecheck/browser/booking/Pages gates and independently pinned design previews. Release only after owner approval and exact candidate tests. Update every normal source checkout/version-verifier pin consistently (previously four occurrences, three checkout refs + verifier); preserve separate design pins. Verify exact public source after deploy. A successful Pages deploy and a successful real authenticated audit are distinct; report each accurately.

### Mandatory mobile QA gates

Use Playwright with official **full phone emulation** (viewport/screen, UA, DPR, isMobile, hasTouch, coarse pointer/no hover): iPhone SE/13/large iPhone WebKit (~320/390/430), Galaxy S9+/Pixel 7 Chromium (~360–430, incl. 412). Touch tap/swipe, portrait first, landscape if relevant. Protect 768/1024 touch tablet and 1366 desktop. Resized desktop is not phone testing.

Reproduce affected role, failing-then-passing regression, exact build, unit/typecheck, booking/browser tests. Test normal and slow/empty/error catalogue, overflow/scroll/safe area, touch/keyboard/back/reload, a11y, image/CTA and affected journeys; timing defects include motion and cold/warm loads. Inspect screenshots, console/network/layout. HOLD release if required checks fail/skipped; fix scoped and rerun. Verify read-only public staging and ui-version.txt after publish. Record SHA/device/width/engine/result/artifacts. Physical phone behavior is separate: report NOT TESTED when unavailable; critical device-specific defects need actual device/simulator sign-off before production.

## 3. Current approved design / behavior

- Montserrat + Urbanist, approved sapphire/light-blue customer palette, original Minglos branding. [Brand guide](docs/brand/README.md), masters in web/public/images/brand and brand.css; inspect existing kit before artwork. Seated ticket/tilted M and smiling icon; #2D65AD wordmark, #FFD23B dot on white; original split header motion/reduced motion, static phone login mark. Title begins “Minglos · Social Meetups”. Footer compact, no redundant decorative filler.
- Common phone customer chrome for Guest/User/Host/Admin: compact Your Plans/Menu and approved eight-option menu. Role actions, account and protected workspaces remain. Clean seven-day city catalogue, search/filter/saved, chronological schedule, Explore all events then Request your plan always on phones. No restoration of old homepage embed, scroll popup, hanging gift or deprecated rails. Maintain selected city/persistence, real dynamic event and booking information and empty/error states.
- Customer surfaces (event, Explore, plans, Discover, past, games, city, login, profile, guides/help/partner/legal) already modernized; review only requested screen, do not restart archived roadmap. Profile core/contact visible, optional disclosures/features preserved. Host wizard validation/draft/login redirect and submission intact; Past Experiences phone shows genuine shared event albums, not promo art.
- Template posters and 28 game covers published. Preserve optimized original assets, approved bold modern/90s 3D design; no dark corner vignettes, guitars, tiny subjects or repeat generation. Merchandise removed from normal staging and archived at archive/merchandise-20261230; do not restore or delete archive. Production migration separate.
- GST public identity from owner registration already present in staging Contact/Terms/About/Safety/footer; retain actual public identity, current policies/rights and approved support hours 9 AM–9 PM IST. No inferred tax rate/SAC, private annexure or provider change.

## 4. Most recent completed work — Shubham

**2 Jan 2027:** Six approved mobile UX fixes published on exact source in section 1. One isolated candidate `shubham/mobile-six-fixes-20270102`, no production/design/Akash product branch changes.

1. Footer compact spacing with safe dock clearance.
2. Past Experiences on phone shows only shared real photo albums.
3. Host application Continue/Back avoids forced scroll, successful submit status stays in place on phone.
4. My Profile compact, optional details/features preserved.
5. Choose your city compact two-column phone selector with search and existing selection behavior.
6. Request your plan follows Explore all events at all times on phone.

All release gates passed including exact published revision. [Chromium screenshots](https://github.com/shubhamdangii/meetra-staging/actions/runs/53251721941/artifacts/18447029019) and [WebKit screenshots](https://github.com/shubhamdangii/meetra-staging/actions/runs/53251721941/artifacts/18447621165); preceding baseline [53245640506](https://github.com/shubhamdangii/meetra-staging/actions/runs/53245640506). Artifact binaries were not manually reviewed and physical devices not tested in that session; do not claim manual/physical sign-off. Owner visual review or device-specific follow-up only if requested. Earlier Admin parity and eight-option menu releases are included in normal staging history; verify exact current UI/role behavior before proposing another change rather than replaying obsolete candidate instructions.

## 5. Open work — keep until verified / separate approval

### Shubham — repository hygiene (current priority)

- **Approved/done on saving:** compact this handoff to 10–20 KB; archive previous history without another giant active-tree file/branch. Documentation only, no product release.
- **2 Jan 2027 — bulk repository hygiene (Shubham-approved):** Earlier 43 main-ancestor refs removed; this pass 225 more (34 reachable from shared and published staging; 191 exact-head merged PRs with merge commits reachable from main/shared staging). Total 268 removed, 447 → 179; 32 open PR heads/bases preserved. Audit checked every branch against full ancestry, 294 closed PRs, 32 workflow definitions, handoff and completed runs. Exact deleted branch names/SHAs and PR merge evidence are in this handoff update commit message. Preserve remaining unique, active, pending, QA/payment/security, rollback and referenced branches. 399 shared-staging and 400 published-source image/media/font assets checked for exact duplicates: none. Real galleries, dynamic covers and production assets retained where non-use not proved. Earlier three duplicate UX reference images and retired nimbu-mirchi asset removed (shared staging only; carry into next authorized release); eight obsolete hosting workflows removed, canonical publisher intact. Earlier full source history and compact docs remain in Git; never rewrite history. No production or normal staging deployment in cleanup.
- Photo cap pending: max three/event or album, archive first; previously 14 excess real event/recap photos proposed, some folders still >3. Verify actual list/references/DB and real event vs promo before scoped deletion; miscellaneous images need approval. Four temporary staging review events require existence/owner verification before removal.

### Shubham — Razorpay / GST compliance (not completed)

- Own merchant migration from Akash legacy integration to Shubham/Minglos proprietorship. Last dashboard: 85% activation, old buyithalf.shop website/policy clarification and under-review business details. Verify current account, category/KYC, settlement ownership, historical refunds/settlements; owner completes sensitive verification. No unapproved provider action.
- Mixed own-event and independent-host model; chunk 2 policy candidate 1f7419d4c4b2176e8345b00895498322a4f4b5c9, [audit 53128530882](https://github.com/shubhamdangii/meetra-staging/actions/runs/53128530882); chunk 3 pricing/disclosure candidate 60dccb3466b8234c57581564ddb18332e660c112, branch shubham/razorpay-compliance-chunk3. Not confirmed integrated: recheck latest code and audit, reconcile overlap, test only missing approved edits; don't repin stale source. No payment/price/tax logic changes authorized.
- Accountant/Razorpay to confirm supplier-of-record, independent host settlement, final listed payable price (no surprise surcharge proposed), applicable SAC/rates, advance receipt, invoice and credit-note/refunds. Immediate digital pass after successful verification and confirmed booking approved. Sample invoice draft only, tax/numbering unconfirmed, no fabricated real invoice or transaction. Accurate live identity/policies and explicit production approval before merchant website submission.
- Prior new-order code fails closed (409; historical verify/status/refund/webhook continue); staging gateway functions absent then, production legacy active. Recheck current state. Separate Shubham Test Mode secrets/webhook in isolated staging only after approval; preserve legacy history/credentials until settlements/refunds reconciled. Respect seat approval, server-side account/mode/signature/amount/ownership/idempotency; synthetic success/fail/cancel/retry/duplicate webhook/paid/free/manual/refund/admin reconciliation. Follow docs/PRE-LAUNCH.md before separate production authorization.


### Shubham — CONTINUE: paid booking / Razorpay go-live QA (2 Jan 2027 IST)

Owner: Shubham. Approved audit only, staging first; existing ₹99 event 1368 and assigned QA Host 191 with notification DB record (owner-reported, reverify). Do not create another event/assignment for this chain. Separate host-create scenario after approval. No production deployment, Live Mode enablement, real charge, secret exposure, credential reset or MFA bypass. Preserve concurrent work. Mobile first; full phone matrix in §2 then tablet/desktop. Only fix product issues after scoped approval.

| Status | QA scenario / evidence |
| --- | --- |
| DONE / PASS | Staging test banner; QA Admin email login; mobile-layout Admin inbox; full desk authenticator gate. Google sign-in disabled on staging (expected). Separate event 1370 free-pass browser untouched; not paid-event proof. |
| CONTINUE / BLOCKED | QA Admin authenticator window open; owner enters code directly. Then verify event 1368 details and baseline requests; QA Host notification/dashboard; QA User seat request, host/admin visibility and approval. |
| PENDING (Critical) | Signup/login/logout/session expiry/unauthorized access; host event draft/publish/price/capacity/validation and assignment; request/cancel/duplicate/sold-out; host accept/reject, participants and notifications; admin bookings/events/payment/attendance; sub-admin allowed/denied UI and direct URL/API access. |
| PENDING (Critical) | Razorpay Test Mode success, captured Dashboard record, Admin matching amount/status/order/payment, cancel/fail/retry, duplicate/tamper guards; webhook signature, delayed and duplicate delivery, reconciliation; test refund, booking/pass status. No live money. |
| PENDING (Critical) | Verified-payment-only entry pass, correct event/person, valid/invalid/wrong-event/duplicate QR; scanner, check-in, duplicate check-in, checkout, attendance. |
| PENDING (High) | User/Host/Admin notifications and read/unread; upcoming/live/ended/cancelled event; Guest/User/Host/Admin UI navigation, spacing, overflow, touch, dialogs, errors; phone first, then protected tablet/desktop layouts. Physical phone not tested. |
| PENDING (Go-live) | Production checkout/config read-only, merchant account Live Mode activation status, minglos.in website approval; support/refund/privacy/terms disclosures; no live changes without explicit owner approval. |
| OPEN finding | Admin screen: “Enrollment stage: database enforcement has not been activated yet.” Backend permission/MFA enforcement not verified; investigate, don't bypass. |

Main chain: Host event/assignment → User finds event → seat request → Host notification → Host approves → User Test Mode checkout → server verifies → paid QR/pass → scanner/check-in/out → Admin reconciliation. Use event 1368; no duplicate fixtures. Test negative paths and refund after success. Separate host-create journey pending approval.

Final QA report: mark each scenario DONE/PASS, FAIL, CONTINUE/BLOCKED or PENDING with observed evidence, exact build/device/role, reproduction, screenshots/artifact links, affected components and next action; never count synthetic tests as real role/payment verification. Current NO-GO (critical gates unverified). No product/provider changes. Next action: owner enters QA Admin authenticator; resume in existing staging admin window. No secrets in chat or handoff.

### Shubham — WhatsApp / auth

- Native +91 WhatsApp signup/login opened **staging only**; existing verified phone identity logs into its account, new signup allowed, unlinked email/Google member first verifies phone in Profile. Never merge unverified identities. Verified email still required for booking. Preserve 90s per number, rolling 3/hour, signed six-digit OTP, replay refusal, service-role-only hashed reservation RPC/RLS, fail-closed, no phone/code/key logs. Staging-only migration supabase/staging/migrations/20270101063050_renflair_staging_otp_delivery_guard.sql and Edge v6 active at last verification; verify rather than reapply.
- Synthetic hook/DB/concurrency/Chromium/WebKit PASS, unsigned POST 401. **Real receipt and member-entered OTP verification PENDING**; owner/friend enters received codes. No production activation, unapproved account resets or credential changes; prior role-login failures separate.

### Akash — functional/role QA

- Unified Landing/Explore/Plans/Discover UI and latest navigation already staged; do not restart. Detailed real-role journeys and physical device review remain open. Synthetic browser/booking PASS is not proof of real credentials/role workflows.
- Historical four-account audits: later invalid_credentials/HTTP 400 for admin/subadmin/host and isolation guard blocked some runs; dependent fixture/booking/host/admin approvals/in-app notification chains and intentional staging-vs-production typography differences. [Prior 53044429020](https://github.com/shubhamdangii/meetra-staging/actions/runs/53044429020) 37 PASS/6 FAIL/5 BLOCKED; [53188292830](https://github.com/shubhamdangii/meetra-staging/actions/runs/53188292830) on old pin. Recheck latest audit, first failure and owner scope rather than assume old results. Never bypass guard or reset accounts/MFA/credentials without approval. Preserve role inbox and permissions.
- Prior public WebKit navigation showed access-control/request cancellation despite UI assertions passing; confirm exact current public smoke before declaring resolved. Narrow 320px carousel and blocked-catalogue header observations are checks when affected. No suppressing runtime errors or claiming physical/device/real-role QA from synthetic gates.

## 6. Token discipline and handoff maintenance

- Read once; inspect only relevant sections/files/symbols and bounded diffs/log failures. Never dump entire repo, full history, CI logs or all screenshots by default. Reuse established tests; one scoped batch, no duplicate workflows or repetitive scans. Short Hinglish updates; distinguish approved, pending, blocked, completed. Required tests remain mandatory.
- **10–20 KB maximum target (12–16 KB preferred)**. Update current status/open tasks in place, replace superseded CONTINUE, do not append duplicate timeline. Link exact SHA/run/evidence instead of copying logs. Archive completed history via immutable Git snapshot; retrieve only if specific decision missing. Re-read latest blob before write; preserve concurrent contributor changes. Before pausing leave owner, approved scope, exact source, tests, staging/production, blocker and next action.

**Historical archive (read only for a specific missing decision):** [original full handoff, 2 Jan 2027](https://github.com/shubhamdangii/meetra/blob/b8e42749c3c9ff42ca160c384eac36cba5a1bbfb/MINGLOS-HANDOFF.md). It preserves the entire prior 279,336 characters at an immutable ancestor of the shared staging branch, including all dated completed work, approval evidence, previous candidate hashes, unresolved notes and QA evidence. Do not follow obsolete deployment instructions from this archive. No duplicate full history file in active tree.

**Resume (Shubham):** Continue paid booking / Razorpay QA above at Admin authenticator. Other open work remains separate; normal staging six mobile fixes and independent Test Mode changes unchanged. Branch hygiene 179 refs/32 open PRs; further deletion only with proof. Carry verified retired asset removal into next authorized candidate.
