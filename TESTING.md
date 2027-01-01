## Host olive palette correction – 1 January 2027 IST
- [x] Baseline public normal staging `4db6021`: 390/1366 Chromium Host page rendered olive staging banner, pale olive hero and How it works surface; screenshots saved in owner Library. No horizontal overflow or JS page errors on these read-only restricted-network captures.
- [ ] Candidate: run existing full release build and Chromium/WebKit 390/1366 Host palette checks (banner, hero and process section), source guards for picker/navigation and existing booking/QR regression. Check exact deployed revision and actual mobile then desktop screenshots; signed-in User, Host, Admin audit pending authorized role sessions. No production or data changes.

## 1 January 2027 IST – Minglos brand assets and navigation

- [x] [Staging 53108175430](https://github.com/shubhamdangii/meetra-staging/actions/runs/53108175430) on c9f1cf30a0fd2d2d3df44fddcc61315385cc8e45 passed build and search audit, [132 Chromium and 128 WebKit checks](https://github.com/shubhamdangii/meetra-staging/actions/runs/53108175430/job/164457015779), [15 isolated booking, payment and QR checks](https://github.com/shubhamdangii/meetra-staging/actions/runs/53108175430/job/164457015764) and [Pages with an exact revision check](https://github.com/shubhamdangii/meetra-staging/actions/runs/53108175430/job/164460287716).
- [x] Public before 7fdbc77 and after c9f1cf3. Static Chromium captures with external requests blocked confirmed identical 390 px login footer PNGs and a visible 1366 px desktop mark. Actual staging city and event reads then confirmed the Ahmedabad / Gandhinagar header and all four icons at 1300, 2350, 3400 and 4450 ms at both widths. The data-blocked desktop home placeholder overlapped the logo in both versions. The overlap was absent with the catalogue loaded.
- [x] Verified 20 published assets including the original sprite, new notification badge, search icon, Organization logo and share artwork. The obsolete host-cover.webp returns 404. The home page remains noindex. The exported site has 39 generic share references across 12 images with the new version. Verified the 16, 32 and 48 px ICO frames and maskable, standard and shortcut sizes. Local open-state login boundaries checked at 16 widths from 320 to 1366 px.
- [ ] [Separate post-deploy audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/53108175430/job/164460432448) reported one blocked setup check, “Not isolated four-account staging”, matching the [preceding run](https://github.com/shubhamdangii/meetra-staging/actions/runs/53105225861/job/164451303481). No role lifecycle result. The audit guard, user accounts, provider settings and data were left unchanged.
- [x] Local typecheck and unit suite passed with 133 checks and one existing skip. The 134-page staging export passed the guide and search audit. Validate favicon links and sizes, 512 px Organization logo, manifest icons, noindex and both 1200 × 630 generic share images on each export.
- [x] Local isolated Chromium passed 21 focused footer, home, login and simulated WhatsApp checks. The centered wordmark showed each of the four icons and closed without shifting at 320, 360, 390, 430, 768, 1024 and 1366 px. Reduced motion leaves the name joined.
- [x] Reproduced the left-aligned login animation crossing the city button at 320 px. Added an open-state test at 1300 ms for the phone layout. Check both SVG halves against the viewport and city button with motion enabled, then return to reduced motion for the login tests.
- [x] Verified the ZIP directory and all ten guide images. Site-only art changes leave event photos, real OTP delivery, role permissions, booking flows and production deployment outside the scope of this change.

## 1 January 2027 IST - Simpler customer UI and certificate GST identity published
- [x] Published source `bf13304d8c2331b71a09016fc4ff9efe3832c431`; [normal release 53044429020](https://github.com/shubhamdangii/meetra-staging/actions/runs/53044429020): build/typecheck/133 units, one existing skip, 134 pages, 242/242 Chromium/WebKit UI and 15/15 isolated booking/payment/QR; Pages deploy and exact public source check succeed. Overall run fails only in its separate post-deploy audit; see below.
- [x] Reproduced and fixed breadcrumb alignment, plain phone cards, removed gift/scroll popup, compact joined footer, current login menu and green WhatsApp below email login. Public Pixel before gap 134px; after 12px. Local focused 15/15 plus city picker 390/768/1366 passed. Normal shared footer assertions cover login, listing and About.
- [x] Owner certificate public fields: Minglos / Shubham Dangi / Proprietorship / 08GQAPD3586E1ZW / Bhilwara Rajasthan 311001. Contact/Terms business regions, About/Safety operator and GST footer tested; both public engine screenshot crops reviewed. Original PDF/private annexures are not in repository.
- [x] Official full Pixel 7 Chromium [public proof 53043965456](https://github.com/shubhamdangii/meetra-staging/actions/runs/53043965456) and [settled-document repeat 53046314280](https://github.com/shubhamdangii/meetra-staging/actions/runs/53046314280) pass, zero console/runtime errors. Same tour passed visibly on Windows; review browser left open. Eleven customer pages without overflow, event panels/single booking form/related plans, reverse curve, menu/footer, city persistence and requested UI/GST checks.
- [x] Official full iPhone 13 WebKit public UI assertions and screenshots complete on the same source, including the corrected footer gap and business fields. Linux official browser used because Windows signing policy blocks local WebKit.
- [ ] Clean public Safari runtime: first tour has three access-control errors; network-idle diagnostic repeat retains one Privacy fetch access-control error during navigation to Contact. Request failures are Load request cancelled, including RSC prefetches; exact application-versus-document-teardown cause unconfirmed. All assertions preserved, no app change to silence it. Diagnostic artifact 18361674851 includes diagnostics.json; 23 existing unsupported interactive-widget hints retained.
- [ ] Narrow Windows 320px carousel painted-card sample: four visible instead of five on BOTH baseline and changed export. 390/430 slow catalogue checks pass. Original strict assertion and before/after failure logs retained.
- [x] Automatic QA-user login/read-only screens pass in [post-deploy audit 164256680498](https://github.com/shubhamdangii/meetra-staging/actions/runs/53044429020/job/164256680498): overall 37 PASS / 6 FAIL / 5 BLOCKED.
- [ ] Actual admin/subadmin/host role chain: three logins invalid_credentials HTTP 400; fixture lifecycle depends on missing role sessions. Two production/staging home typography parity failures are intentional. External providers/refunds/MFA/physical devices remain unverified; no real OTP/payment or account repair by this task.
- [x] Repository size/reference inventory delivered to owner; no cleanup files deleted. Concurrent OTP/city code, production and separate Design preview preserved.

## 31 December 2026 UTC - Final integrated reference UI published and publicly verified
- [x] Exact public source `fa2892c30f73f2ebebf790426f7fae8e00fab65d`, normal [53031070626](https://github.com/shubhamdangii/meetra-staging/actions/runs/53031070626): 206/206 browser release checks (105 Chromium, 101 WebKit), 15/15 isolated booking/payment/QR, build/typecheck/133 units/1 existing skip, 134-page export-search, Pages deploy 164212923813 and exact published source check SUCCESS.
- [x] [53031081397](https://github.com/shubhamdangii/meetra-staging/actions/runs/53031081397) official full iPhone 13 WebKit and Pixel 7 Chromium public proof, exact source at start/end: event tabs, single booking form, full-width related tickets, curve/menu/footer, 11 customer routes each without horizontal overflow, Jaipur/Bhilwara/Ahmedabad city selection and persistence. Same public tour passed visibly on local Pixel, browser left open. Actual public screenshot artifacts 18358450286 (WebKit) and 18357442527 (Chromium) reviewed. Pixel console/runtime errors 0; WebKit runtime errors 0, existing interactive-widget viewport hint repeated 17 times.
- [x] Full isolated [53027565027](https://github.com/shubhamdangii/meetra-staging/actions/runs/53027565027) all 10 jobs: 142 broad and 66 native phone checks per engine, seven focused and two normal/slow event checks per engine, 29 isolated booking scenarios. Application code in final fa2892c identical to fully tested 921a375; only audit selectors and docs differ. First normal run's hidden React fallback selector failures retained; #main scoping fixes the test, all original assertions remain, full corrected normal gate passed.
- [x] Reproduced/fixed year-boundary React hydration, ticket hover mismatch, production CSS menu backdrop reset and Help legal-link contrast. Final visible phone menu at five widths and footer at four widths passed. Multi-photo event collage verified with isolated public-preview fixture; actual public event retains its existing single cover, no photo/data creation.
- [ ] Actual browser role lifecycle blocked: separate audit 164213129266 completed 13 PASS / 7 FAIL / 6 BLOCKED. All four QA-role logins rejected invalid_credentials HTTP 400; dependent role UI/fixtures blocked. Two intentional production/staging home style differences also fail parity checks.
- [x] Automatic isolated staging DB workflow checks passed transactionally and rolled back; fixtures cleaned up. This is not an actual multi-role browser lifecycle pass.
- [x] Prior breadcrumb slash finding resolved in published bf13304d8c2331b71a09016fc4ff9efe3832c431; retained alignment checks pass.
- [ ] Real account lifecycle, notifications, providers, bank transfer/refund, WhatsApp/SMTP/push, scanner and physical devices remain unverified; no real-data changes authorized, notification chain requires Akash-informed confirmation. Windows signing policy blocks local official WebKit; Linux CI WebKit used without bypass.

| Chain step | Role | Result | Evidence |
| --- | --- | --- | --- |
| Public browsing, event panels, related tickets, menu/footer and city persistence | Guest | PASS | Public proof 53031081397, both official device profiles and exact source |
| Request status, private venue/pass gates, member plans/profile/room layouts | Synthetic member | PASS, isolated only | 53027565027 native phone and broad UI jobs |
| Booking/payment/QR browser regressions | Synthetic roles | PASS, isolated only | 29 full isolated and 15 normal release cases |
| Propose/edit/activate event, approve/assign host, real seat request/approval/cancel/delete | Actual host/admin/member | NOT TESTED | No real-data writes; previous real credentials invalid; role chain not authorized by visual scope |
| Notifications and account switching across actual roles | Actual roles | NOT TESTED | Owner has not confirmed Akash is informed; separate audit pending |
| External providers, refunds, physical phones and scanner | Actual providers/devices | NOT TESTED | No physical devices connected or provider side effects authorized |

> 2026-12-31: Event-first reference UI candidate is in progress. See docs/REFERENCE-EVENT-QA-20261231.md for exact local checks and pending WebKit/staging release gates. No real-role lifecycle is claimed.

## 31 Dec 2026 - Akash unified customer UI normal staging published
- [x] Exact `80310d29a1f5aec9f6a5e73da5230610e52cf7b1`, [53014968015](https://github.com/shubhamdangii/meetra-staging/actions/runs/53014968015): build/TypeScript, 133 unit passes (1 existing skip), 134-page export/search; booking/payment/QR 15/15 isolated; 202/202 Chromium/WebKit release UI gates, no failures. Four-page visual smoke all 320/390/768/1366 in both engines.
- [x] Selected screenshot evidence artifact 18351255665 inspected in both browsers for day schedule, Explore, member plans, Discover title/tabs; Discover screenshots captured loading, no claim of loaded swipe card. Corrected mobile heading assertion passed.
- [x] Pages deployment 164159065129 and exact public staging revision check succeeded. Production main unchanged; normal staging only, no DB or Design variants touched.
- [ ] Existing automatic post-deploy audit 164159271567 pending at verification. Real account lifecycle, provider, actual physical device, payment and notification tests deferred per Akash. No full functionality audit claimed.

## 31 Dec 2026 - Unified UI correction after first normal gate
- [x] [53013610489](https://github.com/shubhamdangii/meetra-staging/actions/runs/53013610489): build/133 passed units (1 existing skip)/134 pages/search and isolated booking/QR 15/15 green. Chromium 101/103; two 320/390 Discover title palette assertions failed. No WebKit/deploy due existing gate.
- [ ] Discover-scoped CSS correction; rerun same gate unchanged before normal staging publication; detailed role audit deferred.

## 31 Dec 2026 - Akash unified customer UI priority (approved, staging only)
- [x] Source edits for Landing, Explore, Your Plans & Passes and Discover approved. Legacy landing duplicate shelves/side rails no longer mounted; existing Things to do anchor now targets weekly schedule. No booking, payment, DB or external-provider changes. Node syntax check of browser audit passes.
- [ ] Existing normal CI typecheck/build/unit, isolated booking/QR, Chromium & WebKit release checks. Updated only intentional visual expectations; new four-page UI smoke at 320/390/768/1366 and screenshot capture. Confirm exact staging public revision after deploy.
- [ ] Full actual iPhone/Android hardware, authenticated user/host/admin lifecycle, notification, payment & provider checks deferred by Akash. Report evidence separately; no claims that they passed. Production unchanged.

# TESTING.md

## 31 Dec 2026 - Final independent post-deploy audit closure
- [!] [164062121215](https://github.com/shubhamdangii/meetra-staging/actions/runs/52985800602/job/164062121215): 13 PASS/7 FAIL/6 BLOCKED, identical first-release result. Four audit logins invalid_credentials HTTP 400; roles/fixture dependent checks unavailable, external payment/SMTP/WhatsApp/push intentionally disabled, two intentional 390/1366 home typography/color parity differences. No real authenticated lifecycle pass claimed. Actual public mobile full-width More Plans and city selection both engines, exact deployed version, all isolated tests and normal deployment gates passed. Functionality/credentials and physical device sign-off pending separately, production not modified.

## 31 Dec 2026 - More Plans follow-up normal staging published and verified
- [x] [52985800602](https://github.com/shubhamdangii/meetra-staging/actions/runs/52985800602) build, 194/194 normal landing regressions, 15/15 isolated booking/QR, Pages deploy job 164061887179 success and exact public c9d7ba62aac355190d6d4a539efdedd8e68dcbdb. Host pin-only commit 6938ec20256e3a6e94064455fe334f0ad5fa3dbb, integrated source staging 6008dee25c365df276417ae903c389ad21d67d39. Separate design/production untouched.
- [x] [Final live public proof 52985823177](https://github.com/shubhamdangii/meetra-staging/actions/runs/52985823177) both captures successful, exact public version start/end. Stable pre-release 52984362434 versus actual final: Pixel 7 183/380 -> 380/380 CSS px and iPhone 13 172/358 -> 358/358 CSS px. Same event route, image, date, title, price, save and seats visible. Both official mobile profiles repeat Jaipur, Bhilwara, Ahmedabad/Gandhinagar switch and Explore/home persistence pass. Supplementary 4-page PDF delivered. Simulated phone profiles, no physical-device or real account/booking claim.
- [ ] Separate post-deploy role audit 164062121215 in progress. First release role credentials invalid; real role/account/provider lifecycle deferred. No production, credential, payment, DB, or real data changes by UI work.

## 31 Dec 2026 - Corrected More Plans exact candidate all isolated gates GREEN
- [x] [52983964770](https://github.com/shubhamdangii/meetra-staging/actions/runs/52983964770), exact c9d7ba62aac355190d6d4a539efdedd8e68dcbdb: all 10 jobs completed success. 136/136 broad Chromium and 136/136 WebKit, 62/62 native Pixel 7 and 62/62 iPhone 13 profiles = 396 main UI checks; 7/7 focused event tests per engine, 29/29 isolated booking/payment/QR, 133 unit/1 existing skip, TypeScript and 134 static staging pages plus search audit. Prior full-row failure reproduced both engines at all three widths. Actual strict title geometry passes unchanged after WebKit title line-height 1.45. Focused screenshot artifacts 18337489487 and 18338202048 inspected; four wider Chromium screenshots pixel-identical across title line-height correction.
- [x] Stable public before [52984362434](https://github.com/shubhamdangii/meetra-staging/actions/runs/52984362434): exact first release, actual Pixel 7 card 183/380px and iPhone 13 card 172/358px, no data submission.
- [ ] Normal staging exact candidate pin, release gates, public version and actual full-row screenshots plus repeat city switch. Production and Design 1 unchanged. Real role login invalid_credentials separately blocked; no actual credentials or database touching.

## 31 Dec 2026 - First normal staging UI deployment and follow-up gate (Shubham)
- [x] [52981498951](https://github.com/shubhamdangii/meetra-staging/actions/runs/52981498951): exact a67b6f97f786f3ac4785ce6e5af53dcafe508f25, deploy and public ui-version succeeded, normal host pin 187b386b..., design preview unchanged. Prior full isolated QA 52979703552 (396 UI checks, 133 unit + 1 skip, 29 isolated booking/payment/QR, typecheck and static search export). Standard release booking/QR 15 and landing all pass.
- [x] [52981425437](https://github.com/shubhamdangii/meetra-staging/actions/runs/52981425437): 35/35 actual public after screenshots per Chromium Pixel 7 and WebKit iPhone 13, version verified, 0 capture/page errors, city activation and persistence passed. Manual actual public city Jaipur -> Bhilwara (0) -> Ahmedabad/Gandhinagar (6 meetups, 10 dates) -> Jaipur (3 city-specific links) and reload. Baseline 52979867659. Signed-in screens use synthetic fixture 52980411941, event sections 52981678207, focused screenshots 52981264434. 91-page report; no physical device, real booking or payment claim. Some after captures show loading state; additional carousel and city search captures show rendered content.
- [!] [Post-deploy role audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/52981498951/job/164047192564): 13 PASS, 7 FAIL, 6 BLOCKED; four real QA-role logins invalid_credentials; role UI and fixtures blocked; two public production/staging home parity comparisons intentional mismatch. No credential/data/production edits, deferred functionality.
- [x] More Plans narrow prior a67 half-row on actual public devices 52982945783; baseline reproduction 52982828318 three phone-width expected failures both engines. First d639b49 candidate Chromium passes; WebKit font bounds 22px vs 19.5px title line box, strict titleFit fail. Diagnostic 52983493849. Scoped title line-height 1.45 corrected exact c9d7ba62aac355190d6d4a539efdedd8e68dcbdb; reviewed, unchanged strict test.
- [ ] Full corrected exact rerun 52983964770, screenshots, normal staging publish only after all isolated QA gates green. Production and actual data strictly untouched.

## 31 Dec 2026 - Shubham approved final remaining UI exact integrated QA (release eligible)
- [x] [52979703552](https://github.com/shubhamdangii/meetra-staging/actions/runs/52979703552), a67b6f97f786f3ac4785ce6e5af53dcafe508f25: TypeScript, 133 unit tests pass/one prior skip, 134 static staging pages, search-export checks, 29/29 mock booking/payment/QR. 136/136 broad per browser and 62/62 native-profile per browser (396/396 combined), 65 customer routes, 320 through 1920 CSS widths, narrow copyright last-line check, touch city selection and persistence, real keyboard search results/no-result. Prior exact combined artifact four expected enable-before-hydration failures confirmed. No reduced browser gates; no physical device.
- [x] [52979867659](https://github.com/shubhamdangii/meetra-staging/actions/runs/52979867659): 35 public BEFORE screens each on Pixel 7 and iPhone 13, exact public revision verified and both Jaipur/Ahmedabad city navigation passes, zero capture/page errors. [52980411941](https://github.com/shubhamdangii/meetra-staging/actions/runs/52980411941): 10 paired local fixture screen captures, including actual signed-in surfaces via synthetic member.
- [ ] Normal staging deployment, exact published version, after public captures and post-deploy audit results pending. Production not authorized. Existing real role lifecycle failures and external provider/MFA constraints remain separate; no real account/data writes by this UI change.

## 31 Dec 2026 - Shubham remaining UI blockers and screenshot comparison
- [x] Failing-before footer widow and search results reproduced in combined baseline QA 52959963213 (four footer 320/360 pairs, WebKit host/game search). User approved narrow footer CSS and hydration controls plus tests/docs. Independent static review complete.
- [x] Before-stage live city switch Ahmedabad/Gandhinagar -> Jaipur, homepage listings/ideas, reload and Explore city content verified in public browser on previous revision. No real data writes.
- [ ] Exact new candidate build/typecheck/units, all broad UI and actual phone-profile Chromium/WebKit gates, booking/QR regression, delayed script failing-before/passing-after, screenshot review and live staging version/smoke. No physical device or real role chain claims. Production untouched.


## 31 Dec 2026 - Akash-approved integrated Shubham customer UI + Login
- [x] Staging-base three-parent integration prepared; both original candidate histories preserved. Two conflict resolutions preserve Shubham Login marker + Akash simplified Login content and corrected text assertion.
- [x] Test-only connected catalogue loading geometry synchronization, game-search readiness wait, and narrow footer orphan-word regression. Product footer fix pending approval.
- [ ] Isolated exact source TypeScript, unit/build/search, full Chromium/WebKit audit, native iPhone/Android profiles including Login and city taps, booking/payment/QR, screenshot inspection. Publish normal staging only if all green. Real provider/physical hardware and authenticated full role-lifecycle not claimed.


## 31 Dec 2026 - Shubham phone landing, cities and footer
- [x] Reproduced source regression: existing global absolute .deck-skel has no in-flow mobile override; source assertion failed on latest staging snapshot before fix. Mobile CSS isolation and JS audit syntax pass.
- [x] TypeScript and 133 unit tests pass, one skipped. Synthetic local Next static export (after final review adjustments) built successfully using isolated dummy configuration; no production request.
- [x] Independent reviewer caught duplicated legacy footer visibility assertions, skeleton min-height, sparse even-count fan, logo source dimensions and safety-report access. Corrections applied.
- [ ] Exact candidate Chromium/WebKit slow-loading placeholder geometry, five genuinely visible distinct fan covers plus next navigation, city index/selector with real state mock, phone footer one line and link hierarchy (320/360/390/430), wider footer and all prior UI/booking checks: isolated QA pending.
- [ ] Physical phones and real role lifecycles, payments, production, notifications not tested; no actions performed on live. Local Playwright browser download blocked (403), existing system Chromium binary missing. No claim of browser pass until isolated CI. Normal staging remains unchanged until tested source pin is approved by gates.

## 31 Dec 2026 - Shubham approved points 09–23
- [x] TypeScript, 133 unit tests passed (1 existing skip), mobile-only CSS boundary and diff whitespace checks. Independent review/specified corrections.
- [x] Exact isolated staging build and export checks; 134 pages, 12 guides and staging crawl/schema validation. [Full regression run 52949861973](https://github.com/shubhamdangii/meetra-staging/actions/runs/52949861973).
- [x] 29/29 booking/payment/QR and Your Plans scenarios passed, with no real requests or payment.
- [x] Final scoped 09–23 UI: 24/24 browser checks (12 Chromium, 12 WebKit) across 320/390/430/767/768/1366. Public interactions, signed-in account/welcome/lobby, populated archive and diary, private-album guest gate. [Final targeted QA 52951794798](https://github.com/shubhamdangii/meetra-staging/actions/runs/52951794798).
- [x] 36 city directory/detail/filter fixture routes tested at 390 in both browsers. [City fixture job 52951211701](https://github.com/shubhamdangii/meetra-staging/actions/runs/52951211701). SEO city pages intentionally absent in non-root staging export; synthetic root fixture used, not a real data or route change.
- [x] 106/106 existing broad Chromium checks; 103/106 existing broad WebKit checks. [Baseline 52951514774](https://github.com/shubhamdangii/meetra-staging/actions/runs/52951514774) reproduced the same 3 pre-existing WebKit search failures on the previous staging artifact. Host directory and game search/mode logic unchanged; deferred. Initial added-fixture failures corrected solely in tests; latest scoped QA green.
- [x] Protected 13 tablet/laptop header/footer/home schedule screenshots match pixel-for-pixel; other protected captures checked for geometry and differing scroll/animation; no blanket pixel claim.
- [ ] Shared staging deployment and live verification; separate release authorization required. No deployment or production/database changes. Physical devices and real authenticated account workflows not exercised.


## 31 Dec 2026 - Akash Phase 1 Login / Signup (isolated candidate; not deployed)
- [x] Static comparison with the staging baseline `eb780bd250c39f224d006fc8512e9c3753846967`: auth handlers, redirect flow, provider flags, email validation/submission handlers and password save logic are unchanged; non-login profile CSS is unchanged. Only approved login layout, scoped CSS and affected browser tests/docs differ. `node --check web/scripts/ui-ux-audit.mjs` passed.
- [x] Independent static reviewer checked scoped CSS, auth preservation, fixture network isolation and syntax. Strengthened input/placeholder contrast and selected tabs; hardened CORS fixture responses and distinct mocked WhatsApp retry code/poll assertions. No browser verification claimed.
- [x] First exact isolated QA 52953772814: 133 units (1 skipped), typecheck, 134-page export/search audit and 29/29 booking/payment/QR passed. UI 174/180 passed; six 320/390/430px login background failures (both engines), 12 other new login checks passed. Fixed phone gradient precedence in login-scoped CSS and strengthened selected-tab/background assertions. Corrected rerun not yet verified.
- [ ] Browser: `Simple login layout and validation at <width>px` (320, 390, 430, 768, 1024, 1366, 1797; Chromium and WebKit). Verify one centered card, approved brand asset, legal links, 44px controls, no overflow, email/password validation, password visibility, signup age check, forgot/back and screenshots. Added but not executed against a built export.
- [ ] Browser: `Simple login mocked incorrect credentials, signup and reset feedback` and `Simple login isolated WhatsApp code expiry, retry and back`, both engines. Synthetic mocks only; no external auth requests. Added but not executed against a built export. Actual Google OAuth, WhatsApp message delivery, password-reset email, signup confirmation email, authenticated redirect/MFA and physical devices remain unverified.
- [ ] Full staging typecheck, unit tests, static export/search audit, existing booking/payment/QR and Chromium/WebKit browser gates, independent screenshot review, normal staging publication and public SHA/smoke. Local attempts to obtain the complete checkout failed TLS validation and local browsers could not launch. No production or database changes. GitHub connector `Akash5525` and both repo write permissions verified; concurrent Shubham release hold prevents publishing Login alone. Prior role-chain failures remain open.
## 31 Dec 2026 - Exact integrated Shubham customer UI + Akash Login (release blocked)
- [x] Candidate `469a76f5a6d6caae66c02bb7c8a1d5df948c51e9`, isolated [QA 52959963213](https://github.com/shubhamdangii/meetra-staging/actions/runs/52959963213): TypeScript, 133 unit PASS (1 existing skip), 134-page export/search PASS, 29/29 booking/payment/QR PASS. Independent review: both approved scopes preserved; test-only pending-skeleton synchronization and strict narrow footer regression. Exact build artifact 18328475799.
- [ ] Full broad Chromium 132/134; WebKit 130/134. Native phone-device Chromium 58/60 and WebKit 58/60 (five widths, device UA/DPR, native Login/city taps). All slow-catalogue and Login checks passed; all four UI jobs fail copyright widow 320/360. Broad WebKit additionally fails host directory no-results 390 and Games search 1366 (expected 1 tile, got 28). No gate bypass. 378/388 UI/device checks passed; 10 failures, including repeated footer checks across jobs.
- [x] Reviewed selected iPhone/Android screenshots (Login/signup, five-card carousel, Explore/event detail, city picker, 390px footer) in 18328431846/18328685014; full broad visual evidence 18327927461/18328088260 not yet fully reviewed.
- [ ] Approval pending for scoped footer wrapping fix. Diagnose WebKit host/game input issues; preserve exact search assertions and request approval if product source changes required. All corrected exact gates green and complete screenshot review before deployment. Normal staging pin unchanged; production/DB/Design variants untouched. No actual hardware, provider auth or real-role lifecycle proof.

## 31 Dec 2026 - Akash exact full phone-profile QA
- [x] [52957826614](https://github.com/shubhamdangii/meetra-staging/actions/runs/52957826614) exact Login artifact: Chromium 41/41, WebKit 41/41, 14/14 new phone Login cases including all five widths and mock auth/provider cases, native touch events 10/10, runtime UA/DPR/coarse pointer/no-hover passed. WebKit reports maxTouchPoints=0 on Linux (actual dispatch verified). No failures. Screenshot artifacts 18326903307 / 18326173713 generated, visual inspection pending.
- [ ] Coordinated exact combined device/browser QA, screenshot review and public normal staging deployment. Other Shubham full device QA 52956415777 failed Chromium slow-catalogue at 320/390. Real hardware/provider/role lifecycle not tested; production untouched.

## 31 Dec 2026 - Akash Login corrected exact QA
- [x] [Full isolated QA 52955255230](https://github.com/shubhamdangii/meetra-staging/actions/runs/52955255230) on `6bce11655d84a970591672e0d4e19a3d5f6f9bb6`: TypeScript, 133 unit tests (1 skipped), 134 pages/search export, 29/29 booking/payment/QR, 180/180 Chromium/WebKit UI checks (18/18 new Login). All six earlier phone-background regressions fixed. Screenshot artifact 18325423103, review pending.
- [ ] [Full phone-profile QA 52957826614](https://github.com/shubhamdangii/meetra-staging/actions/runs/52957826614) for exact candidate artifact 18326256273: official iPhone/Android profiles, 320/360/390/412/430, runtime UA/DPR/coarse pointer, native login taps, reload, existing phone suite and isolated provider fixtures. Pending.
- [ ] Shared staging integration/publish requires coordination with Shubham's priority combined release; latest full-profile run 52956415777 failed two Chromium slow-catalogue phone cases. No deployment or real account/provider/role-chain/physical-device validation claimed. Production untouched.

## 31 Dec 2026 - Akash Phase 1 Login / Signup (isolated QA checkpoint, not deployed)
- [x] Verified commit author/committer Akash5525 and approved five changed paths; exact source `a2321ff3d98a87e1dbea05a6f4780fe4d4d453c3` on `akash/simple-login-phase1-20261231`. Auth handlers/redirect/provider flags unchanged and non-login account CSS unchanged. Independent static review, contrast, CORS and distinct mock WhatsApp retry fixes.
- [x] [Isolated no-deploy QA 52953772814](https://github.com/shubhamdangii/meetra-staging/actions/runs/52953772814): typecheck, 133 unit tests (1 skipped), 134-page static export/search audit and 29/29 isolated booking/payment/QR browser scenarios passed.
- [ ] First UI job 163950092447 completed 174/180, six failures only in phone login white-card background (both engines; 12/18 new login tests passed). Corrected scoped selector specificity and strict selected-tab/background assertions in source `6bce11655d84a970591672e0d4e19a3d5f6f9bb6`; [exact full rerun 52955255230](https://github.com/shubhamdangii/meetra-staging/actions/runs/52955255230) in progress; screenshot review pending. Actual Google/WhatsApp delivery, signup/reset delivery, signed-in role lifecycle and real devices not tested. Prior role chain issues remain open.
- [ ] Shared staging integration, exact combined QA and normal pin-only deployment held pending Shubham's approved combined UI 09–23 release coordination; overlapping Login marker, mobile scoped styling and shared assertions must be reconciled, not overwritten. Production untouched.

## 31 Dec 2026 - Akash Your Plans & Passes simplification
- [x] Scoped UI only: `web/src/components/pages/SavedPage.tsx`, `plan-history.css`; controlled fixture tests in `web/scripts/ui-ux-audit.mjs` and approved assertion adjustments in `web/tests/audit/booking-regression.cjs`. Upcoming uses the existing door-pass eligibility rule; Pending contains approval, waitlist and payment-needed requests; History contains past/closed plans, reviews, refund states and eligible private event albums; Saved is a distinct shortcut. Existing booking/payment/QR/cancel/reconfirm/calendar/chat/review/host/photo/privacy actions remain wired to existing handlers. Existing confirmed booking tracker can expand; pending tracker remains visible. Compact responsive navy/white card list, with 44px controls and safe wrapping. Shared routes, production/data/backend/config unchanged. 
- [x] First isolated QA [52915120973](https://github.com/shubhamdangii/meetra-staging/actions/runs/52915120973): typecheck, 133 units (1 skipped), 134-page static export/search audit, 29/29 browser booking/payment/QR cases (15 existing plus 14 extra, both engines). Chromium UI 82/83, including seven signed-in responsive widths and guest; new simulated error fixture alert timed out. Existing dedicated booking error/retry scenario passed on both engines. Adjusted only the new mock HTTP error and alert timing to match the existing scenario; retained strict retry assertion. Fresh independent reviewer findings handled (explicit refund states, precise pass/chat links, stable fixture clock, tab wrap, geometry).
- [x] First artifact 18308534591: inspected 320/390 phone, 768 touch, 1366 laptop and 1797 desktop views including pending, confirmed, history and saved. Previous Chromium homepage schedule 390/1366 and standard Event Details 390/1366 screenshots pixel-identical. Explore two screenshots >=99.91% identical; shared CSS and route components untouched.
- [x] Exact corrected code `8552922bc21fb47430d037be07616e174443a976`, [isolated QA 52915936593](https://github.com/shubhamdangii/meetra-staging/actions/runs/52915936593): typecheck, 133 unit tests (1 skipped), 134-page staging export/search audit, 29/29 isolated booking/payment/QR and 162/162 combined Chromium/WebKit UI checks (18/18 new Your Plans cases, zero failures), including corrected simulated error and retry. Final screenshot artifact 18309008661, 56 new signed-in tab screenshots, reviewed WebKit 320/390/768/1797 alongside prior Chromium laptop/phone/tablet/wide. All four protected homepage comparisons pixel-identical, Explore four >=99.91% identical, standard Event Details four >=99.99% identical. Normal staging pin-only publication completed as recorded below.
- [ ] Separate previous real four-role audit job 163817646412 completed 54 PASS, 10 FAIL, 2 BLOCKED: eight existing #ice booking/host/admin/member/notification chain failures, two homepage typography baseline differences; external integrations/MFA intentionally blocked. These findings aren't fixed by this UI task. Real signed-in lifecycle and physical devices not verified; no real payments or DB writes.

- [x] Normal release [52917149680](https://github.com/shubhamdangii/meetra-staging/actions/runs/52917149680), attempt 2, reused successful build and 15/15 booking/payment/QR jobs and reran cancelled UI job only. UI job 163834904244 passed 162/162 Chromium/WebKit checks (18/18 new Your Plans), zero failures; artifact 18309999067. Pages deploy job 163837292304 completed and exact public HTTPS ui-version check matched `8552922bc21fb47430d037be07616e174443a976`. Public desktop guest smoke of https://shubhamdangii.github.io/meetra-staging/saved/ verified Upcoming, Pending, History and Saved tab switching, correct guest login prompts, Saved empty-state and Find a plan link. No site application console errors observed (browser extension metadata warnings only); no login, booking or payment submitted. Production unchanged. Separate post-deploy four-role audit job 163837461295 in progress; do not mark real role lifecycle complete until results arrive.

## 31 Dec 2026 - Akash standard Event Details
- [x] Exact candidate `4bdfb1ea94c8546979ee7a4c577b3590779f6f19`, [isolated QA 52910701329](https://github.com/shubhamdangii/meetra-staging/actions/runs/52910701329): typecheck, 133 unit tests (1 skipped), 134-page static staging export/search audit, 15 booking/payment/QR cases passed. 22/22 new Event Details cases passed in both Chromium and WebKit (320/390/430, 768 and 1024 touch, 1366 and 1797px; paid full/closed and protected BollyTech at 390/1366).
- [x] Verify one booking form, real price/availability and free/paid/full/closed states, event data/cover, responsive geometry, Save after reload, Share dialog, about/agenda, actual host, photo-only attendee privacy, unverified meeting point fallback and public Maps link, arrival/FAQ, alternate dates/related links, booking shortcut return/hide at form and footer, no horizontal overflow/errors. Independent fresh reviewer findings addressed. First candidate run 52909860304 corrected incorrect fixture privacy expectation and waited for cover animation to settle; kept actual app rules and strict geometry.
- [x] Visually inspected exact screenshot artifact 18307981473 (320/390 mobile, 768 touch, 1366 and 1797 wide, paid/full and protected BollyTech). Four protected home schedule screens pixel-identical; four Explore screens >=99.91% identical compared with responsive Explore release. No shared UI changes.
- [x] Attempt 1 UI gate 143/144; unrelated existing 320px WebKit homepage schedule transient ResizeObserver loop warning. Same exact failed UI job rerun (job 163810813131, attempt 2) passed all 144 Chromium/WebKit checks with zero failures, including all 22 new Event Details cases; no check bypass. Screenshot artifact 18307448001. Normal staging release pending exact deployed revision/public smoke verification.
- [ ] Separate previous four-role audit 163797771515: 54 passed, 10 failed, 2 blocked (eight #ice booking/host/admin/member/notification chain failures, two homepage typography baseline differences; external integrations/MFA intentionally blocked). No claim that UI simplification fixes these, no physical-device or real signed-in lifecycle proof; no real payments or DB writes.
- [x] [Normal staging release 52912668971](https://github.com/shubhamdangii/meetra-staging/actions/runs/52912668971): 133 units (1 skipped), 134-page export/search audit, repeated 144/144 Chromium/WebKit UI cases and 15/15 booking/QR cases. Pages deploy job 163817428608 exact HTTPS ui-version check for `4bdfb1ea94c8546979ee7a4c577b3590779f6f19` succeeded; release screenshot artifact 18309005815. Public desktop Board Games & Chai page showed real cover, time, location, host not yet confirmed, Free booking and 16/16 seats, request deadline, one login-to-request form; Read more and What to expect expand, Share correct title/details/link opens/closes, public location fallback and photo-only attendance privacy present. No booking submitted. Post-deploy four-role audit 163817646412 pending at release verification. No production changes.

## 31 Dec 2026 - Akash responsive Explore (phone, tablet, laptop and wide desktop)
- [x] Exact source `5f6eff7f0ffaf2432ab4f157cbda134e922bbe09`, [isolated no-deploy QA 52905241675](https://github.com/shubhamdangii/meetra-staging/actions/runs/52905241675): typecheck, 133 unit tests (1 skipped), 134-page staging export/search audit, 15 isolated booking/payment/QR scenarios, and 122 Chromium/WebKit UI checks passed (zero failures).
- [x] Sixteen Explore functional/geometry cases: both engines at 320/390/430, 768 touch, 1024 touch and mouse, 1366 and 1797px. Day groups and recurrence, quick All dates/Today/Tomorrow/Weekend, precise calendar, search/no results/clear, category, advanced Free/Solo/Tribe, saved state after reload, Map/List, beyond-seven-days pagination, event link, 44px non-overlapping controls, centered wide columns and no horizontal document overflow.
- [x] Inspected exact screenshot artifact 18305442953 (1366 Chromium, 768-touch WebKit, 1797 WebKit and 390 Chromium); wide rows center within a maximum reading width, and retain original cover, real event details, booking price/status, save and detail. Compared all six 320/390/430 phone screenshots against prior QA 52902635733: >=99.88% identical pixels with differences confined to action glyph rendering. Four 390/1366 homepage schedule screenshots in both engines pixel-identical. No shared routes/UI changed. Independent fresh reviewer found no blocking issues; viewport center assertion accounts for scrollbar.
- [x] [Normal staging release 52906528275](https://github.com/shubhamdangii/meetra-staging/actions/runs/52906528275): 133 unit tests (1 skipped), 134-page export/search audit, repeated 122 Chromium/WebKit UI checks and 15 booking/QR cases passed. Pages deploy 163797608402 and exact HTTPS ui-version verification of `5f6eff7f0ffaf2432ab4f157cbda134e922bbe09` completed. Public desktop Explore: 7 meetups/11 dates, Today/Tomorrow/Saturday/Sunday groups, correct current event details/cover/price/status, advanced filter open/close, Free/Solo/Tribe controls available, search Board Games narrows to 1 meetup/2 dates, clear restores 7/11. Existing staging data unchanged.
- [ ] Separate post-deploy four-role audit 163797771515 still running. No physical-device or signed-in role lifecycle proof. Prior post-deploy role audit 163787109751 finished 54 passed, 10 failed, 2 blocked (eight existing #ice booking/host/admin/member/notification chain failures, two homepage typography baseline differences; external integrations/MFA intentionally blocked). These findings are separate and not fixed by this Explore UI task. No real payments or database writes.

## 31 Dec 2026 - Akash mobile Explore simplification
- [x] Exact candidate `8ac7b04005facefa44355757ad8d1faf51e2a875` [isolated QA 52902635733](https://github.com/shubhamdangii/meetra-staging/actions/runs/52902635733): TypeScript, 133 unit tests (1 skipped), 134-page staging export and search audit passed; 15 isolated booking/payment/QR browser scenarios passed; 116 combined Chromium/WebKit UI checks passed.
- [x] New Simple Explore discovery tests in both engines at 320/390/430/768/1366px: mobile day grouping, existing recurring dates, beyond-seven-days pagination, search/no-match/clear, category and precise date filters, calendar focus/Escape, Free booking/Come Alone Club/My tribe controls, saved-state persistence, Map/List, event-link navigation, horizontal overflow and save/detail hit targets; original wide layout and quick preference controls protected. Existing homepage and other customer regression checks retained.
- [x] Inspected exact CI screenshot artifact 18304577306: simple-explore-chromium-390.png, simple-explore-webkit-320.png and -430.png; detailed-explore-chromium-1366.png. Narrow date/category rows scroll horizontally by design. Actual event price/eligibility/availability and save/link controls are preserved; large date/perforation, description/host only condensed on phones, full details on event page.
- [x] [Normal staging release 52903710470](https://github.com/shubhamdangii/meetra-staging/actions/runs/52903710470): exact source `8ac7b04005facefa44355757ad8d1faf51e2a875`, repeated 116 Chromium/WebKit UI checks and 15 booking/QR cases passed; Pages deploy and public ui-version verification passed. Public Explore at desktop loaded the current catalogue (7 meetups, 11 dates) and opened/closed the advanced filter dialog. Staging-only sample records are existing data, unchanged.
- [x] Compared protected 768/1024/1366px Explore ticket images from prior QA 52835182034 and candidate QA 52902635733, both Chromium and WebKit: all six have identical dimensions and geometries, over 99.94% pixels match, minor differences confined to save icon/cover edge rendering.
- [ ] Physical devices and actual signed-in full host/admin/member lifecycle were not verified by this task. Separate post-deploy four-role audit job 163787109751 still in progress; do not treat unrelated open role findings as fixed. No real payments or database writes in isolated tests.

## 31 Dec 2026 – Integrated mobile navigation and customer page UI
- [x] Local combined static build and TypeScript; 133 unit tests passed (1 skipped), 46 full homepage UI checks and 11 additional footer/nav widths passed.
- [x] Mobile CSS <=767px; protected 768/1024/1366/1440 header screenshot parity; compact menu, touch, focus, closed state, mocked account/team variants and 12 customer routes checked.
- [x] [Combined isolated QA 52818538055](https://github.com/shubhamdangii/meetra-staging/actions/runs/52818538055): all three jobs passed; 94 Chromium/WebKit UI assertions including guest route coverage, booking and QR regression passed.
- [x] [Normal staging release 52819929420](https://github.com/shubhamdangii/meetra-staging/actions/runs/52819929420): build, booking/QR, Chromium/WebKit and deploy passed; published source bc99c5c verified in browser.
- [ ] Separate four-account post-deploy audit: 54 passed, 2 blocked, 10 failed. Previous release: 53 passed, 2 blocked, 11 failed; no new failure labels, and homepage spacing now passes. Existing role-workflow timeouts and production/staging typography comparison remain unresolved.
- [ ] Physical device and real authenticated member/host/admin role lifecycle not verified in this UI task.


## Event times: no 4-hour rule (5 Dec 2026, migration 20261205090000 live)
- [x] Events can start minutes from now (create and edit), any booking close time up to the start, empty = open until the start _(admin/host)_ - **PASS**: `npm run test:event-times` (21/21, rolled back); `npm run test:unit` (2/2)
- [x] Clear refusals: close after the start, start in the past, a new close time already past _(admin/host)_ - **PASS**: test:event-times, test:unit; browser screenshot et-phone-error.png (scratchpad)
- [x] Editing other details of an event whose bookings already closed still works (website and database) _(admin/host)_ - **PASS**: test:event-times, test:unit
- [x] Requests stop once the close time passes; never after the start; existing events keep their saved close times _(user)_ - **PASS**: test:event-times
- [x] Host "Propose an event" form: hint, max, 20-minute event saves, close follows the start, 0 console errors (Pixel 7, desktop) _(host)_ - **PASS**: mocked browser test 16/16 (fake login, no database writes)
- [ ] Admin create and edit event in the browser, quick reschedule in the Events library _(admin)_ - **NOT TESTED in the browser**: saving events as admin notifies the other main admin; waits for "akash is informed". Same form and same database rule are covered above
- [ ] Real host account proposing an event on live _(host)_ - **NOT TESTED**: needs a host account from the owner

## Host self-edit profile and photo upload (5 Dec 2026, migrations 20261205070000 + 20261205080000 live)
- [x] Host uploads a photo into their own folder; replace works _(host)_ - **PASS**: `npm run test:host-profile` (32/32, rolled back); mocked browser test on iPhone 13 size, Pixel 7, desktop 1280 (54/54)
- [x] Host cannot upload into another host's folder or outside their folder; a member who is not a host cannot upload; admins still can _(host/user/admin)_ - **PASS**: test:host-profile
- [x] Host edits name, about, mobile, contact email, Instagram; saved at once, no approval queue; visitors see the new name and photo _(host/public)_ - **PASS**: test:host-profile; mocked browser test (save, refresh, values kept)
- [x] Validation: short name, long about, bad mobile, bad email, bad Instagram, photo link from another site, another host's photo, `../` or sub-folder photo links _(host)_ - **PASS**: test:host-profile; browser test shows each message
- [x] Host cannot change another host's row, their own status, city or account; paused or removed host cannot edit; visitors and members cannot call it _(host/user/public)_ - **PASS**: test:host-profile
- [x] Details the team typed earlier (non-Indian mobile, odd Instagram) are kept when the host leaves them unchanged _(host)_ - **PASS**: test:host-profile
- [x] Edit profile button, photo preview, progress steps, remove photo with confirm, double-click saves once, no sideways scroll, no console errors _(host)_ - **PASS**: mocked browser test, screenshots he-*.png (scratchpad)
- [ ] Real host account end to end on live (upload a real photo, then check host page, event page, host cards) _(host)_ - **NOT TESTED**: the live hosts are real people; needs a host account from the owner
- [ ] Real iPhone Safari (WebKit) _(host)_ - **NOT TESTED**: WebKit is not installed for Playwright

## Minglos notifications, profile menu, city selector and Scene room updates (4 Dec 2026, local changes only)

| Check | Role/device | Result | Evidence |
|---|---|---|---|
| TypeScript check | All | PASS | `npm run typecheck` |
| Production static build | Public pages | PASS | `npm run build` |
| Existing unit test | Public event form | PASS, 1/1 | `npm run test:unit` |
| Smoke tests | iPhone 13, Pixel 7, desktop Chrome | NOT RUN | 0/15 executed: Playwright browser binaries are missing; launch failed before page navigation. System Chromium wrapper also points to a missing `/usr/lib/chromium/chromium`. |
| Visual screenshots and browser console | iPhone, Android, desktop | NOT TESTED | No working browser binary in this environment. |
| Notification permission, dismiss persistence, profile toggle | Member | NOT TESTED | Requires signed-in Supabase session and browser permissions. |
| City catalog schema and active-city records | Database | PASS | Supabase verification: metadata columns and realtime publication present; only Ahmedabad and Jaipur active. |
| City selector and admin city CRUD screens | Public, main admin | NOT TESTED | The frontend has not been deployed and authenticated UI flows were not run. |
| Scene late join, close, skip, heartbeat and next round | Host and participants | PASS, database transaction | Supabase SQL integration transaction exercised join acceptance, closed-window rejection, skip assignment integrity, reconnect heartbeat, and next-round preparation; all temporary records rolled back and verified absent. |
| Notification dismissal and push subscription removal | Member | PASS, database transaction | Supabase SQL integration transaction verified saved dismissal and caller-scoped subscription removal; all temporary records rolled back and verified absent. |
| Simultaneous users, mobile UI and full auth flows | Host and participants | NOT TESTED | Requires browser binaries and signed-in test accounts; concurrent live browser sessions were not created. |
| `admin-push` Edge Function | Supabase | PASS | Deployed active version 4 to the Minglos project. |
| Deployed website frontend | All | NOT TESTED | Frontend changes are local and have not been pushed to GitHub Pages. |

Reviewer found and the code was corrected for two issues before handoff: Scene “skip” now bypasses the departed person while preserving the rest of the assignment cycle; city coordinates must be either both present or both empty. Both migrations are applied and the database checks passed.

Checklist of every feature x role. An item is ticked ONLY when its tests passed in the last run (evidence shown). Unticked = failed, blocked or not tested.
Generated by `npm run qa` (the /qa command). Last run: 2026-11-28 18:11 UTC

Run everything: `npm --prefix web run qa`  |  Seed only: `npm --prefix web run qa:seed`  |  Remove QA data: `npm --prefix web run qa:reset`

Test environment: a local copy of the site (http://localhost:3100/meetra/) built from the current code and talking to the one live Supabase project. All test data is QA_ data (events, host) or qa-*@example.invalid accounts; the seed and reset refuse any other URL and delete only that data. Flows that would notify real people (other main admins) are NOT run and are listed as NOT TESTED.

## Access

- [x] Typing private URLs (admin, saved, profile, ticket, host) while logged out shows no private data _(logged-out)_ - **PASS**: 18 run(s) on iphone-13, pixel-7, desktop-chrome: /admin/ shows no private data; /saved/ shows no private data
- [x] Member typing /admin/ or /host/ is turned away _(user)_ - **PASS**: 6 run(s) on iphone-13, pixel-7, desktop-chrome: user /admin/ is blocked; user /host/?new=1 shows no host desk
- [x] Host typing /admin/ is turned away _(host)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: host /admin/ is blocked

## Navigation

- [x] Account menu shows the right items (Admin desk) _(admin)_ - **PASS**: 6 run(s) on iphone-13, pixel-7, desktop-chrome: admin account menu shows the right items; subadmin account menu shows the right items
- [x] Account menu shows the right items (City desk) _(sub-admin)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: subadmin account menu shows the right items
- [x] Account menu shows the right items (Add a plan) _(host)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: host account menu shows the right items
- [x] Account menu shows the right items (no team items) _(user)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: user account menu shows the right items
- [x] Mobile bottom bar (Home, Explore, My plans, Account) _(admin)_ - **PASS**: 4 run(s) on iphone-13, pixel-7: admin sees the mobile bottom bar with Home, Explore, My plans, Account; subadmin sees the mobile bottom bar with Home, Explore, My plans, Account
- [x] Mobile bottom bar (Home, Explore, My plans, Account) _(sub-admin)_ - **PASS**: 2 run(s) on iphone-13, pixel-7: subadmin sees the mobile bottom bar with Home, Explore, My plans, Account
- [x] Mobile bottom bar (Home, Explore, My plans, Account) _(host)_ - **PASS**: 2 run(s) on iphone-13, pixel-7: host sees the mobile bottom bar with Home, Explore, My plans, Account
- [x] Mobile bottom bar (Home, Explore, My plans, Account) _(user)_ - **PASS**: 2 run(s) on iphone-13, pixel-7: user sees the mobile bottom bar with Home, Explore, My plans, Account
- [x] Logout, then log in as a different role (menu, bottom bar, data follow the new role) _(admin -> user -> host)_ - **PASS**: 6 run(s) on iphone-13, pixel-7, desktop-chrome: admin logs out, user logs in: no admin items, bottom bar and data follow the new role; then a host logs in on the same browser and gets the host menu

## Host

- [ ] Create a brand-new event from scratch _(host)_ - **NOT TESTED**: skipped on purpose: the flow notifies every other main admin (real people) on the live project
- [ ] Create an event with the optional Maps link _(host)_ - **NOT TESTED**: skipped on purpose: the flow notifies every other main admin (real people) on the live project
- [ ] Add a new date to an existing event and send it to the team _(host)_ - **NOT TESTED**: skipped on purpose: the flow notifies every other main admin (real people) on the live project
- [ ] A waiting request is not public yet _(host/user)_ - **NOT TESTED**: skipped on purpose: the flow notifies every other main admin (real people) on the live project
- [ ] Team approves the new date (Approvals) _(admin)_ - **NOT TESTED**: skipped on purpose: the flow notifies every other main admin (real people) on the live project
- [ ] Approved date goes live in Explore _(user)_ - **NOT TESTED**: skipped on purpose: the flow notifies every other main admin (real people) on the live project
- [x] Host desk lists own events only _(host)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: lists the host's own events and not another host's
- [x] Host sees who is coming to own event (count and photos, no names) _(host)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: shows who is coming for an event with confirmed guests (count and photos, no names)
- [x] Host cannot see another host's event or guests _(host)_ - **PASS**: 9 run(s) on iphone-13, pixel-7, desktop-chrome: the other host's event is not in the host's own event list; direct reads of seat requests and private profiles return nothing from other people

## User

- [x] Free event offers a request form with no payment _(user)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: free event page offers a request form with no payment
- [x] Empty name does not send a request (sad path) _(user)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: an empty name does not send a request (sad path)
- [x] Request a seat; double click sends once; refresh keeps it pending _(user)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: user sends the request, double click sends it once, refresh keeps it pending
- [x] Team approves the seat request (Seat requests) _(admin)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: admin sees the request under Seat requests and approves it
- [x] Notification and "You're in" after approval _(user)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: user gets a notification and the event shows 'You're in'
- [x] Cancel the booking from Your plans _(user)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: user cancels the booking from Your plans
- [x] Past plans list with the host review prompt _(user)_ - **PASS**: 6 run(s) on iphone-13, pixel-7, desktop-chrome: a plan the user attended is listed under Past plans with the host review prompt; the past event page says it ended and takes no request
- [x] Past event page says it ended and takes no request _(user)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: the past event page says it ended and takes no request

## Admin

- [x] Set an event inactive, hidden from users, set active again _(admin)_ - **PASS**: 9 run(s) on iphone-13, pixel-7, desktop-chrome: admin sets the event inactive (with a reason); an inactive event is hidden from users and takes no requests
- [ ] Assign a host (sent for the other admin's approval) _(admin)_ - **NOT TESTED**: skipped on purpose: the flow notifies every other main admin (real people) on the live project
- [x] Dashboard counts an inactive event correctly _(admin)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: the seeded inactive event is not counted as an active event

## Sub-admin

- [x] City desk shows only the city tools _(sub-admin)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: the desk is called City desk and shows only the city tools
- [x] Sees only own-city requests; cannot change another city's event _(sub-admin)_ - **PASS**: 6 run(s) on iphone-13, pixel-7, desktop-chrome: seat requests list only Ahmedabad events, never the Jaipur one; sub-admin cannot change a Jaipur event through the API either
- [x] Main admin can see the other city _(admin)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: admin sees the Jaipur event in the event library

## Public

- [x] Public pages load without errors or sideways scroll (9 pages) _(logged-out)_ - **PASS**: 18 run(s) on phone, desktop: page / loads without errors or sideways scroll; page /events/ loads without errors or sideways scroll
- [x] Past date shows 'ended', no request button, offers the next date _(logged-out)_ - **PASS**: 2 run(s) on phone, desktop: points 3/12/13 · a past date shows 'ended', no request button, and offers the next date (QA site)
- [x] Lists mark events whose booking has closed _(logged-out)_ - **PASS**: 2 run(s) on phone, desktop: point 12 · lists mark events whose booking has closed (QA site)
- [x] Map zooms and pans _(logged-out)_ - **PASS**: 2 run(s) on phone, desktop: point 6 · map zooms with double-tap and pinch, and pans (QA site)
- [x] Swipe deck matches Explore _(logged-out)_ - **PASS**: 2 run(s) on phone, desktop: point 14 · swipe deck has every open plan (same count as Explore minus closed ones) (QA site)
- [x] Other public checks (gallery, host form, menus, games, deep link) _(logged-out)_ - **PASS**: 15 run(s) on phone, desktop: point 7 · 'Real people, real nights' pins and slides to the last photo before the page moves on; point 11 · photo strip section doesn't touch the sections around it
- [x] Landing page loads, no console errors (deployed site) _(logged-out)_ - **PASS**: 3 run(s) on iphone-13, pixel-7, desktop-chrome: landing page loads with no console errors

## End-to-end chains

- [ ] Chain 1: host proposes an event with every field filled (title, categories, dates/times, repeat, address, Maps link, seats, price, house rules) and again with optional fields empty _(host)_ - **NOT TESTED**: Chains 1-4 and 6 notify the other main admins (a friend's real account is one of them). NOT TESTED until the owner says "akash is informed".
- [ ] Chain 2: the request arrives in the admin desk with all the host's data; the Maps link opens _(admin)_ - **NOT TESTED**: Chains 1-4 and 6 notify the other main admins (a friend's real account is one of them). NOT TESTED until the owner says "akash is informed".
- [ ] Chain 3: second admin approval (QA_admin2); event live on Explore, event page, host desk, dashboard counts, Events library with identical details _(admin)_ - **NOT TESTED**: Chains 1-4 and 6 notify the other main admins (a friend's real account is one of them). NOT TESTED until the owner says "akash is informed".
- [ ] Chain 4: assign a host via the picker; host desk, event page and dashboard counts agree _(admin/host)_ - **NOT TESTED**: Chains 1-4 and 6 notify the other main admins (a friend's real account is one of them). NOT TESTED until the owner says "akash is informed".
- [ ] Chain 5: QA_user requests a seat; host and admin see it; approve; notification and seat counts agree on every screen _(user/host/admin)_ - **NOT TESTED**: Only partly covered: tests/qa/04-user-lifecycle (user request, admin approve, user notification, cancel) and 11-member-notifications. The host's view of the request and the seat counts on every screen are not in a test yet. Chain 5 does not notify real people, so it can be built next.
- [ ] Chain 6: add a date, edit a date, change schedule, cancel, delete, set inactive; every screen updates _(host/admin)_ - **NOT TESTED**: Chains 1-4 and 6 notify the other main admins (a friend's real account is one of them). NOT TESTED until the owner says "akash is informed". Only 'set inactive/active' is tested (05-admin).
- [ ] Chain 7: console clean and identical data on every role's screen after each step _(all)_ - **NOT TESTED**: Chains 1-4 and 6 notify the other main admins (a friend's real account is one of them). NOT TESTED until the owner says "akash is informed".

## Payments & refunds (admin Payments tab)
Screen tests: `web/tests/qa/15-payments-refunds.spec.ts` (fake Supabase inside the browser, no live data). Screenshots: `web/test-results/payments/`.
- [x] Payments tab shows totals, and each payment with payment ID, order ID, booking, customer, amount, method, date and status _(admin)_ - **PASS** iphone-13, pixel-7, desktop-chrome (01-transactions-*.png)
- [x] Refund sheet shows original, already refunded and balance; blocks empty reason, amount over balance, bad number; double click sends one request; amount sent in paise _(admin)_ - **PASS** 3 devices (02-refund-sheet-*.png)
- [x] Full refund sends the whole balance _(admin)_ - **PASS** 3 devices
- [x] Refund management lists the 5 statuses, who started and approved, Razorpay refund ID, errors; "Check again" sends one call _(admin)_ - **PASS** 3 devices (03-refunds-*.png)
- [x] Refund request in Approvals shows paid, refunded, refund now, left after, reason, Approve and Reject _(admin)_ - **PASS** 3 devices (04-approval-card-*.png)
- [x] Migration 20261129040000 applied on live (2026-11-29) - dry run in a rolled-back transaction first, then applied
- [x] Edge functions pay-refund, payments, razorpay-webhook deployed (2026-11-29) - without credentials: pay-refund 403, webhook 503 "not set up"
- [x] Live Payments tab as main admin, phone (375 px) and desktop, real data and refund sheet (view only, nothing sent) - browser pane, localhost
- [x] Refund rules on live, 23/23 PASS in one rolled-back transaction (nothing saved, no notification delivered): start partial, Pending Approval, balance, maker-checker row, audit log, notification to other admin, duplicate blocked, own approval blocked, withdraw -> Rejected, over-balance / zero / empty reason blocked, Processing -> Part refunded -> Refunded, database blocks over-refund, fully refunded can't refund again, analytics, member cannot read payments / refunds / start a refund
- [x] Razorpay checkout opens in Test Mode (ribbon seen); a failed Netbanking try left the order as "created"
- [ ] Successful Test Mode payment - NOT DONE: the browser pane blocks Razorpay's bank popup; the owner has to click Success himself
- [ ] Webhook sync (payment.failed / captured, refund.*) - NOT TESTED: RAZORPAY_WEBHOOK_SECRET not set yet (owner)
- [ ] Dashboard refund approve / reject by the other admin, Razorpay refund API, processed - NOT TESTED: notifies akash, waiting for "akash is informed"
- [ ] Automatic refund on decline/cancel with the new refunds table - NOT TESTED (needs the paid test seat)

## Point 33: every admin button (29 Nov, live https://minglos.in, main admin, browser pane; phone 375px + desktop 1280px)

- [x] Domain move: Google login on minglos.in (host + main admin accounts), same old accounts, no duplicates - PASS (pane session, provider google)
- [x] Dashboard: Active events -> Events tab, to review -> Seat requests, Approvals waiting / Rejected / Open Approval Center -> Approvals - PASS. Upcoming, Completed, Seat requests, Confirmed seats are info-only (disabled in Dashboard.tsx:39)
- [x] Approvals: filters Waiting for me / My requests / All pending / Approved / Rejected / All (16) / refresh; request popup opens, closes with X and Escape - PASS
- [x] Events: city, type, who-can-come selects; Day / Night / Any time; Active / Inactive / Waiting / Past - PASS
- [x] Events > Add date: past day disabled, empty Area -> "Area likhiye", submit -> REQ sent; Withdraw works - PASS
- [ ] Events > Add date double click - FAIL (BUG-4)
- [ ] Withdraw leaves the draft event behind - FAIL (BUG-5)
- [x] Reschedule, Location, host picker, New event popups open and close; Location empty Area -> "Area likhiye" - PASS
- [ ] Reschedule with an empty date - FAIL (BUG-6)
- [x] Manage list opens with status counts - PASS
- [x] Payments: Transactions / Refund management / refresh; Refund popup shows original, refunded, refundable - PASS (closed, no refund sent)
- [x] Hosts: Hosts / Applications, city filter, Add host popup, host Open popup - PASS
- [ ] Door: empty Check in shows no message - FAIL (minor, BUG-7)
- [x] Interest: sort (5 options), when filter, Next / Prev - PASS
- [x] Brands: status and type filters, chips, refresh - PASS
- [x] Team: Request add with empty email -> "Enter their login email." - PASS
- [x] Activity: 8 filters, entry opens inline - PASS
- [x] Phone 375px: no sideways scroll on Events; desktop 1280px dashboard - PASS (screenshots in the session)
- [ ] NOT TESTED (real data or the friend's account): Approve / Reject (no requests for me), Seat request Approve / Waitlist / Decline (only a real request by melodymodi), host Request edit / Deactivate / Remove, Edit draft "tett" (akash), Withdraw REQ-1113 (owner's real request), sending Reschedule / Location / host change / New event, Refund send, Door camera scanner, Inactive switch (not found as a switch in Manage list)
- Clean-up: REQ-1117 and REQ-1118 withdrawn; their 2 drafts (custom_plans 623, 624) and 2 notifications to the friend (687, 688) deleted.

Fixed 29-30 Nov (55992e9, fcee645; migrations 20261129050000 + 20261129060000 applied to live):
- [x] BUG-4 double click: 3 clicks -> one request (REQ-1123), DB check - PASS live
- [x] BUG-5 withdraw hides the draft: REQ-1123 withdrawn, draft gone from Manage list (All 15, Draft 1); DB test - PASS
- [x] BUG-6 cleared reschedule date -> "Start date aur time chuniye.", no new error; unit test (npm run test:unit) - PASS live
- [x] BUG-7 empty door pass -> "Pass number likhiye" - PASS live (screenshot)

## Host application: one main admin (30 Nov, live minglos.in, real accounts)
- [x] Member: empty pitch blocked by the browser; full application (Create my own, Board Games Evening, 20 Dec) -> "You're in the host line #1"; double click -> one application (#40) - PASS
- [x] Admin: application shows all details in Hosts > Applications; dialog says "One main admin is enough"; "Make them a host" (double click) -> toast "Shubham is now a host", host #69 active at once, application approved, 0 requests, 0 notifications to the friend - PASS (DB)
- [x] Admin Activity: "Host application approved: ... (one main admin, no second approval)", host added, draft created - PASS
- [x] Member: Host desk "Hi Shubham", draft Board Games Evening ready to send - PASS (screenshot)
- [x] DB tests: 84 passed, 0 failed (one-admin approval, refused for a host, second approval refused)
- [x] Clean-up: draft 706, host 69, application 40 removed; member back to the apply form
- [x] Google screen says "to continue to minglos.in"; session refresh after expiry -> 200, still logged in
- [ ] NOT TESTED: two admins pressing at the same moment (row lock, checked only by reading), "Create a new event instantly" and "pick an existing event" choices in the live dialog (DB test and dry run cover "no event")
- Note: a member session left overnight in the pane could not be refreshed (400 on /auth/v1/token); a fresh session refreshes fine. Cause not found.

Found (not fixed, owner decides):
- **BUG-4**: Double click on "Add & send for approval" creates two requests (REQ-1117 and REQ-1118 for one date).
- **BUG-5**: Withdrawing an "add date" request leaves its draft event in Manage list (Draft count goes up).
- **BUG-6**: Reschedule with the date cleared: "Send for approval" does nothing and the console shows "RangeError: Invalid time value" (EventLibrary.tsx ~198). No message for the admin.
- **BUG-7**: Door tab "Check in" with an empty pass number shows no message.
- UI rule: Approvals list shows a long dash "–" in the decided column for pending requests.
- Data: REQ-1113 (melodymodi host) is still pending although REQ-1114 for the same host was approved.
- Phone: opening the admin by a link to a later tab (e.g. ?tab=events) leaves that tab off-screen in the sideways tab row.

## Secret Santa game (30 Nov, browser only, no database)

Tests: `web/tests/smoke/secret-santa.spec.ts`. Pixel 7 and desktop Chrome ran on the production build (`npm run build`, served on localhost:3200). iPhone 13 (WebKit) ran on `npm run dev`, because WebKit cannot load the production build over plain http on localhost (the CSP upgrades it to https). Screenshots: `web/test-results/santa/`.
- [x] Card with retro cover on /games/, opens the game, How to play _(logged-out)_ - **PASS** iphone-13, pixel-7, desktop-chrome (santa-card-*.png)
- [x] Names: empty name ignored, 2 names cannot start, 30 is the cap, a 31st name is refused _(logged-out)_ - **PASS** 3 devices (santa-1-names-*.png, santa-7-thirty-*.png)
- [x] Budget and theme show on the reveal and the list _(logged-out)_ - **PASS** 3 devices (santa-2-setup-*.png, santa-5-reveal-*.png)
- [x] Draw: nobody gets themselves, everyone gives and gets exactly once (5 names, plus 10 draws of 30) _(logged-out)_ - **PASS** 3 devices
- [x] Pass the phone: Back shows nothing, Hide removes the name at once, "already looked" asks first _(logged-out)_ - **PASS** 3 devices (santa-4-pass-*.png, santa-6-done-*.png)
- [x] Refresh mid-round keeps the same draw and who looked; New draw asks first, then resets _(logged-out)_ - **PASS** 3 devices
- [x] Sad paths: double tap on Draw and on "show me", a broken saved draw, 18-letter names with no sideways scroll _(logged-out)_ - **PASS** 3 devices (santa-8-long-pass-*.png, santa-9-long-reveal-*.png)
- [x] Same 4 tests on the deployed site https://minglos.in/ (30 Nov, commit bb9ce6f live) _(logged-out)_ - **PASS** 12 of 12: iphone-13, pixel-7, desktop-chrome, run with 1 worker. Safari's "due to access control checks" message for requests cut off by a page reload is ignored; it shows on every page (seen on /games/ and Word Chain too).
- [ ] Card line "Draw names on one phone. Gift in secret." leaves "secret." alone on the last line on iPhone (UI rule). Fix waiting for approval.

## Findings (fixed in the repo)

BUG-1 and BUG-2 are fixed by migrations 20261128040000 and 20261128050000 (applied to live on 2026-11-28). BUG-3 is fixed in EventPage.tsx. Their tests above now pass. Original reports:

- **BUG-1 (REAL BUG)**: No host or admin can save an event: database error 'null value in column maps_url of relation event_locations violates not-null constraint'. save_event_location inserts a row with only plan_id, but event_locations.maps_url is NOT NULL and no migration relaxes it. Fails even with a valid Maps link. Everything after it (approve, go live) cannot be reached from the UI. Check whether the original database was patched by hand (drift).
- **BUG-2 (REAL BUG)**: Admin dashboard lists an inactive event as 'Active' and counts it in 'Active events'. The Event library shows it under Inactive, so the two screens disagree.
- **BUG-3 (REAL BUG)**: A past real event never offers the next date. 'Next date' looks up events with the same key, but every real event has its own unique key (x<id>), so only the old sample plans could ever show it. Product decision needed.

## Cannot be tested

- [ ] Payments (Razorpay checkout, paid seat requests): Payments are not touched on live. Paid events fail with 'Couldn't start the payment'. Only free events are tested.
- [ ] Refunds: Refunds are not touched on live.
- [ ] WhatsApp login and WhatsApp messages: Not touched on live.
- [ ] Google login: Needs the Google provider and a real Google account; tests log in with email and password instead.
- [ ] Push notifications to phones (admin-push): Not touched on live; only in-app notifications are tested.
- [ ] Second-admin approval (maker-checker, final step): Submitting any request alerts every main admin, including real people (not only QA_admin2). Skipped on live: assign host, host adds an event or a date, admin edits as a request, approve/reject, host applications, partner enquiries.
- [ ] Door check-in scanner with a camera: Needs a phone camera and a QR scan.

## Linen & Sage redesign (3 Dec, branch minglos-redesign, localhost only, NOT live)

Browser: Microsoft Edge driven by Playwright at desktop 1440px and phone 390px (Playwright's own WebKit/Chromium are not installed). Screenshots are in the session scratchpad (p1 to p5 folders).

- [x] Production build and typecheck - **PASS**: `npm run build` and `tsc --noEmit` clean after the review fixes
- [x] Homepage: swap hero, card deck, moods, real-review chat, how it works, hosts, FAQ, host band - **PASS**: desktop + phone screenshots, 0 console errors, no sideways scroll at 390px
- [x] Card deck: swipe changes the card without opening it, a tap opens the event page - **PASS**: Playwright drag 160px at 1280px and 390px, then click lands on /event/?id=...
- [x] "30+ plans in Ahmedabad" headline unchanged (HeroCount/atLeast untouched) - **PASS**: code review + screenshot
- [x] Header (kite logo, city pin) and curved sage footer - **PASS**: desktop + phone screenshots of /about/ bottom
- [x] Events list, event page, swipe, login, saved, past, games, game, merch, partners, safety, about, ticket - **PASS (look only)**: desktop + phone screenshots, 0 console errors (except the dev-only warning below)
- [x] Admin desk Dashboard + Events tab, profile, host page (logged in) - **PASS (look only)**: browser pane screenshots
- [ ] iPhone Safari (WebKit) and Android Chrome (Pixel Chromium) - NOT TESTED: Playwright browsers not installed
- [ ] Seat request, booking, Razorpay, host and admin chains on the new design - NOT TESTED: no logic changed, chains not re-run
- [ ] Deployed URL - NOT TESTED: branch not pushed
- Note: /events/ and /past/ show a dev-only hydration warning from the existing scroll-animation code (fx.tsx adds the class "fx-in" before hydration). That code was not changed by the redesign; not re-checked on main.

## Homepage past experiences (8 Dec 2026)

- [x] Public city filters, four-card previews, expansion beyond 100 records, historical series photo viewer, one selected city at a time, empty city state and eight-photo event album. Checked in Chromium at 320, 393 and 1366 px with isolated data in `web/tests/audit/memories-regression.cjs`.
- [x] Archive request failure offers Retry and recovers. Inactive plans stay hidden.
- [ ] Native iPhone Safari was not verified. Playwright WebKit's download returned HTTP 403 in this environment.


## Community chat (8 Dec 2026, feature/community-chat)

- [x] Static migration checks (4/4): `node --test web/tests/db/community-chat.test.mjs` (not a database execution).
- [ ] Local migrated database: anonymous, pending, waitlisted, declined, cancelled, free approved, paid approved, unpaid approved, refunded, attended, banned, active/inactive host and cross-event isolation.
- [ ] Local migrated database: expiry boundary at event end + 7 days, old history, report/dismiss/hide, rate limit, direct table write denial.
- [ ] Desktop, iPhone WebKit, Pixel Chromium: event link, Your plans, host desk, chat inbox, member list, history pagination, text/emoji, live messages, unread, reconnect, logout, moderation.
- [ ] Live migration, deployed URL and live role chains: not run; migration approval required, no live data created or modified.

### Isolated PostgreSQL verification, 8 Dec 2026

- [x] Exact approved migration executed successfully in PGlite 0.6.2, an in-memory PostgreSQL engine, against a minimal fixture schema using the repository's existing door eligibility function.
- [x] 24/24 integration scenarios and 4/4 static checks passed: membership/payment, anonymous and cross-event isolation, RLS, read-only boundary, history, unread, host eligibility, moderation, validation and rate limiting.
- [ ] Full Supabase migration chain, PostgREST/Realtime transport, actual application build and browser tests remain unverified.
- No production connection, migration, notification or deployment was used.

Reproduce from repository root:

```sh
npm install --prefix /tmp/meetra-chat-isolated --no-audit --no-fund @electric-sql/pglite@0.6.2
node web/tests/db/community-chat-isolated.mjs /tmp/meetra-chat-isolated/node_modules/@electric-sql/pglite/dist/index.js
node --test web/tests/db/community-chat.test.mjs
```

### Full checkout verification, 8 Dec 2026

- [x] Exact feature branch checkout; npm ci and npm run typecheck passed.
- [x] Production static build passed (24 static pages including /chat/), using only loopback test Supabase URL and synthetic key.
- [x] 86/86 SQL migrations executed in chronological order on disposable PGlite PostgreSQL with minimal Supabase platform schemas and inert cron/net stubs. No external network requests or live credentials.
- [x] 11/11 browser scenarios passed on Chromium desktop and Pixel 7 emulation: inbox/unread, same group, history pagination, member list, two-session delivery with mocked WebSocket, report, read-only history, access denial, anonymous access, mobile overflow, zero uncaught page errors. Repeat run passed with five-second delivery assertion.
- [ ] Native iPhone WebKit: browser binary downloaded, host libraries libgtk-4-1 and libgraphene-1.0-0 missing; launch blocked.
- [ ] Full Supabase service stack: Docker and Docker socket unavailable. Real PostgREST/Realtime service transport, native Safari and production remain unverified. No live migration or deployment.

Reproduce from repository root (using the isolated PGlite installation above):

```sh
node web/tests/db/community-chat-migration-chain.mjs /tmp/meetra-chat-isolated/node_modules/@electric-sql/pglite/dist/index.js
cd web
npm ci
npm run typecheck
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=isolated-test-key npm run build
CHROMIUM_PATH=/path/to/chromium node tests/audit/community-chat-browser.cjs
CHAT_BROWSER=webkit node tests/audit/community-chat-browser.cjs
```


## Host application and selected city (8 Dec 2026)

- [x] Applicant sees Applied, Call and Approved. Old shortlisted, waitlisted and trial applications retain their notes and map to the corresponding current stage. Isolated browser test in `web/tests/audit/admin-desk-regression.cjs`.
- [x] Admin schedules the call and one main admin approval activates the host. Checked with an isolated approval. The live pending application was left for the real verification call.
- [x] Homepage opens the visitor’s navbar city, switches to one city at a time and shows an empty state where there are no past events. Checked in `web/tests/audit/memories-regression.cjs`.

## Landing page event carousel (8 Dec 2026)

- [x] Desktop horizontal trackpad navigation advances one card per gesture. Vertical scroll and small incomplete gestures preserve the selected event. A stationary pointer press lets the deck settle in the centre.
- [x] Mobile Chromium touch input at 390 px verifies bounded drag, swipe release, vertical scrolling and a subsequent tap opening the selected event.
- [x] The loaded carousel has no sound control. Checked with the landing carousel cases in `web/tests/audit/booking-regression.cjs`.

## Explore minimal premium V2 (8 Dec 2026)

- [x] Production static export (custom-domain base path) and TypeScript checks passed.
- [x] Five isolated Chromium Explore scenarios passed in `web/tests/audit/booking-regression.cjs`: search retained after no results, 320/390/1366 px filters and card navigation, and all recurring event dates. Mobile cases use touch emulation; category, specific date, list/map, save/unsave, layout CSS and no page overflow were checked. No live records were written.
- [ ] iPhone WebKit: browser launch blocked by missing host libgtk-4 and libgraphene dependencies; not verified.
- [ ] Production verification: not deployed; intentionally deferred pending approval.

## Your Plans minimal premium V2 (8 Dec 2026)

- [x] TypeScript and production static export (`NEXT_PUBLIC_BASE_PATH="" npm run build`).
- [x] Seven isolated Chromium booking scenarios passed in `web/tests/audit/booking-regression.cjs`, including three responsive widths (320/390/1366 px), actions ordered by payment requirement, two-seat amount, confirmed vs pending access, live/read-only chat, past review eligibility, no past pass, saved removal, signed-out state, booking-load retry, duplicate request/payment and cancellation error paths. No page overflow or uncaught page errors in these scenarios.
- [x] Six isolated review scenarios passed in `web/tests/audit/memories-regression.cjs`: review draft retry and saved edit, confirmed paid without check-in at 390/1366, unpaid/cancelled/future ineligibility, free confirmed inactive past event, review loading retry. Existing review editor remains inline for fewer taps.
- [x] Independent code review: corrected load-error skeleton, payment deadline snapshot and refunded labels.
- [ ] iPhone WebKit launch blocked by missing libgtk-4-1 and libgraphene-1.0-0; mobile Chromium verified instead.
- [ ] Live host/admin notification chains and real Razorpay payment not tested; all network calls mocked, no real user data changed. No live deployment or migration authorized.

## Explore date-filter scroll fix (8 Dec 2026)

- [x] Before fix, browser regression reproduced the bug at 320 px: the filter panel had 1568 px horizontal overflow (1888 px internal width). At 390 px and 1366 px, the date fieldset also expanded to 1840 px.
- [x] Eight isolated Chromium Explore scenarios passed in `web/tests/audit/booking-regression.cjs`, including 320 and 390 px emulated touch swipes, 1366 px wheel scrolling, last/first date selection, Clear all, Show plans, panel horizontal offset remaining zero, date filter results, category/map/search/save navigation and recurring dates.
- [x] TypeScript and production static export passed. Independent review confirmed the CSS is scoped to Explore and date selection logic is unchanged. Screenshots checked at 320/390/1366 px.
- [ ] iPhone WebKit launch unavailable: missing host libgtk-4-1 and libgraphene-1.0-0. No real bookings or database changes.

## Mobile swap hero restoration

- [x] The previous mobile layout failed the visible swap-heading check at 320 px. The production build now passes the city count, single heading, linked meetup, loaded collage images and horizontal overflow checks at 320, 390, 600 and 1366 px in Chromium. Mobile search placement is checked at all three phone widths in `web/tests/audit/booking-regression.cjs`.
- [ ] Safari on an iPhone was not tested locally.

## Admin UI/UX audit branch (2026-12-09 IST, not deployed)

The admin audit changes are isolated from main. No migration, live notification, refund, check-in, or real account change was performed. Browser regression uses an isolated local static build, synthetic fixture data and intercepted HTTP/WebSocket traffic.

| Role / feature | Result | Evidence |
| --- | --- | --- |
| Main admin - IST formatting | Pass | `node --test web/tests/regression/admin-timezone.test.mjs`: reproduced 8 Dec 11:15 pm, corrected to 9 Dec 4:45 am. |
| Main admin - Dashboard / Create Event / Approvals | Pass (Chromium 1280px and 390px) | `admin UX audit: IST, dashboard shortcuts, pending-first approvals and create steps`; screenshot paths `web/test-results/admin-ux-dashboard-chromium-1280.png`, `admin-ux-dashboard-chromium-390.png`, `admin-ux-create-chromium-1280.png`, `admin-ux-create-chromium-390.png`. |
| Main admin - Events load recovery / draft edit | Pass (mocked browser) | `event fetch failure is actionable in default card view`; `event editor refuses incomplete details then preserves private location and optional host`. |
| Main admin - all-section navigation and retry | Pass (mocked browser, all 13 sections) | `all admin sections open, failed reads recover and landing guide is reachable`. |
| Main admin - seat capacity and payment filters | Pass (mocked browser) | `admin UX audit: seat capacity and payment filters use isolated server facts`. |
| Main admin - local typecheck / static build | Pass | `npm run typecheck`; `NEXT_PUBLIC_BASE_PATH='' npm run build`. |
| Existing unit tests | Pass (5/5) | `npm run test:unit`. |
| iPhone Safari (WebKit) | Not tested | Browser launch blocked by missing libgtk-4-1 and libgraphene-1.0-0. |
| Host submits proposal; admin receives and approves | Not tested on live | No host account supplied, no live mutations authorized; would notify other admin. |
| Main admin assigns host; host sees event | Not tested on live | No live mutation or notification authorization. |
| Member requests seat; host/admin approve; member notified | Not tested on live | No member account or notification authorization. |
| Event date edits, activation, cancellation and deletion lifecycle | Not tested on live | No live change/deployment authorized. |
| Payments/refunds, chat moderation, door scanner | Not tested on live | Production financial/moderation/check-in actions excluded. |
| Sub-admin role navigation and permission checks | Not tested in this change | No role-switching live. |
| Production deployment | Not performed | User requested no deployment; deploy workflow only triggers on main push or explicit dispatch. |

Reproduce selected browser checks with the production-path build and the repository's isolated audit runner: `NEXT_PUBLIC_BASE_PATH='' npm run build`, then `CHROMIUM_MODULE=<local chromium module> PROFILE_FILTER='admin UX audit|all admin sections open|event fetch failure|event editor refuses' node tests/audit/admin-desk-regression.cjs` from `web/`. The audit fixture mocks the admin MFA status only within the isolated browser harness. Actual admin security and database protections remain unchanged.

## SEO for minglos.in (2026-12-09)
Share image `web/public/og.png` (1200x630), canonical + share tags per page (`web/src/lib/seo.ts`), real PNG favicon, home title with live cities, `/saved/` noindex, hidden home H1 sentence, H1 in the `/events/` and `/past/` loading state, game pages in the sitemap, own tab title on event, host and game pages (fixed description per page type) and Google Event data on event pages (`web/src/lib/useSeoHead.ts`). Event data carries area and city only, never the exact address.

| Check | Result | Evidence |
|---|---|---|
| Built HTML: title, canonical, og:title/url/image/site_name, twitter card, favicon, H1 on home, events, games, past, host, saved, event, host-profile | Pass | temp script reading `web/out/*.html` after `npm run build` |
| Sitemap: 10 pages + 23 game pages | Pass | same script, `out/sitemap.xml` |
| Home H1 starts with the hidden sentence, not visible, design unchanged (Pixel 7, desktop) | Pass | Playwright (Edge) on localhost, phone screenshot |
| Event page: own title, own description (not the home one), Event JSON-LD with dates, area + city, INR offer, sold out from the live seat count (phone, desktop) | Pass | Playwright on localhost, future event `x983` |
| Host page title "Name · Host in City · minglos" (phone, desktop) | Pass | Playwright, host 131 |
| Game page title "Two Truths & a Lie · Games · minglos" (phone, desktop) | Pass | Playwright (was failing before: Next overwrote it) |
| Leaving the page removes its title and Event data | Pass | Playwright |
| In-app link from an event, host and game page to /games/: exactly one title and one description, both the new page's (reviewer found a stale title + duplicate description; fixed) | Pass | Playwright on the static build |
| Console errors | Pass (3 runs), 1 one-off dev hydration warning not reproducible | Playwright |
| iPhone Safari (WebKit) | Not tested | WebKit not installed |
| WhatsApp/Instagram share preview on a real phone | Not tested | needs a real phone |
| Google Search Console: verify site, submit sitemap, Rich Results Test | Not tested | owner's Google account |

### Event pages and Google (2026-12-09)
Finding: Google's live Rich Results Test showed event pages blank (its own fetch limit: 4/29 scripts skipped, 9/27 on a game page), but the real crawler renders pages fully (crawled HTML of an indexed game page). Real gap: event URLs were "unknown to Google" (no sitemap, Explore links appear only after data loads).

| Check | Result | Evidence |
|---|---|---|
| Event page as Googlebot (live, new browser): title, H1, Event JSON-LD, visible | Pass | Playwright with Googlebot user agent |
| Page fade skipped on first load: static HTML opacity 1, content visible with JavaScript off (/, /about/, /events/) | Pass | Playwright on the static build |
| Fade still runs on in-app navigation (phone, desktop), 0 console errors | Pass | Playwright, opacity sampled per frame |
| Event sitemap query with the public key: 42 events, same as Explore, QA TEST ONLY excluded | Pass | node fetch with the anon key |
| Event sitemap function deployed (from main 7e79954) and listed in robots.txt: 200, 42 event URLs, no QA, event links 200, POST refused | Pass | curl as Googlebot; robots.txt in the build |
| Search Console: sitemap resubmitted, indexing requested for home + 6 events (x965, x983, x1009, x1003, x998, x978) | Done | Search Console, main admin 2 account with owner's "akash is informed" |

## Attendance reminder pilot

Run the isolated PostgreSQL regression from the repository root:

```sh
PGLITE_MODULE=/path/to/@electric-sql/pglite node web/tests/audit/attendance-reminder-regression.cjs
```

- [x] Guest: one bell-only reminder per event inside the three-hour window. Pending, cancelled, banned and already-reconfirmed bookings are excluded. An unanswered booking stays approved. Evidence: attendance database regression.
- [x] Guest: opens the reminder, marks it read and reaches Your Plans. Evidence: isolated Chromium pilot browser check at 390 px and 1366 px.
- [x] Assigned host: sees response counts and filters cancelled bookings. Checked-in and response states are separate. Evidence: attendance database regression and isolated Chromium pilot browser check at 390 px and 1366 px.
- [x] Admin: sees seat counts and the cancelled list. Cancelled bookings are absent from the check-in list. Evidence: isolated Chromium pilot browser check at 390 px and 1366 px.
- [x] Unrelated host, member and anonymous access are denied. Existing member bell read and dismiss permissions are covered with staged admin security in the fixture. Evidence: attendance database regression.
- [ ] After SQL approval and deployment: record the selected event refs, verify a scheduled production reminder reaches a real eligible member, and check both role views after a guest responds. Admin review is in Door check-in's existing yesterday, today and tomorrow window.
- [ ] iPhone Safari verification.

Deployment: the migration enrolls up to three eligible events once and retains that roster. If the staged admin-security preparation SQL is applied later outside timestamp order, include the pilot migration's `admin_notifications_mark_read` definition in that separately reviewed rollout, since preparation replaces that function. The pilot's separate recipient read policy persists.

## Account lifecycle and main-admin user directory (2026-12-09)

Feature branch only. Migration `20261209200000_account_lifecycle.sql` has NOT been applied to production. The existing main deployment remains untouched.

| Chain step | Role | Result | Evidence |
|---|---|---|---|
| Delete login then register again using its verified email; no automatic host access | Host / member | Pass | `account-lifecycle-db.mjs` reproduced old behaviour with `REPRODUCE_OLD=1`, passes with migration; `account-lifecycle-chain.mjs` actual schema |
| Existing completed-event and review references retained; open event unassigned without changing guest seat request | Host / guest | Pass | Both isolated database tests |
| New verified host invitation still links; unconfirmed email does not; duplicate waiting invite cannot restore revoked account | Member | Pass | Focused isolated SQL regression |
| Old Hosts Activate action cannot bypass reapproval; wrong or editable contact email denied; duplicate restore denied | Main admin / member | Pass | Focused isolated SQL regression |
| Directory with registered accounts lacking member profile, role filters, bounded pagination and verified email | Main admin | Pass | Focused isolated SQL regression |
| Direct directory and restore RPC access denied to unauthorised users, including anonymous and city admins | Member / city admin | Pass | Focused isolated SQL regression; migration-chain test |
| Restore with verified matching account, explicit reason and existing recent-verification gate; same host ID and audit entry | Main admin | Pass | Focused SQL and migration-chain test (MFA enforcement staged, not activated) |
| Directory UI, search, filter, restore, responsive width, failure/retry and non-admin navigation | Main admin / city admin / member | Pass | `admin-desk-regression.cjs`, isolated Chromium 1440, 390, 375 px; no uncaught page errors |
| Existing large admin history pagination and old approval notification | Main admin | Pass | Existing Chromium regressions at 320, 768, 1366 px |
| TypeScript and static production build | All | Pass | `npm run typecheck`, `NEXT_PUBLIC_BASE_PATH='' npm run build` |
| Existing unit suite | All | 13 pass, 1 fail | Existing `customer-discovery.spec.ts` reservation-price-label expectation differs from unchanged main; not changed in this feature |
| WebKit/iPhone Safari | All | Not tested | WebKit installed but environment lacks GTK4 and Graphene runtime libraries |
| Production Auth deletion, real guest notifications, real payment/refund, live permission changes | All | Not tested | Deployment hold; no real user data, messages or production database changes |

Reproduce with disposable PGlite and Chromium:

```sh
cd web
PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/audit/account-lifecycle-db.mjs
node tests/db/account-lifecycle-chain.mjs /path/to/pglite/dist/index.js
NEXT_PUBLIC_BASE_PATH='' npm run build
PROFILE_FILTER='user directory|large admin history paging' CHROMIUM_MODULE=/path/to/chromium/build/index.js node tests/audit/admin-desk-regression.cjs
```

The chain applies 100 SQL migrations with inert Supabase service stubs and synthetic identities; deliberate MFA enforcement activation is skipped. The browser uses isolated response fixtures rather than real Supabase Auth/network requests. Set `USER_SCREENSHOTS` to an existing directory to capture test screenshots.

Release notes: review and apply the new DB migration after approval before publishing the frontend. Host profiles already unlinked before this migration cannot reliably be distinguished from unused first-time invitations, and previously re-linked active accounts are not retroactively revoked. Review those separately; do not automatically change real user roles. Future deletion detaches open assignments for replacement but never reassigns them automatically. Historical rows remain intact; normal cascading account-data deletion remains the existing policy. Do not roll back the reapproval guard by restoring the old automatic linking behaviour.

## Approved mobile UX and aggregate site analytics (2026-12-13 IST)

| Check | Result |
|---|---|
| TypeScript, static export, existing and new unit tests | Pass (57 unit tests) |
| Equal city card bounds, full Ahmedabad/Gandhinagar name, search and selection | Pass in isolated Chromium, 320/390/430/1280px |
| Booking tracker free, unpaid and pending states; no horizontal overflow | Pass in isolated Chromium at 320/390/1366px |
| Pending/cancelled/refunded pass denial, community interest settings and filters | Pass in isolated Chromium |
| Profile premium, member card, valid/invalid profile edits, save, photo, auth and fallback | Focused scenarios passed; legacy city-refresh expectation conflicts with current manual browsing-city persistence (unit-tested existing behaviour). |
| Existing extended booking-browser suite | Legacy homepage fixture expects 4 photos but gets 3; reproduced in unchanged baseline. Targeted new tracker scenarios pass. |
| WebKit | Browser downloaded, but GTK4/Graphene system libraries absent and environment cannot install them as root. Actual iPhone engine unverified. |
| Responsive assets | Build generated smaller files for eligible static photographs; 565 originals total ~69,474 KB vs ~22,530 KB smallest available versions. Selected 480px cover examples 67–69% smaller. Originals preserved; this is not a measured whole-page speedup. |
| Analytics SQL | Isolated PGlite allowlist, no anonymous read, admin summary and bounded counters passed. Exact SQL approved and applied in live Supabase; table and anonymous grants verified, zero rows before activation. |

Run `npm run test:unit`, `CHROMIUM_MODULE=/path/to/chromium/build/index.js node tests/audit/premium-city-regression.cjs`, `PROFILE_FILTER='Booking journey tracker|pending, cancelled and refunded' CHROMIUM_MODULE=/path/to/chromium/build/index.js node tests/audit/booking-regression.cjs`, and `PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/audit/site-analytics-db.mjs`. Test the collector from a build with NEXT_PUBLIC_SITE_ANALYTICS_ENABLED=true using `tests/audit/site-analytics-browser.cjs`.

Analytics counts page visits, initial-load LCP and sampled worst interaction duration (not unique users or formal INP). No member identifier, URL parameters or event ID in payload. Admin/host/login/private-pass routes excluded, DNT/GPC honored, no external tracking vendor. Roll back the collector by setting the deploy build flag false; leave aggregate data intact. No live booking, payment, venue, event details, email or WhatsApp configuration changes.

## Analytics and device-notification regression follow-up (2026-12-19 IST)

- [x] GA4 public city/category landing attribution and fresh-account signup deduplication across tabs: `tests/unit/ga4.spec.ts`; isolated desktop and Pixel Chromium. No account ID or raw private path sent. Deduplication is not cross-device.
- [x] Booking request, cancellation and re-request, waitlist, and pass denial: 9 isolated browser scenarios in `tests/audit/booking-regression.cjs`.
- [x] iOS browser setup guidance is present in both Profile and Notifications, no premature permission prompt, and the installed-app enable path works: `tests/audit/notifications-regression.cjs`, simulated iPhone at 320px. All 18 notification scenarios passed. Optional `NOTIFICATION_SHOTS` output captures the two screens.
- [x] Local game single-confirmation exit preserves round state: `tests/audit/games-regression.cjs`; six focused scenarios passed, including mock online Santa.
- [x] 22 online room games and concurrent matching, private room access, membership-filtered realtime and host recovery: `tests/audit/online-game-rooms.mjs`, disposable PostgreSQL with six synthetic identities; all 22 games also passed a host/guest browser round at 390px and 320px, including invite, draft preservation, rejoin, chat and shared result.
- [x] Admin seat review: verified-host and venue guard, single approval on double-click, request error recovery, waitlist retention, stale cancellation/party-size prevention and door-list refresh: seven focused isolated checks in `tests/audit/admin-desk-regression.cjs`.
- [x] TypeScript and all 119 unit tests; production static build and search export audit (144 sitemap entries and previews).
- [ ] Real phone / Safari WebKit notification delivery, Google login, live attendance QR, and multiple independent real phones joining a live room.
- [ ] Live paid checkout and provider webhook verification (isolated payment and webhook checks pass; provider activation still required).

All browser fixtures and the disposable PostgreSQL audit are isolated; no live users, payments, messages, or database records were created or modified.

## Device-specific notification permission and recovery (2026-12-19 IST)

- [x] Reproduced two failures on the prior export: a fresh device was suppressed by an account-wide dismissal; blocked permission had no actionable recovery in Profile.
- [x] `tests/audit/notifications-regression.cjs`: all 24 scenarios passed against the final production-mode local export in Chromium, with isolated API and push permission fixtures. Includes global opt-in on Profile, Explore and Games, 320px and 1366px, no backdrop blur, independent devices, previous subscriptions, native permission call, Block and recovery, Admin Bell, in-app inbox, failed subscription retry, account changes, and installed-iPhone path.
- [x] Reviewed rendered screenshots (`NOTIFICATION_SHOTS`: `notification-opt-in-320.png`, `notification-opt-in-desktop.png`, `notification-blocked.png`, `ios-profile-install.png`, `ios-inbox-install.png`); no horizontal overflow in small phone checks. Independent code review caught and resolved stale UID state and modal focus transfer.
- [x] 120 unit tests, TypeScript, production-mode static export and SEO export audit (144 canonical sitemap URLs) passed.
- [ ] Actual operating-system permission dialog and physical-device background push delivery, iOS Safari/WebKit and multi-phone delivery remain unverified. Browser permission and subscription responses were simulated; no permission bypass and no live user or notification writes were made.

The permission decision is now browser-local per signed-in account; existing local dismissals are respected. Native permission requires a user gesture, and a blocked permission must be manually changed in browser or device settings. No database migration needed.

## Compact past experiences (19 Dec 2026, staging-only)
- [x] Landing archive has one compact horizontal album rail, no grid toggle; city and album links work at 320, 393 and 1366px _(public)_ - local isolated Chromium `compact past albums` (3/3).
- [x] Storyboard, Photo Booth, Photo Diary are bounded, guest photos open in the full-size viewer with navigation and Escape; refresh retains the album _(public)_ - same 3 browser scenarios, screenshots `compact-past-{320,393,1366}.png` and `compact-album-{320,393,1366}.png`.
- [x] Uploaded captions remain visible; an attendee does not get edit controls and the authorized host check exposes caption/removal controls _(member/host)_ - isolated browser `compact past uploaded captions and host controls`, no database writes.
- [ ] Physical devices and real host photo upload/edit/delete, payments, booking/admin notifications: not part of this layout change; no live data touched.

## Production release candidate: host, reviews, and unique past photos (19 Dec 2026 IST)
- [x] TypeScript and local production-mode Next.js static build passed.
- [x] Isolated Chromium host regression: 6/6 — completed event summary and compact profile at 393/1280px, long profile content at 320/820px, including overflow checks.
- [x] Isolated Chromium memories/reviews regression: 5/5 — unique compact albums at 393/1366px, uploaded captions and host controls, compact real-review slider at 393/1366px.
- [x] Earlier staging CI WebKit passed six ordinary host dashboard/profile cases; its long-text check failed. The candidate corrects the long-text spacing and waits for layout stability; Chromium checks now pass. Final-candidate WebKit and physical devices have not been verified.
- [x] No live data writes or database migrations. Album images are deduplicated across groups. The December 13 event had no event-linked uploads in the inspected data; unrelated imagery is not assigned to that event.
- [ ] Production publish and live smoke verification are separate from these local candidate results.

## Landing host introductions (19 Dec 2026 IST)
- [x] Live public_hosts read confirmed empty bios for Shivang (142) and Akshita (191) and a nonempty Simran (189) bio. Event titles verify the short fallback text; no database writes.
- [x] Local production export and isolated Chromium `landing host introductions` at 320, 393, 1366px: 3/3 passed after reproducing the missing description. Verified text, own-bio precedence, equal card heights, and no card overflow. Screenshots: host-intros-{320,393,1366}.png.
- [ ] Physical devices and final WebKit not tested; authenticated booking and host flows not touched.

## Discover card viewport and artwork (19 Dec 2026 IST)
- [x] Root cause: image containment left blank side panels; a fixed 420px mobile minimum deck hid the swipe actions behind fixed navigation. The deck now sizes against the visual viewport, header and navigation; image cover fills the photo area and the rounded card contains its details.
- [x] Local Next.js static build/typecheck passed. Isolated Chromium layout checks: 8/8 at 320x568, 360x640, 393x667, 393x844, 430x740, 390x844, 1024x768, 1366x768. The loaded image fills both dimensions, all three action buttons have at least 44px height, voting note stays above navigation, and there is no horizontal overflow nor uncaught browser error. Screenshots: `discover-layout-{width}x{height}.png`.
- [x] Independent review checked sizing and unchanged vote logic; compact empty-state layout added. Mocked 320px interaction suite passed: flip, save/pass, swipe, undo, failed vote recovery, ranking and Create This.
- [ ] Physical iPhone Safari/Android devices, real account vote writes and host event creation not tested. No live database writes. Live publish and smoke are separate checks.
- [x] Follow-up: the 390px isolated interaction suite passed including malformed rankings, idea submission, city switch, and account isolation. On laptops the ranking now fits all five rows at 1024x768; the flip-card faces are separated by a minimal Z offset to restore pointer hits (isolated real mouse regression).
- [x] Updated production `tests/regression/navigation-discover-footer.test.cjs --browser` to require image cover and viewport-dependent sizing rather than the retired fixed oversized card; history restoration, image fallback, city footer and Chromium at 320x568, 390x844, 1440x900 passed.


### 2026-12-19 — Progressive page loading / performance
- Before: live Explore initially showed only the full-screen Loading Minglos overlay; a source regression failed against the root layout with PagePresentation, and the baseline static HTML included the blocking overlay.
- Remove the root presentation gate; retain each page's own loading/error and authentication guards. Disable automatic speculative Next Link prefetch in shared cards, home and desktop nav. Skip hidden-template RPC on public routes unless sample plans enabled; preserve management routes.
- Local Next static export succeeded. New regression passed on Chromium at 393×667 and 1366×768 across Explore, Discover, Login, Host, Saved and Admin (12 checks), with catalogue calls intentionally held pending. Desktop navigation remained visible; hidden-template RPC is absent on public routes and retained in admin/host. Navigation/Discover/footer regression and default-config checks passed. No real user data changed.
- Production export workflow runs the new browser regression before publishing to the custom domain. Local build used a synchronized subset of source and a /meetra path; production workflow verifies the complete root-path export. Physical phone timing and measured production speed gains are not yet verified.


### 2026-12-19 — Discover laptop zoom / resource optimization
- Fail-first on earlier export at 1280×650 CSS viewport: photo was 120 px, 2 hidden deck image elements. Final local Chromium export measured 228 px photo, visible voting controls (bottom 613 px), zero hidden deck image elements. 1024×600, 1366×768, 1600×850, 834×700, 393×667, 390×844, 320×568 also pass geometry checks. Browser screenshots `/tmp/minglos-discover-{width}-{height}.png`.
- Browser test verifies card image, no horizontal overflow, front/back, pass/undo, vote/undo, five ranking items at all eight sizes, plus real mouse/touch gesture checks on 1366 desktop and three mobile sizes (mocked API, no real votes or user data altered).
- Local catalogue image build: aggregate smallest available derivatives decreased from 12,185 KB to 8,211 KB for 861 source images; original sources unchanged. This is generated-resource size, not actual page transfer time. Legacy style bundle 374,446 to 347,580 bytes on local build, keep cascade order. QR library now imported only when login/door pass needs it, guard old QR requests. Reuse only exact-version CSS in service worker; API remains network-only. Coalesce concurrent private reads by client+user; preserve immediate own vote count refresh and poll external counts every 10 seconds instead of 5.
- Resource safeguard tests, existing navigation/footer browser regression, 12 progressive-load route browser checks, local TypeScript and export passed. Independent review addressed small laptop/tablet action positioning and asynchronous QR race; CI runs regressions against complete production export. Physical phone/WebKit timing, real account/QR/booking and notification chains NOT tested; no writes to live data. No claimed production elapsed-time measurement.


### 19 Dec 2026 - Faster global city selection and route first paint
- [x] `web/tests/regression/initial-interaction-speed.test.cjs`: before change failed on city selector waiting for both catalogue and images; after change passes. Production-style localhost export on Pixel Chromium 390px and desktop 1366px: both held catalogue and city covers, city dialog/search usable in 273ms/218ms including search interactions; covers load after release, Escape closes, no page errors. WebKit 390px/1366px passes the same checks. Merch cards visible without hydration. Guest host initial scripts do not contain host_my_events.
- [x] `web/tests/audit/admin-desk-regression.cjs` filtered host completed-events summary: 320/393/1280px pass with isolated backend fixtures, no live account mutations. Local typecheck and Next static export pass. Independent review completed; city retry and lazy dashboard failure recovery retained.
- [ ] Full live authenticated booking, payment, push and multi-role lifecycle not run: this release changes loading/UI only and does not create bookings or notify admins.
- Live route speed scan records browser navigation timings separately from connection establishment; actual-user field data unavailable because CrUX key is not configured. HTTP 429 on burst scan excluded from speed medians; retry scan runs with lower concurrency.

### Landing hero carousel event dates — 2026-12-19
- [x] Fail-first source check, then passing check and TypeScript typecheck. Removed previous, pause and next controls; recorded dates display in India time; unknown dates omitted. Photo lightbox, swipe, keyboard and automatic rotation retained; reduced motion and focus respected. Independent review applied.
- Deployment workflow runs Chromium regression at 320, 390 and 1366 px with isolated dated fixture data; no live records changed. Local browser download was unavailable (HTTP 403), so the browser gate runs in CI.

### Community chat pending follow-up — 19 Dec 2026 IST
- [x] Shared room feed test failed first on missing subscription helper and then passed: 20 cards share one RPC and timer, account/client isolation, revoked room visibility, rejected/malformed responses, background pause, overlapping poll suppression and cleanup. TypeScript passed. Independent review applied.
- Preserve chat reading position when loading older messages, keep message heights and long names within the viewport, and help the focused composer remain visible with the mobile keyboard. No membership, blocking, moderation or message API changes.
- Production browser gate runs mocked two-account chat delivery, history, report, read-only access and guest denial on Chromium and WebKit at 320/393/1366px. Screenshots captured by CI. No live messages or database changes; physical keyboard and actual devices are not verified.

### Performance and multiplayer follow-up (19 December 2026)
- Stable city predicate, deferred catalogue rendering, event-boundary clock, closed-picker work avoided, memoized footer, bounded preview derivatives. Existing progressive rendering, navigation, event date and image safeguards remain CI gates.
- Shared room reads serialized per session; stale responses invalidated when a player acts. Ready/rematch UI is capability-gated by the server room view. Legacy rooms continue using the original start/reopen actions.
- The new isolated Chromium/WebKit browser gate covers two user sessions, ready/unready, start, rematch, legacy backend, responsive layout, and errors. SQL activation is separate and not claimed by the fixture.

### BollyTech Bhilwara checkout candidate · 23 Dec 2026 IST

- [x] Disposable PostgreSQL lifecycle in `web/tests/audit/manual-seat-payment-db.mjs`: solo/table for 2/table for 4 reserve 1/2/4 seats, auto-approve registration and freeze ₹999/₹4,999/₹9,999. No proof before Pay Here, no payment report without a screenshot, no entry token before bank-credit verification, and no QR access to someone else's booking.
- [x] The same database test verifies matched amount, private screenshot review, one bank reference per transaction, verification after the booking cutoff, the door scanner admitting the correct party size, invite-only email checks and the approval email queue. Production email delivery was outside this run.
- [x] Static export and TypeScript checks. Browser tests cover guest booking through screenshot and QR display at 320, 390 and 1366px in Chromium and WebKit. The admin browser tests cover screenshot review, matching bank credit and sending the correct amount for all three passes. The draft editor test covers saving Invite only and normalizing duplicate invite emails.
- [ ] WebKit repeated-run console check: all three booking assertions passed, but the combined run intermittently logged an access-control error for the local event route. The isolated four-person run passed with no page errors. Recheck the final build on a physical iPhone before production.
- [x] The supplied host QR decodes to the same payment destination before and after browser image processing in Chromium and WebKit. The QR accepts a guest-entered amount. The supplied image is kept outside the repository.
- [ ] Deploy the migration, site and payment-instruction email copy after owner review. Provision the host's payment QR in the main admin's BollyTech event editor.
- [ ] Live UPI debit and credit, real email delivery, physical iPhone or Android devices and real door check-in have not been tested. No live bookings, transfers or notifications were created.


### BollyTech 26 December 2026: seat hold, receipt screening and cancellation
Owner requested manual QA and asked that the assistant not run tests or create test bookings.
All items below are pending, not verified.

- [ ] iPhone Safari, Android Chrome and desktop: join with Solo (₹999), Table for 2 (₹4,999), and Table for 4 (₹9,999); held-seat card shows correct total and party size.
- [ ] Open Pay Here, check the host QR, select various unrelated/failed/pending/wrong-amount receipts, confirm the I Have Paid button stays locked. Check a genuine readable successful receipt, the displayed compressed size and submit. No funds should be moved solely for a QA exercise.
- [ ] Verify a submitted screenshot arrives in the admin queue; compare actual incoming credit and reference. Payment remains under review until the authorized admin verifies; verified active booking unlocks the entry QR.
- [ ] Cancel before opening QR, after opening QR, after submitting a genuine receipt, and after verified payment. Check confirmation, available capacity and invalidated old QR. No transfer is generated by cancellation itself.
- [ ] Admin Refund review queue: inspect old booking independently; verify actual received credit, arrange eligible refund, then record the actual outgoing reference; or close review if no credit is found. The 24h target is displayed for BollyTech only.
- [ ] Rejoin after cancellation with a new ID and separate payment; prior refund remains in history. Cancel and rejoin once more. The next rejoin is blocked (two rejoins total). Check other events retain the existing policy.
- [ ] Refresh, back, rapid taps, sign-out / sign-in, and old browser tabs: no duplicate active seats, no extra rejoin, no duplicate reference settlement.
- [ ] Confirm host/admin live guest list and door scan only recognize the current verified booking; review cancellation notification and any customer email text.

### Booking eligibility — owner QA checklist (24 Dec 2026 IST)
- [ ] Existing BollyTech pending/waitlisted/approved/attended requests retain their records and current status.
- [ ] Previously declined or cancelled BollyTech requests count toward the three-attempt limit. They remain in History; rejoining creates a separate ID; one open request at a time, two rejoins maximum (mixed declined/cancelled included).
- [ ] The old declined request in Admin Seat Requests cannot be approved again; existing refunds remain visible. Review any unresolved historical payments separately.
- [ ] Main admin and city/sub-admin cannot start or reopen a guest booking for any event (including with an MFA-locked session or direct API call); regular members can still join. Existing admin bookings remain unchanged for review, and admins may still manage other guests.
- [ ] Event, Your Plans and ticket screens prefer the new active booking; closed record cannot produce a valid entry pass.
- [ ] Owner manual QA only; no live booking, payment, cancellation or email test was initiated by the assistant.

### Assigned host and new BollyTech payment hold (24 Dec 2026)
- [ ] Assigned host/co-host cannot create or reopen a guest booking on their event; can still manage the event and book another as a guest. Existing bookings unaffected.
- [ ] A new unopened BollyTech unpaid hold expires after 60 minutes or cutoff, whichever comes first. Cancellation stays in history and counts toward the rejoin cap.
- [ ] QR opened, proof submitted, actual payment / legacy gateway record: never auto-release; check races between first QR open and expiry, and after cutoff. Admin can reconcile possible payment.
- [ ] Existing holds and paid bookings unchanged; other events retain their prior policy.
- [ ] Customer payment summary and history omit hash-prefixed booking numbers. No manual QA performed by assistant.

### Premium essential email policy (24 Dec 2026)
- [ ] All existing booking, reminder and role emails render HTML, with accessible text fallback; no customer booking numbers in template copy.
- [ ] Instant acceptance sends only the current approval/payment email. Manual requests and waitlist changes don't repeatedly email. Confirmed guests receive only the 24-hour reminder.
- [ ] New BollyTech unpaid seat with no proof gets one reminder around 30 minutes after approval; no reminder after proof, payment, cancellation or cutoff. Do not pay twice.
- [ ] Verified screenshot submission, actionable unmatched payment, confirmation, actual refund recorded and material event updates generate the correct mail; superseded jobs are skipped.
- [ ] Review exact SQL and deploy updated Edge Functions before migration; confirm authorized Gmail relay renders HTML (no real sends or manual tests run by assistant).

## BollyTech complimentary creator invitation (not yet verified)
- [ ] Shared QR scans to the canonical event URL; invitation query survives login and contact setup (iPhone, Android, desktop).
- [ ] Valid invitation shows ₹0 solo only; expired, invalid, paused, full and already-used invites cannot claim.
- [ ] Concurrent claims cannot exceed 50 lifetime unique claims or event capacity; admin/assigned host and duplicate active booking blocked.
- [ ] Successful claim is confirmed without payment intent, proof, refund or payment reminder; Your Plans, door pass and host scan agree.
- [ ] Cancellation invalidates pass without refund; paid booking flow remains unchanged.
- [ ] Admin can view count and pause; download real branded PNG and QR, decode both and open link.
- [ ] Build/typecheck, independent reviewer, local and deployed browsers. Execution environment unavailable; no production migration or activation verified.

### Complimentary invitation release verification
- [x] `web/tests/audit/creator-invitation-db.mjs`: isolated PostgreSQL fixture validates enabled/disabled campaign, one solo claim per account, 50 lifetime maximum, waitlist, idempotency, forbidden direct write, cancellation, door eligibility, admin and assigned-host access. The fixture uses a simplified approval trigger; full production roles and physical scanner are not tested by it.
- [ ] Creator invitation mobile and desktop browser scenarios (see booking-regression.cjs).


### BollyTech responsive hero and venue pin (24 Dec 2026)
- [x] Existing live phone layout reproduced failing full-width poster check before the change, using the read-only `web/tests/audit/bollytech-responsive-regression.cjs` browser audit.
- [x] Independent source review against current main: paid and creator claim/approval handlers unchanged; coordinate map preview does not capture vertical scrolling.
- [ ] Browser audit at 320, 390, 768, 820 and 1366px in both public paid and invitation views: poster dimensions, phone edge alignment, wide booking baseline, no overflow, all three pass selections, creator solo/₹0 only, venue marker/tiles and exact Google Maps link. Run with `BASE_URL` and optional `BOLLYTECH_INVITE_TOKEN` (do not commit the token).
- [ ] Existing isolated paid and creator booking regression scenarios; the old square-poster assertion now checks the approved portrait and wide booking alignment.
- [ ] Actual iPhone Safari and production deployment visual check. Live payment, pass claims, approval, refund and check-in are intentionally not performed by this visual release.


## Audience and event analytics (2026-12-24)
- [x] Reproduced legacy issue by inspecting the old sessionStorage-only conversion counter: historical totals have no visitor identifier and can include team visits.
- [x] Browser collector regression (mocked storage/RPC): stable browser identity, 30-minute inactivity session, repeated navigation dedup, join click, bot and browser opt-out, recognized team device.
- [x] Isolated Postgres regression (PGlite): actual migration SQL with fixture schema and stubbed cron scheduler; role-checked report, anon ingest, idempotent hits, cross-city/source dedup, date filter, main/city/QA device exclusion including earlier anonymous hits and later logout, paid/refunded/creator counts.
- [x] Independent code review: corrected route reset, failed-write retry, session attribution fallback, immediate browser opt-out, signed-in performance collection and stale event filter.
- [ ] Production migration / cron schedule and live dashboard browser test (awaiting exact SQL approval).
- [ ] Real Android/iPhone/laptop live read-only test; do not submit bookings or send notifications.
- New audience counts start at deployment, not retroactively. Existing aggregate counters remain labeled legacy. Unknown logged-out test browsers need the opt-out URL before browsing. No real payment, changes to bookings, or real user data used in isolated tests.


## Landing-page simplification (30 Dec 2026, Akash, staging only)
- [x] Baseline regression failed for dates outside the seven-day window and missing Request-your-plan threshold: landing-carousel.spec.ts (3 failures before, all 5 tests pass after).
- [x] Only real selected-city non-ended events on day 0–6 appear; no idea/host fillers; chronological ordering, ten distinct-series cap preserved; city count includes dates outside this window, ignores QA/ended events, counts separate occurrences.
- [x] Local Chromium public-visitor checks in `web/scripts/ui-ux-audit.mjs --homepage-only`: 9 passed across 320, 390, 768 and 1366px. Removed shelves/tabs; 0, 1, 3, 4 city events; date limit; request section hidden on catalogue error; search/filter navigation; empty state; event detail/booking CTA link; arrows and touch; sticky header, original blue palette, logo, overflow and side rails. No target-check page exceptions or same-origin HTTP failures. Synthetic data and before/after screenshot evidence only.
- [x] Local TypeScript, full optimized staging static export, staging search-export audit and unit suite (130 passed, 1 skipped); source-only city-carousel-date regression.
- [x] [Normal staging release 52695985258](https://github.com/shubhamdangii/meetra-staging/actions/runs/52695985258): build, isolated 15 booking/QR browser scenarios, 9 Chromium homepage checks and 5 WebKit homepage checks passed; deploy passed. Published `ui-version.txt` equals f4eabf714ff542015a741152f1316d4cba049f1a. Live unauthenticated city switch: Jaipur (0 upcoming) shows empty next-seven-day state and Request your plan, Ahmedabad/Gandhinagar (13 upcoming) shows real dated event cards and hides Request your plan. Removed shelves/chips absent; no live booking/request submission.
- [ ] Separate `post-deploy-audit` role verification still running at publication check; the earlier four-role login timeouts remain unresolved. Local `carousel-idle.test.cjs` fails on the unchanged baseline and candidate with an undefined `layout.fan` fixture; `phase-clock-performance.test.cjs` passes. Full separate city-photo browser suite not run.
- [ ] Physical iPhone, Android and desktop visual sign-off; full authenticated role journeys and actual request submission untested (existing staging login timeouts; no writes or notifications authorized for this UI-only regression).
- [ ] Separate reviewer subagent; source self-review and targeted regressions performed.

## Clean landing and day-wise seven-day schedule (30 Dec 2026, Akash, staging only)
- [x] Reproduced missing schedule in baseline 390px exported UI; same new regression passed on candidate. No legacy More from Minglos / swap hero mount or separate Next weekend shelf.
- [x] Unit: all unique real non-ended occurrences in day offsets 0–6, same-title repeats, sorted date/time, exclude QA-only/ended/day 7, no cap for weekly list; original carousel series cap and city-wide request threshold intact.
- [x] TypeScript; full optimized static staging export and search-export audit with synthetic backend; 131 passed, 1 existing skipped. Initial local Turbopack symlink issue fixed by copying dependencies into candidate checkout; no project configuration change.
- [x] Chromium: 14 homepage checks at 320/390/768/1366, including schedule headings and date order, real links including Explore all dates, image loading, booking price/metadata/public mocked seat counts, Table and scroll popup 7-day range, catalogue failure, request threshold, selected city, search/filter routing, sticky header, carousel and overflow. Screenshots before/after reviewed. Separate synthetic signed-in/guest Familiar Faces relocation regression passed in booking-regression.cjs; no live account data or writes.
- [x] Independent reviewer examined changes; team decision retained blue landing without former hero. Added popup regression and positive Table checks. Theme/photo admin settings and selected trending game remain stored but old public presentation retired; future visual placement separate.
- [x] [Normal staging CI 52704702022](https://github.com/shubhamdangii/meetra-staging/actions/runs/52704702022): exact source 24d7487ef4bac20d096f7d5351ea8418c3ffb0a4; build, 15/15 isolated booking/QR, 14/14 Chromium homepage, 10/10 WebKit landing and deploy passed. Public ui-version.txt exact match. Live Ahmedabad/Gandhinagar (13 total upcoming, 12 in the seven-day window across five nonempty day groups, including existing staging audit fixtures) hides Request your plan; Bhilwara (0 upcoming) shows it. Old embed/hero absent; Explore all events routes correctly; no horizontal overflow. Design/Design 1 and attendee preview files byte-identical. Existing staging audit fixture records not modified. Separate four-role job still running. Extra local synthetic paid ₹499 example and actual details navigation passed.
- [ ] Physical-device sign-off, actual four-role auth lifecycle (previous timeouts), old public hero-specific standalone audits (intentionally retired mount) and genuine plan requests/notifications/payments (not authorized; no real writes).


- [x] Separate [four-role audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/52704702022/job/163115174874) result reviewed: 13 PASS, 7 FAIL, 6 BLOCKED. Rolled-back DB checks and fixture cleanup passed, as did 10 public non-homepage parity checks. Four browser logins timed out, dependent browser fixture check failed, and the approved homepage differs from production typography/color at both sizes. Authenticated journeys remain unverified; no auth or account changes performed. Next step: approved sanitized staging-only audit diagnostics, not a production login change.

### 30 Dec 2026 - Shubham, approved template cover replacement (staging only)
- [x] Before change, updated Discover picker test reproduced 3 choices instead of 2.
- [x] 75 template directories, exactly 150 WebPs; all 600×800, <20,000 bytes; 146 approved files installed, 210 obsolete variant assets removed. Existing four Bowling/Techies covers preserved.
- [x] Unit suite 133 pass / 1 skipped; template pair, Run Club selection, retired URL fallback and other image preservation covered in discover-catalog.spec.ts. Gift sports fixtures 9 pass; TypeScript passes.
- [ ] Normal staging build/browser gates and deployed public asset verification pending.
- [ ] Real signed-in host/admin chain not tested; no account, notification, booking, or live data changes authorized. Prior four-role audit login limitation remains.

- [x] Follow-up isolated admin browser checks: all paginated template cards (including shared city-specific types) show their current image choices, Candle Making cover selection and mock save/submit passed, Boards & Chai edit/save passed, mobile+desktop custom upload passed. Test-only correction in d6e8e96c40d9e0435061f81770ba8a78d05c8fb0; no shipped product changes.
- [x] GitHub release 52709578340 staging build and isolated browser payment/QR gate passed; landing gate and public publication verification pending at this update.

- [x] Release 52709578340 build, browser and landing gates and deploy succeeded; public revision exactly 0ce824f29c6093b32cc916fc7297a5254bd19e2b; 360/360 public original URLs verified (150 exact SHA-256/200, 210 removed/404); 15/15 sampled mobile variants status correct; public homepage browser 41 loaded images and zero completed broken images. Four poster HTTP payloads 578,378 → 76,958 bytes; browser full page speed not benchmarked. Separate post-deployment role audit still in progress.


## 30 Dec 2026 — Akash, isolated staging login diagnostics (no deployment)
- [x] [Source e9618e3ea415b2ddd39fea6840d5a41802f683aa](https://github.com/shubhamdangii/meetra/commit/e9618e3ea415b2ddd39fea6840d5a41802f683aa) only three test/audit scripts. Syntax checks; local three mocked/classifier tests passed; local Chromium absent due to workspace cleanup. CI real browser synthetic diagnostic suite **8/8** passed, including redaction and network scenarios.
- [x] [Diagnostic-only CI run 52713266778](https://github.com/shubhamdangii/meetra-staging/actions/runs/52713266778), separate approved hosting branch, no deploy. Existing four-account isolation guard read-only; each synthetic role sent one staging auth request, got HTTP 400 invalid_credentials, form error matched, no session, zero network and JS errors. Run correctly exits failure (4 FAIL). Confirms credential rejection, not a verified UI bug. Hosting main workflow unchanged; no account/password/secret/app data changes. Do not claim authenticated tests pass.
- [ ] Securely synchronize four isolated test account credentials and matching staging CI secret only after explicit approval. Repeat login-only, then authorized full isolated role audit; no normal staging/production redeploy for credentials-only work. Existing intentional homepage parity check and physical test sign-off remain open.

### 30 December 2026 — Shubham game cover replacement (normal staging)
- [x] Before: two generator regression checks fail (SVG regeneration and missing WebP fallback).
- [x] After: both isolated `node --test tests/game-covers.test.mjs` checks pass; 28 exact approved WebPs and no SVGs, 84 responsive thumbnails all <20,000 bytes. Full mobile image generation passed; game-only manifest entries retained. Independent review passed.
- [x] TypeScript check passed; 133 unit tests passed, 1 skipped.
- [ ] Normal staging CI gates, published source revision, original/thumbnail bytes, retired SVG URL deletion and real browser smoke/performance checks pending.
- [ ] Real signed-in roles, payments, game multiplayer and booking mutations not performed in this image-only scope.

### 30 December 2026 — Shubham game covers post-deployment evidence
- [x] Normal staging release [52714111843](https://github.com/shubhamdangii/meetra-staging/actions/runs/52714111843): build, browser regression, landing regression and deploy passed; published source exact `6433fb922171c1deea7af7fce382cc4195ad71f5`.
- [x] 135/135 public asset URL checks: 28 originals and 84 thumbnails HTTP 200, SHA-256 and dimensions verified, all <20,000 bytes; 23 retired SVGs HTTP 404.
- [x] Browser smoke: 28/28 game covers loaded, zero broken; Housie detail images and back navigation passed. Catalog and Mafia detail HTTP 200.
- [x] Six same-path public image payloads reduced from 527,188 to 102,854 bytes (80.49%); single HTTP page requests did not show a speed improvement, and no controlled full page-load benchmark was performed.
- [ ] Separate post-deployment role audit is outside this image-only smoke scope; no real signed-in or multiplayer checks claimed.


## 30 Dec 2026 — Akash, approved QA credential synchronization and role retest
- [x] [Source 0f1be171166f29891ffe18e41a49edde4ba0fcce](https://github.com/shubhamdangii/meetra/commit/0f1be171166f29891ffe18e41a49edde4ba0fcce): six isolated credential guard/rollback tests pass, plus 8/8 synthetic browser diagnostics. [Run 52714812190](https://github.com/shubhamdangii/meetra-staging/actions/runs/52714812190) verifies all four mismatches, synchronized all four exact synthetic account hashes only, existing CI secret retained, identity/MFA counts unchanged. Four browser logins HTTP 200, session and profile lookup passed. No production, deployment, product UI, or app/schema changes. One-time credential reset removed from isolated runner after successful repair.
- [x] Full audit first run 53 PASS, 3 FAIL, 2 BLOCKED. Corrected test-only deferred plan and venue transaction in 3751a144e0229d824dc8b5402e12e915521c5035; [repeat 52715368715](https://github.com/shubhamdangii/meetra-staging/actions/runs/52715368715) fixture setup/cleanup now passes and login remains 4/4. Role access 4/4 and all 28 signed-in page checks pass, rolled-back DB booking and game checks, 10 non-homepage parity pass. No credential change in repeat. Full repeat 53 PASS, 11 FAIL, 2 BLOCKED.
- [ ] Browser booking chain first missing visible #ice field on synthetic event; dependent host/admin approval, confirmed plan, cancel/rebook and in-app notification assertions failed. Diagnose first visible event state and exact catalogue/availability, then rerun. This is not yet evidence of product booking defect. 390px homepage spacing second run detached element (prior pass), remaining three sizes pass; two known intentional homepage parity differences. MFA and external integration delivery remain deliberately untested; physical device review pending. No deployment requested.

### 30 Dec 2026 - Shubham approved UI staging integration

- [x] Isolated staging source 81be5ccf5cf8428215f88324ed6bdddaceec9b32, [CI run 52741022395](https://github.com/shubhamdangii/meetra-staging/actions/runs/52741022395): 133 unit tests, TypeScript, 176 routes staging build and search audit; all passed.
- [x] Chromium and WebKit at 320/390/768/1366px: 28/28 responsive homepage schedule, actual card links, city filtering, Explore list and save-control presence, seven-day threshold, broken-catalogue handling, home controls, dark blue gradient, animation and reduced-motion. Chromium native touch swipe tested; WebKit next/previous controls and mobile layout tested without unsupported CDP. Screenshot artifact in run, real CI screenshots reviewed from initial run, final visual polish re-tested. 15/15 isolated booking, cancellation, payment and QR regression scenarios passed (no real bank transfer).
- [ ] Physical phone or desktop device sign-off and full authenticated role booking-chain audit (Akash separate track; previously 53 PASS/11 FAIL/2 BLOCKED). No role chain claimed fixed by artwork/visual work.
- [x] Normal staging release [52742374989](https://github.com/shubhamdangii/meetra-staging/actions/runs/52742374989): build, 15/15 isolated booking/QR cases, 14 Chromium + 10 WebKit standard release browser checks, Pages deploy and exact published revision verified. Public ui-version.txt returns `81be5ccf5cf8428215f88324ed6bdddaceec9b32`. Live desktop browser observed split wordmark mid-animation, sapphire background, real staging chronological ticket schedule and successfully navigated to the Explore ticket list. Existing synthetic audit records visible; no cleanup or database change was made as part of this UI work. No production deployment authorized. About Us/event detail concept excluded.
- [ ] Separate post-deployment four-role audit [job 163241526606](https://github.com/shubhamdangii/meetra-staging/actions/runs/52742374989/job/163241526606) completed: 54 PASS, 10 FAIL, 2 BLOCKED. 4/4 logins, 4/4 role access, 28/28 signed-in page checks, rolled-back DB workflow, fixture cleanup, 10 non-homepage parity checks and spacing at all four widths passed. Eight known browser booking-chain/notification checks failed starting at missing visible #ice, and two intentional homepage typography/colour parity checks failed. External integrations and MFA remain blocked by design. Physical hardware tests remain pending.

### 30 Dec 2026 - Shubham footer improvement baseline
- [x] Reproduced user-reported charm in public staging: the original exported homepage HTML contains an image src with nimbu-mirchi.webp and an accessible button labelled Swing the lemon and chili charm; new absence assertion fails before fix. Browser screenshot and user screenshot confirm the overly wide charm lane and narrow link groups.
- [x] New footer + reference event ticket combined candidate `c293cc391c79a298b09b7421330c82237e8fd5dc`, [CI 52746023268](https://github.com/shubhamdangii/meetra-staging/actions/runs/52746023268): 133 units, TypeScript, 176-route staging export, 15/15 isolated booking/payment/QR, 38/38 browser UI assertions (Chromium/WebKit). 10 footer checks cover homepage and shared footer at 320/390/768/1024/1366, no ornament DOM, text fit, links, headings, logo, back-to-top. 8 schedule/Explore checks cover 320/390/768/1366, one full-width row, image/text/date ordering and exact calendar-date values, dotted geometry, existing event link and save button, status and city selection. 20 previous landing/control tests passed. Screenshot artifact 18239602169 visually reviewed. First footer-only attempt 52744436526 failed 320/1024 font override; fixed and retry 52745304335 passed. Baseline prior card lacked dedicated date stub; new regression asserts it. All real external payments/notifications intentionally untested; physical phones and iPads not tested.
- [x] [Normal staging release 52747344654](https://github.com/shubhamdangii/meetra-staging/actions/runs/52747344654): build and 15/15 isolated booking/QR passed; initial UI check stopped publication on a single WebKit 768px ResizeObserver warning. Exact revision retried unchanged (no assertion suppression), 34/34 normal UI release checks passed, deploy succeeded and GitHub HTTPS exact public ui-version.txt verified `c293cc391c79a298b09b7421330c82237e8fd5dc`. No production changes authorized.
- [ ] Separate live visual browser check could not run because the interactive environment disconnected/offline after verified deployment; exact published artifact screenshot tests and public revision verified. Physical device testing not performed. Post-deployment role audit [163261332752](https://github.com/shubhamdangii/meetra-staging/actions/runs/52747344654/job/163261332752) completed 54 PASS/10 FAIL/2 BLOCKED, identical to the preceding UI release. 4/4 role browser login, 4/4 role access, all 28 authenticated page checks and all four public homepage spacing checks passed. Same eight dependent booking-chain/notification failures (missing visible #ice first), two intentional homepage parity differences, external integration/MFA blocked by design. Existing booking-chain diagnosis remains Akash's separate task.


### 30 Dec 2026 - Compact PC ticket UI, staging only
- [x] User-reported size reproduced at public staging Chrome 1363px: homepage 806x218 and Explore 1076x252. First regression run caught 197–214px Explore cards while mobile/tablet and home passed; fixed booking/action row; screenshot follow-up fixed photo inset and CTA arrow wrapping.
- [x] [Final isolated QA 52753598588](https://github.com/shubhamdangii/meetra-staging/actions/runs/52753598588), source `a6ca1b929bfc5234b9a186370430fcc1e803f265`: TypeScript, 133 unit tests, 176 static routes, 15/15 booking/payment-proof/QR (mocked), 44/44 Chromium/WebKit browser checks. 14 day-wise schedule/Explore checks include 320/390 mobile, 768/1024 touch, 1024/1366/1440 desktop. Assertions cover picture/text/date ordering, exact date, perforation, size, overflow, photo inset, single-line action, 44px save/booking buttons, links and city switching; screenshot artifact 18242885541 visually inspected. Independent review completed.
- [x] [Normal staging 52754554295](https://github.com/shubhamdangii/meetra-staging/actions/runs/52754554295): 40/40 release UI checks, 15/15 booking and QR, exact public version verified, separate preview and original QA assets retained. Public Chrome 1363x936 measured all 11 homepage tickets 120–140px and all eight Explore tickets 176–180px; zero horizontal overflow, 44px CTA, no site-origin console error (browser extension metadata errors unrelated).
- [ ] Separate post-release [role audit 163283086004](https://github.com/shubhamdangii/meetra-staging/actions/runs/52754554295/job/163283086004): 54 PASS/10 FAIL/2 BLOCKED unchanged. All 4 logins and role access, 28 role page checks, 4 homepage spacing checks, database rolled-back checks and cleanup passed. Eight pre-existing dependent booking-chain/notification failures starting missing visible #ice, plus two intentional homepage typography/color parity failures. External integration/MFA intentionally blocked, physical mobile/iPad hardware and real payment/notification delivery not tested. No production deployment; Akash code unaffected.

### 30 December 2026 • Merchandise retirement (Shubham)
- [x] New merchandise source retirement regressions initially failed before removal, 2/2 passed after removal and after reapplying to latest staging.
- [x] Reviewed archive ref and exact 140 original files; independent review found no blocking source issues; mobile More coverage strengthened.
- [ ] Latest candidate typecheck/unit tests, static export, normal staging deployment and browser verification pending.
- [ ] Real admin sign-in and full booking lifecycle not claimed by merchandise-only scope; no real account or customer-data writes.

- [x] Latest candidate d69db9f3d82e5ef7ecb0e64621e690c47ef39d4b: TypeScript passed; 133 unit tests passed/1 skipped; 2 merchandise retirement and 2 game asset tests passed. Remote Git tree matches exact local scoped candidate. Normal staging release [52764674301](https://github.com/shubhamdangii/meetra-staging/actions/runs/52764674301) queued/running; no deployed/browser success claim yet.

- [x] Local fixture production build 134 routes; search-export audit passed. 28 original game covers + 84 thumbnails retained; all retired merchandise route/image/share directories absent.
- [x] Normal staging release 52764674301: build, booking/payment/QR browser gate, Chromium/WebKit landing gate and deploy succeeded. Published ui-version verified exact d69db9f3d82e5ef7ecb0e64621e690c47ef39d4b. Browser homepage footer zero merchandise links; 182/182 old URLs HTTP 404, homepage/Games/Explore/admin shell HTTP 200 with no merchandise hrefs.
- [ ] Targeted local admin/browser cases could not launch (missing Chromium executable); no authenticated admin-specific verification claimed. Separate role audit pending; full real booking/payment lifecycle was not run for this task. No physical-device or controlled page-speed benchmark.


## 31 December 2026 - Shubham compact phone navigation (isolated candidate)

- Candidate: 71d5065f1fac903c75345402fabbc946a71d3141 on shubham/mobile-navigation-20261231; four approved paths only. No normal staging release. [Exact no-deploy QA](https://github.com/shubhamdangii/meetra-staging/actions/runs/52817031665) pending.
- [x] Baseline failing test reproduces the old visible spanning home nav at 390px; initial candidate detected an overlapping city tap target and 320px city wrapping. Fixed and retained assertions in ui-ux-audit.mjs.
- [x] Local fixture static export (134 routes), TypeScript, 133 unit tests / one skip.
- [x] Chromium real browser, reduced motion/touch 320/360/390/412/430: compact header, nonoverlapping 44px hit areas, real city selector, menu focus trap/Escape/backdrop, accessible final legal link, anchor and Explore/Your plans navigation, no horizontal overflow; 12/12 new checks including wider widths and three authenticated mock states. Screens inspected for 320 and 390 navigation, menu and priority. Former homepage plan controls 4/4 (320/390/768/1366). Wider header screenshots 768/1024 touch/1366/1440 pixel-identical to baseline.
- [x] Mock members with/without avatar and mocked team account: true priority 72%, account popup and original staff controls, no real account access. Local screenshot evidence mobile-nav/screens (workspace only). No website image assets modified.
- [ ] Safari WebKit and exact staging-build + isolated booking/payment/QR UI regression: pending hosted QA; local WebKit lacks system libraries. [ ] Real account/device/role lifecycle, live staging verification, combined mobile modernization integration, release approval: pending. No notification, bank transfer or actual data mutation performed; preserve Akash's separate QA chain. Keep image cleanup paused.

## 1 January 2027 - Staging WhatsApp signup/login

- [x] Direct OTP first-time signup, same existing verified identity, welcome without email, booking verified-email guard unchanged (source review and mock QA).
- [x] Login and profile 89s disabled / 90s enabled; remount/reload cannot bypass browser cooldown. Signed hook accepts either configured test number, refuses third number, invalid secrets and production; verified with synthetic fixtures only.
- [ ] Hosted native Auth send interval and live two-number delivery/verification; run normal staging gates before publication. No production steps or live customer-data changes.

- [x] Baseline regression [53098985311](https://github.com/shubhamdangii/meetra-staging/actions/runs/53098985311) failed expected create-user assertions in each engine. Green [53099134287](https://github.com/shubhamdangii/meetra-staging/actions/runs/53099134287): 7 hook, 133 unit (one skip), 12/12 OTP Chromium/WebKit browser checks. Staging-only signed Renflair v4 verified byte-for-byte; second recipient secret added. No production or booking rule changes. Native server interval not verified; real OTP login/signup pending.

## 1 January 2027 - Open Indian WhatsApp staging test mode

- [x] Red local test reproduced valid third number denied (403). Candidate 12/12 mocked hook tests passed; independent reviewer no blocking issue.
- [x] Staging-only PostgreSQL isolated RPC migration (hosted recorded 20270101063320) tested transactionally with service_role: 89s deny/90s allow, replay and malformed hash deny, 4th deny, rolling-hour expiry; anon/authenticated have no EXECUTE. Rolled back synthetic fixtures. Concurrent: 1/2 same-number and 3/5 distinct-number reservations; all synthetic attempts removed.
- [x] Prior frontend release [53099527335](https://github.com/shubhamdangii/meetra-staging/actions/runs/53099527335) published exact afd682afd397338a73ac40b8b2e49ce266c29c67: 260 browser UI checks, 15 booking/QR cases, normal deployment passed; separate post-deploy role audit failed (37 pass/6 fail/5 blocked, 3 QA role credentials and typography comparison). No unrelated credentials reset or production changes.
- [x] Staging Edge Function v6 active, exact reviewed source verified, open flag saved; unsigned live hook POST returns HTTP 401. Published login UI inspected.
- [ ] User-entered live OTP delivery/verification for both existing and first-time number. No paid send in automated fixtures.
