# Minglos project handoff

Read this first, then check the latest user request, applicable repository instructions, branch head and recent changes. This is the shared record across AI tools. The latest explicit user instruction takes priority.

## Resume here

- CONTINUE • Shubham's image track: modern or 90s-inspired 3D icons; no cute toy-like props, dark gradients, or tiny subjects. Electric blue and red fixed; remove hot pink, turquoise and terracotta. Proposed darker emerald/violet and dark sky replacement plus optional neon colours; awaiting final swatch approval before new generation or staging replacements.
- CONTINUE • Akash requested the next landing-only chunk: remove the legacy expandable “More from Minglos” homepage, avoid reintroducing earlier UI, and list real selected-city events chronologically by day for today through day six, with later dates reachable through Explore. Proposed exact scope below; implementation approval pending. Preserve Shubham's image-only work.

- CONTINUE • Shubham approved the first four published posters, requested the remaining 73 categories (146 posters) in reviewed batches, and rejected realistic guitar artwork, dark gradient, and oversized empty margins. Revised Acoustic Jam pair (watermelon 3D microphones, sunshine 3D bongo/tambourine) uses bold clean studio backgrounds, playful slightly realistic rounded 3D objects, approximately 10% smaller than original reference hero scale, and 600×800 WebP under 20 KB. Await review before replacing any staging covers; continue with 72 other categories only after confirming the style. Seven approved palette colours unchanged.
- CONTINUE • Shubham requested four temporary visual-review events on isolated normal staging. Jaipur Explore now shows all four approved covers on actual event cards, browser verified. Bookings closed, no host/payment/real venue; do not create more covers or touch production. Await visual review and instruction to remove these four staging-only records.
- CONTINUE • Shubham's first four lightweight template covers are published and byte-verified on [normal staging](https://shubhamdangii.github.io/meetra-staging/) at source 91ee0a94aec51e6f45c581c259e4592a3f43cfea. [Run 52698178315](https://github.com/shubhamdangii/meetra-staging/actions/runs/52698178315) build, browser regression, landing regression and deploy all passed. Post-deploy four-role audit was still running at verification. Await Shubham's visual review before generating further covers. Seven-colour future palette: electric blue, sunshine, watermelon, hot pink, violet, emerald, orange; no terracotta. No production, UI, functionality or database changes.
- COMPLETED • Akash’s approved landing-page simplification is published and publicly verified on normal staging at source revision f4eabf714ff542015a741152f1316d4cba049f1a. [Release run 52695985258](https://github.com/shubhamdangii/meetra-staging/actions/runs/52695985258) passed build, isolated booking/QR and Chromium/WebKit landing gates, and deploy. Akash/Shubham visual review, physical devices and separate authenticated audit remain open; no production approval.
- COMPLETED • Shubham’s approved title update is on normal staging. The browser tab and share titles start with “Minglos · Social Meetups”. Keep the middle dot with one space on either side.
- Source is [meetra staging branch](https://github.com/shubhamdangii/meetra/tree/staging). [Published UI revision](https://github.com/shubhamdangii/meetra/commit/f4eabf714ff542015a741152f1316d4cba049f1a) confirmed in [ui-version.txt](https://shubhamdangii.github.io/meetra-staging/ui-version.txt).
- Production and Design 1 remain unchanged. No database changes. Authenticated staging journeys remain unverified due to existing QA login timeouts. The audit also flags the intentional homepage font and color differences from production.

## How to maintain this file

Update this same file after every task and before pausing unfinished work. Keep one current resume point at the top. Add a dated entry with changes, tests, gaps, branch, commit, deployment owner, preview URL and review decision. Never include credentials, customer information or private test data.

- COMPLETED means the stated scope passed its acceptance checks. Record approval and production status separately.
- CONTINUE means work has started or is waiting for review. Say exactly where to resume and what is blocking progress.
- PENDING means work has not started or a check remains outstanding.

End each handoff with a status and a concrete next action. Check for concurrent edits before saving. Never overwrite another contributor's update.

## Working agreement

1. Inspect the relevant implementation and reproduce bugs first. Preserve unrelated UI and functionality. Reuse existing components and styles. Avoid extra dependencies and workflows.
2. Work mobile first. Use the original Minglos logo and the latest approved palette and references. The 30 December mobile reference supersedes the forest green homepage palette with light blue across device sizes, while its layout changes apply only to mobile. Use the reference for layout and interaction. Preview major redesigns before expanding scope. Ask before adding new features or database changes.
3. Test locally in a real browser at phone, tablet and desktop sizes. Check touch, keyboard, spacing, overflow, animation, console and network. Run relevant journeys, type checks, unit tests and production build. Add regression coverage for recurring bugs. Provide before and after screenshots for UI work.
4. Use synthetic data only. Never send real notifications or initiate real payments. Keep staging infrastructure isolated from production.
5. Confirm Akash or Shubham for each deployment. Use normal staging for review. Publish only explicitly approved and tested changes to production. Never infer production approval from staging approval.
6. Normal staging is hosted by [meetra-staging](https://github.com/shubhamdangii/meetra-staging). The existing staging-bollytech.yml workflow pins the tested source revision. Preserve the separate /design/ and /design1/ previews. Verify the published version and checks after each release. A successful deploy and a successful post-deployment audit are different results.

## Homepage roadmap

[Six screenshots and four motion references](https://github.com/shubhamdangii/minglos-ui-reference/tree/main/ayvro/01-homepage). Work one approved chunk at a time.

| Chunk | Scope | Status |
| --- | --- | --- |
| 01 | Green gradient, typography, colours, spacing and shadows | COMPLETED for staging preview, review pending |
| 02 | Original logo, city picker, login/profile and My plans | CONTINUE, authenticated staging checks pending |
| 03 | Floating navigation bar and active indicators | COMPLETED for staging preview, review pending |
| 04 | Background photos and motion | COMPLETED for staging preview, review pending |
| 05 | Main white container and responsive spacing | COMPLETED for staging preview, review pending |
| 06 | People and testimonials slider | COMPLETED for staging preview, review pending |
| 07 | Search, saved plans and filter entry point | COMPLETED for staging preview, review pending |
| 08 | Date and category navigation | COMPLETED: removed from opening carousel at Akash’s request; search/filter go to Events, published on normal staging, review pending |
| 09 | Fan carousel and motion | COMPLETED: real events in selected city, next seven days only; published on normal staging, review pending |
| 10 | Plan details, pagination and booking action | COMPLETED for staging preview, review pending |
| 11 | Request your plan | COMPLETED: visible for 0–3 real upcoming/live city events, hidden for 4+; published on normal staging, review pending |
| 12 | Recommended plans | COMPLETED for staging preview, review pending |
| 13 | Coming up | REMOVED at Akash’s request, along with First time? Start here; published on normal staging, review pending |
| 14 | Most wanted | COMPLETED for staging preview, review pending |
| 15 | City experiences | COMPLETED for staging preview, review pending |
| 16 | Footer | COMPLETED for staging preview, review pending |
| 17 | Navigation menu | COMPLETED for staging preview, review pending |
| 18 | All plans list | COMPLETED for staging preview, review pending |
| 19 | Table, People and filters | COMPLETED for staging preview, review pending |
| 20 | Logged-in homepage and final integration testing | CONTINUE, authenticated staging checks pending |

## Other modules and decisions

[Reference repository](https://github.com/shubhamdangii/minglos-ui-reference/tree/main/ayvro). The homepage is module 01. Redesign of the following modules is PENDING. This does not imply the existing features are absent.

02 Authentication, 03 Event and Booking, 04 Discover, 05 City Experience, 06 Profile and Settings, 07 My Plans, 08 Past Events, 09 City Activities, 10 Games and Rooms, 11 Blog and Guides, 12 Other Pages.

PENDING • Treat staging consolidation, production parity, database cleanup and production migration planning as separate work. No deletions are authorised by this record.

## Work log

### 29 December 2026 • Shubham • Homepage 01 and 02

- Previous preview 2fca03a introduced the search-first layout and carousel. The blue palette was rejected. Preserve existing booking logic and the original intro below discovery.
- 5fefbde changes web/src/app/landing-desktop.css and web/src/components/Chrome.tsx. Header regression checks are in web/scripts/ui-ux-audit.mjs. The desktop header groups My plans with account controls. Mobile keeps Your plans in the existing bottom bar.
- COMPLETED • Local production build with synthetic backend responses, type check and 131 passing unit tests with one skipped. Chromium checks at 320, 360, 390, 430, 768, 821, 1024 and 1366 px. Tested the city picker, menu, login link, sticky header and route transition. Profile menu checks used simulated sessions at 390 and 1366 px. Touch was emulated.
- COMPLETED • [Staging build, booking/QR tests and publish](https://github.com/shubhamdangii/meetra-staging/actions/runs/52529887756) passed. Verified deployed 5fefbde. Published Chromium checks passed at 390, 768 and 1366 px with synthetic API responses, no observed console or network errors. Design 1 HTML, JS and CSS are unchanged. The separate design preview retained its pinned revision.
- CONTINUE • [Role audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/52529887756/job/162523760292) failed after publication. Browser login timed out after 25 seconds for the synthetic admin, subadmin, host and user. This also happened on the [previous deployment](https://github.com/shubhamdangii/meetra-staging/actions/runs/52526385007). The cause is unverified. Do not claim authenticated staging journeys passed. If requested, inspect the staging test account setup and web/scripts/staging-four-role-audit.mjs before changing login code. Recheck the signed-in header after test access is restored.
- PENDING • Physical phone verification and user review. A previous local audit found an unrelated login-note assertion failing on the baseline. Do not change login without a request.

### 29 December 2026 • Shubham • Complete homepage

- Implemented the green background, white sheet, navigation, side photo and word carousels, People and Table, sticky search, filters, date and category tabs, plan fan, request choices, horizontal plan rows and footer.
- Existing hosts, games and introductory content remain under More from Minglos. Plan ideas are labelled when dates are unavailable. Hosted memories are shown without a popularity ranking.
- COMPLETED • Local type check, production build, search export audit and 131 unit tests passed, with one skipped. Chromium checked 320, 390, 768, 1024, 1366 and 1900 pixels using synthetic data. Verified popup dismissal restores scrolling.
- COMPLETED • [Staging build, isolated booking regression and deployment](https://github.com/shubhamdangii/meetra-staging/actions/runs/52580924683) passed. Published revision confirmed. Browser checks at 390, 768, 1366 and 1900 passed with no console or network errors reported. Separate design previews and QA assets matched previous versions.
- CONTINUE • Post-deploy audit failed because all four synthetic role logins timed out after 25 seconds. The cause remains unverified. Investigate staging test access before claiming authenticated journeys pass. External integrations remain disabled.
- PENDING • Shubham’s visual approval, physical device checks and authenticated staging verification. Production deployment requires explicit approval.

CONTINUE • Review the whole homepage with Shubham and address his feedback before starting another page.

### 29 December 2026 • Shubham • Homepage scrolling correction

- Screen recording showed a stationary rounded sheet edge and floating search below navigation. The previous sheet scrolled under the header with square clipped corners and a hardcoded search offset.
- COMPLETED • Updated homepage-only CSS and scroll alignment in Home.tsx. The rounded upper edge remains visible below the navigation, and the search stays 12px below the measured header height. The original green theme and existing routes remain.
- COMPLETED • Local production build, search export audit, type check and 131 unit tests passed (one skipped). Added browser regression assertions for rounded clipping, pinned search, and restoring the initial layout after scrolling back. Full homepage interaction checks passed at 320, 390, 768, 1024, 1366 and 1900px using synthetic data. Before and after screenshots saved.
- COMPLETED • [Normal staging workflow](https://github.com/shubhamdangii/meetra-staging/actions/runs/52584830204) build, booking regression and deployment passed. Published UI checked at 390, 768, 1366 and 1900px. No console or network errors reported in those scroll checks. Separate design preview and QA files unchanged.
- CONTINUE • Existing four-account staging login timeouts persist. Authenticated journeys remain unverified. PENDING • Shubham’s visual review and physical device testing.

CONTINUE • Review the corrected homepage before starting the next page.

### 30 December 2026 • Shubham • Homepage gradient and scroll polish

- Approved corrections based on cropped screen recording. User clarified that side floating cover images were already correct. Preserved their assets, layout and animation.
- COMPLETED • Reproduced the flat scrolled header and overlapping category labels at 260/320px scroll offsets. Used one viewport-aligned emerald gradient across header and background, stationary rounded panel edge, translucent navigation, narrower desktop search and lighter shadow. Category controls retain normal scrolling and temporarily hide only while physically crossing the search bar. Adjusted primary accents and centered fan card width. People prompts now show relevant existing activity artwork, and reviews use their own supplied event album when available.
- COMPLETED • Local production build, search export audit, type check, 131 unit tests passed (one skipped). Homepage interaction checks passed at 320, 390, 768, 1024, 1366 and 1900px using synthetic data. Added regression checks for gradient, panel edge, search position, category overlap and distinct People card covers. Before and after desktop/mobile screenshots saved.
- COMPLETED • [Normal staging workflow](https://github.com/shubhamdangii/meetra-staging/actions/runs/52589300292) build, isolated booking regression and deployment passed. Published revision confirmed. 24 scroll-position checks at 390, 768, 1366 and 1900px passed with no category overlap and no reported console/network errors. Separate design preview and QA files unchanged.
- CONTINUE • The existing four-account staging login audit still times out. Authenticated journeys remain unverified. PENDING • Shubham's visual review and physical device checks. No production deployment.

CONTINUE • Wait for Shubham’s visual review. Address only his feedback before proceeding to the next page.

### 30 December 2026 • Shubham • Restore original green gradient and unblock side carousels

- Reproduced the reported issue on the published normal staging site at 1366px and 1900px. The full-width sticky header was painting across the side gutters and intercepting photo interactions; the newest palette was emerald instead of the original branding.
- COMPLETED • Restored exact original gradient stops and original forest/leaf tokens from revision 0d1fd0f. The backdrop remains viewport-fixed. Restricted the sticky gradient backing to the central feed width and removed gutter pointer interception. Preserved all side photos, carousel positions, content, animation, navigation and search behavior. Changes are confined to homepage CSS and the existing UI smoke test.
- COMPLETED • Local optimized production build and TypeScript compilation, staging search export audit, 131 unit tests (one skipped), homepage regression checks at 320/390/768/1366px and interaction checks at 320/390/768/1024/1366/1900px. Added original gradient, transparent header and side photo hit-testing assertions while scrolling down and back up.
- COMPLETED • [Normal staging run](https://github.com/shubhamdangii/meetra-staging/actions/runs/52592669792) build, isolated browser/booking regression and deployment passed. Confirmed published source 40bcdabb1804e0536d21a7a2bdad62fe046d87ed. Real browser scroll checks at 390/768/1366/1900px (20 positions) passed, with both side rails unobstructed on desktop, no reported console/network errors, and before/after screenshots reviewed. Separate Design 1 and associated QA assets byte-identical.
- CONTINUE • The post-deploy authenticated audit still reports 25-second login timeouts for admin, subadmin, host and user. Role journeys and physical devices remain unverified. No production deployment, database changes, customer notifications or real payments.
- PENDING • Shubham's visual approval. Do not change the original green palette, side photo carousels or other homepage sections without a specific request.

CONTINUE • Review the normal staging homepage with Shubham before proceeding to another page.

### 30 December 2026 • Shubham • Eliminate seams at both homepage panel corners

- User supplied close-up screenshots of visible gradient boundaries and white fringes near both rounded corners. Reproduced and measured the gradient discontinuity at the sticky-header/sheet junction on published normal staging.
- COMPLETED • Removed the panel's outer shadow that created the vertical contrast discontinuity and extended the existing central mask 2px per side. Found additional one-pixel horizontal gaps at 125% display scaling and overlapped the adjoining masks vertically by 2px. The original green gradient, panel size, rounded shape, header controls, search, other homepage content and floating photo carousels are unchanged. Only homepage CSS and existing UI smoke test changed.
- COMPLETED • Local optimized production build, TypeScript compilation, search export audit, 131 unit tests passed (one skipped), homepage browser controls and new pixel-based seam checks passed at 320/390/768/1366px, including 125% at desktop. Six-width interaction checks passed; an initial 1900px carousel readiness timeout at five seconds passed on isolated retest with a 15-second timeout. Additional scroll checks passed at 1101/1280/1441/1537px at 125% scale.
- COMPLETED • [Normal staging workflow](https://github.com/shubhamdangii/meetra-staging/actions/runs/52596602396) build, isolated browser/booking regression and deployment passed. Earlier intermediate workflow was superseded and cancelled before deployment. Confirmed published revision a83849c6daa38c1552aa8c9588f872d4bb9450a6. Verified 40 scroll positions across eight viewport/scale combinations, including published pixel checks at 125% and before/after screenshots. No console/network errors reported by these checks. Separate Design 1 and QA assets byte-identical.
- CONTINUE • Post-deploy authenticated audit again timed out in the four role logins; user/host/admin/subadmin journeys remain unverified. Physical device verification and Shubham's visual approval pending. No production deployment, database changes, real notifications or real payments.

CONTINUE • Await Shubham's visual check of both corners, then continue the homepage review. Do not start another page without approval.

### 30 December 2026 • Shubham • Homepage title separator

- CONTINUE • Keep the homepage review open, including both rounded corners, the original gradient and side carousels. Shubham approved the title edit and normal staging deployment only.
- COMPLETED • Reproduced the dash on the published homepage. Changed HOME_TITLE in web/src/lib/seo.ts to use the requested middle dot (U+00B7). Added a homepage title assertion to web/scripts/search-export-audit.mjs. It failed on the previous HTML and passed on the new export. Page content, controls, styling and routes are unchanged.
- COMPLETED • Local TypeScript, optimized build with synthetic responses, search export audit and 131 unit tests passed with one skipped. Tab, Open Graph and Twitter titles passed on load and reload in iPhone WebKit, Pixel Chromium, tablet and desktop emulation. Homepage controls passed at 320, 390, 768 and 1366px. WebKit still reports the existing unsupported interactive-widget viewport setting.
- COMPLETED • Shubham’s [normal staging run](https://github.com/shubhamdangii/meetra-staging/actions/runs/52598391857) passed build, isolated booking and QR regression, and deployment. Verified [staging source c5cf432](https://github.com/shubhamdangii/meetra/commit/c5cf432d3f0c62ae0376afa16a46943d68597b56) in ui-version.txt and all three titles on [normal staging](https://shubhamdangii.github.io/meetra-staging/?v=c5cf432). Reviewed Chromium screenshots before and after at phone and desktop widths, also checked tablet. The separate design version, Design 1 HTML/CSS/JS and three QA assets matched the prior release. No production or database changes.
- CONTINUE • The separate [post-deployment audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/52598391857/job/162761408154) again hit 25-second login timeouts for admin, subadmin, host and user. Authenticated journeys remain unverified. Physical device checks and visual sign-off are pending.

CONTINUE • Shubham to review the homepage corners and tab title on normal staging. Keep the login audit open and wait for approval before starting another page.

### 30 December 2026 • Shubham • Homepage type, glass navigation and logo motion

- CONTINUE • Keep the homepage review open. Shubham to check the type, sliding highlight and logo motion along with the existing corner and tab title review. Only a still reference was available for the animation. The approved logo asset, green gradient and side photos remain in place.
- COMPLETED • Resumed the existing [normal staging run](https://github.com/shubhamdangii/meetra-staging/actions/runs/52602479470) for [meetra staging ab36e3b](https://github.com/shubhamdangii/meetra/commit/ab36e3b29a3c100b9fdedd1e564fc1501a5c5dbc). Verified the published revision in ui-version.txt and the [normal preview](https://shubhamdangii.github.io/meetra-staging/?v=ab36e3b). The deployed commit adds self-hosted Montserrat and Urbanist in layout.tsx, homepage styles and reduced motion in home-feed.css, a single sliding indicator in Chrome.tsx and regression coverage in ui-ux-audit.mjs.
- COMPLETED • CI type check, 131 unit tests with one skipped, build, 15 isolated booking browser scenarios and deploy passed. Local optimized build, search export audit and homepage interactions at 320/390/768/1366px passed with synthetic responses, including rounded edge and side photo checks. Local horizontal navigation swipes passed at 320 and 390px.
- COMPLETED • Published Chromium checks at 320/390/768/1024/1366/1900px confirmed the loaded font faces, actual intermediate positions of the same sliding indicator, anchor selection, touch or keyboard controls, reduced motion, green backdrop and no horizontal page overflow. No reported Chromium console or HTTP errors. Local iPhone WebKit emulation at 390px initially sampled too early. Retesting through transition end confirmed movement and alignment. WebKit reports the existing unsupported interactive-widget viewport setting. Compared before/after screenshots at 390/768/1366px. Separate design revision, Design 1 HTML/CSS/JS and three QA assets matched the prior release.
- CONTINUE • The [post-deploy audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/52602479470/job/162774827461) failed separately. Admin, subadmin, host and user logins each timed out after 25 seconds, blocking the signed-in browser checks. The 390px and 1366px homepage comparisons also flagged the approved staging Urbanist font against production Inter. Keep both findings visible. No changes to the audit, login, database or production. No real notifications or payments.
- PENDING • Shubham’s visual approval and physical device checks.

CONTINUE • Review the glass navigation, fonts, logo motion, corners and tab title with Shubham on normal staging. Keep authenticated QA open. Wait for approval before moving to another page or production.

### 30 December 2026 • Shubham • Mobile homepage reference and light-blue theme

- CONTINUE • Shubham supplied a mobile screenshot (image.webp) showing a compact search and date/category row, central plan fan with pagination, compact request-plan tiles, horizontally scrolling experience shelves, city recommendations, a closing swipe CTA and footer. Use this as the mobile layout direction with Minglos's own content and imagery, avoiding duplicate sections visible in the stitched reference. Keep existing booking, search, filter, saved-plan and request functionality.
- PENDING • Use a light-blue palette for the homepage across phone, tablet, laptop and desktop sizes. Replace green homepage backgrounds and matching UI accents with readable light-blue equivalents. Avoid the dark-blue reference palette. Exact shades have not been chosen. Use the proper existing Minglos logo asset from web/public/images/brand/ without recoloring or recreating it.
- PENDING • Apply the reference layout only to phone widths. Preserve the existing layout on tablets, laptops and PCs, including the approved side photo carousels, continuous backdrop and rounded feed edge. Preserve Montserrat and Urbanist, the middle-dot title and accessible navigation unless Shubham requests a change.
- CONTINUE • The user requested a handoff-only update and no ZIP. No website implementation, build, tests, deployment or new artifact was requested for this handoff update. Source branch staging remains on the existing deployed UI revision ab36e3b29a3c100b9fdedd1e564fc1501a5c5dbc. Last deployment owner Shubham. [Current normal staging](https://shubhamdangii.github.io/meetra-staging/?v=ab36e3b) still uses the green homepage. The new light-blue design is pending. Existing four-account login audit timeouts and intentional font comparison difference remain open. Production and separate design previews remain unchanged.

CONTINUE • Resume with the mobile reference and cross-device light-blue theme. Follow the repository approval and testing process before changing website files. Obtain visual review on normal staging before moving to another page or production.
 
### 30 December 2026 • Shubham • Implement mobile homepage and light-blue theme

- COMPLETED • Shubham approved phone-only layout and light-blue palette across devices. Updated home-feed.css, Home.tsx, HomeSections.tsx and ui-ux-audit.mjs. On phones through 639px search, date controls, carousel, request tiles and shelves come first; People/Table remains available below the shelves. Compact request tiles use responsive variants of existing Minglos illustrations. The original logo asset, Montserrat and Urbanist, carousel actions, filters, booking and authenticated functionality remain intact. Tablet and desktop layout geometry and section order remain unchanged. Green homepage UI surfaces were replaced with light blue and readable blue accents. The design uses the supplied screenshot as a layout reference with existing Minglos assets and controls.
- COMPLETED • Local production export, TypeScript, search audit, 131 unit tests with one skipped, homepage interaction checks at 320/390/768/1366px and Chromium responsive checks at 320/390/639/640/768/1024/1366/1900px. WebKit emulation at 390 and 768px passed. The lighter backdrop exposed a clipped photo shadow at the desktop edge; softened it and reran the gradient/mask regression successfully. Checked mobile tile image loads, original logo, section order, no document overflow, and before/after screenshots. No ZIP requested or created.
- COMPLETED • Shubham’s [normal staging workflow](https://github.com/shubhamdangii/meetra-staging/actions/runs/52606608063) passed build, 15 isolated booking browser scenarios and publish. Verified exact revision f984d78b896a10cec8c2104e1ec49ef557824134 in ui-version.txt and the middle-dot title. Published Chromium at 320/390/639/640/768/1024/1366/1900px and WebKit at 390/768px passed: palette, breakpoint and DOM section order, tile loading, logo, side rail counts, no horizontal page overflow and no reported JS/HTTP errors. Reviewed local and published screenshots. Separate design revision, Design 1 HTML/CSS/JS and three QA preview assets matched byte for byte.
- CONTINUE • [Post-deployment audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/52606608063/job/162789402791) failed independently: all four browser logins timed out after 25 seconds. Homepage production parity comparisons at 390/1366px flagged approved Urbanist and light-blue color changes. Authenticated journeys remain unverified and physical devices remain pending. No production deployment, database changes, real notifications or payments.

CONTINUE • Shubham to review the new phone layout and light-blue palette across devices on normal staging. Keep the authenticated audit open and wait for approval before moving to another page or production.


### 30 December 2026 • Akash • Landing-page simplification request

- PENDING • Landing page only on `staging`: remove the entire “First time? Start here” and “Coming up” / “Coming up · Plan ideas” shelves. Keep unrelated homepage sections and the existing light-blue responsive design.
- PENDING • Opening event carousel should show real published events in the selected city for today through the following six calendar days, excluding ended events. No date/category/interest filtering of the carousel, no idea or host filler cards, no Discover or plan-idea CTA. Preserve the original carousel and event details/booking actions; show a clear empty state if no real events qualify. Proposed: remove the carousel's date/category chips; keep search and filter controls as navigation to the existing Events page.
- PENDING • Show “Request your plan” only when the selected city has at most three real non-ended upcoming/live event occurrences (0–3, regardless of the carousel's seven-day window); hide it for four or more. Hide while the catalog is loading or failed. This count interpretation is proposed for Akash's approval.
- PENDING • Expected implementation paths: `web/src/components/Home.tsx`, `web/src/components/HomeSections.tsx`, `web/src/lib/landing-carousel.ts`, `web/src/app/home-feed.css` (remove obsolete carousel tabs styles), `web/tests/unit/landing-carousel.spec.ts`, `web/scripts/ui-ux-audit.mjs`, `TESTING.md`, and this handoff. Add boundary and empty-state regression checks, test filters/search navigation, carousel controls, request section counts and responsive layouts with synthetic responses. The existing four-role login timeouts are unresolved.
- CONTINUE • Handoff and code inspected at source branch baseline f5ac1dcf18bc861ba88d5d28c7726b16c6d6a17a; no website code changed, build, tests or deployment performed. Latest published UI remains f984d78, deployment owner Shubham, [normal staging](https://shubhamdangii.github.io/meetra-staging/). Production, database and Design 1 remain unchanged. Akash's implementation and deployment approval pending.

CONTINUE • Obtain Akash’s explicit approval before editing website files. Implement only the listed landing changes, run the required regression and responsive checks, record evidence and any gaps, then confirm normal staging deployment. Do not deploy to production.


### 30 December 2026 • Akash • Implement and test landing-page simplification

- COMPLETED • Akash explicitly approved the implementation and normal staging publication. Homepage-only changes in Home.tsx, HomeSections.tsx, landing-carousel.ts and home-feed.css: removed First time? Start here and Coming up shelves; removed date/category tabs and redundant Explore plans action from the opening carousel. Next 7 days shows published, non-ended selected-city events whose Indian calendar day offset is 0–6, chronologically, without idea/host fillers or interest/search/filter ranking. Retained the existing up-to-ten distinct-series fan, more-dates navigation, event badges, seats, prices and booking action. See all links to Events for this week; homepage search and filter dialog navigate to Events. Empty and failure states show truthful messaging.
- COMPLETED • Request your plan uses the count of distinct real non-ended upcoming/live occurrences in the entire selected city, even outside the seven-day window. Shown at 0–3, hidden at 4+, during loading and when the catalogue fails. No change to request submission, city data, other pages, logo, light-blue palette or desktop side rails.
- COMPLETED • Regression tests in landing-carousel.spec.ts failed on the baseline (3 failures, 2 passes) and passed with the correction. Updated the existing ui-ux-audit.mjs and city-carousel-date.test.cjs expectations for real events instead of Idea/Host filler; no application changes outside the homepage. Local TypeScript, optimized staging export with synthetic public backend responses, staging search-export audit and unit suite passed (130 passed, one pre-existing skipped). Nine Chromium homepage browser checks passed at 320/390/768/1366px, including 0/1/3/4 event counts, 7-day boundary, no removed shelves, city changes, search/filter route, empty/error state, booking CTA link, touch, arrow controls, pinned header, scroll, original palette/logo, and no horizontal overflow. Targeted checks observed no page exceptions or same-origin HTTP failures. Before and after mobile screenshots were captured and reviewed. Source static city-photo regression passed; its separate full browser suite was not run.
- CONTINUE • The local Playwright browser download was blocked, so Chromium was run with a locally installed temporary executable and the WebKit browser must run in the normal staging release gate. The existing authenticated role audit and physical iPhone/Android verification remain open. No separate reviewer subagent was run. No real notifications, request submissions, payments, database changes or production deployment.
- CONTINUE • Branch staging; baseline 199f745f4cc9383dd0f111bf319e613b047cb099. Deployment owner Akash. [Normal staging preview](https://shubhamdangii.github.io/meetra-staging/) still needs confirmation of the exact published source revision. Design and Design 1 must remain pinned and unchanged. Implementation/deployment approved by Akash; visual review pending.

CONTINUE • Publish the tested staging source through the existing isolated meetra-staging workflow, require Chromium and WebKit landing tests before deployment, verify ui-version.txt and the live preview, and record the outcome and role-audit gap. Do not deploy to production.


- CONTINUE • The tested implementation is committed on staging as [f4eabf7](https://github.com/shubhamdangii/meetra/commit/f4eabf714ff542015a741152f1316d4cba049f1a). Normal staging workflow modification was rejected during review because publication approval did not explicitly cover the proposed CI gate. Asked Akash for specific approval to update the existing workflow source pin and add only the Chromium/WebKit landing gate; the payment/booking regression, existing deployment checks and separate design pins must remain unchanged. No hosting workflow modification or publication occurred. Last known published UI remains f984d78.

CONTINUE • Wait for Akash's workflow-change approval, then verify the narrow workflow diff and release; do not deploy to production or bypass required checks.


- CONTINUE • Akash separately approved the exact release workflow change. Verified that reversing only the four source-pin substitutions, the added landing-regression job, and its deploy dependency restores the previous workflow byte-for-byte; existing payment/QR and design preservation blocks are byte-identical. [Workflow change b5198b7](https://github.com/shubhamdangii/meetra-staging/commit/b5198b74fccbd02d971b4e321fe441468fe590cc) started [normal staging run 52695985258](https://github.com/shubhamdangii/meetra-staging/actions/runs/52695985258), pinning tested source f4eabf714ff542015a741152f1316d4cba049f1a. Build, existing booking/QR regression and new isolated landing Chromium/WebKit gate must all pass before deploy. Last verified published ui-version.txt was f984d78b896a10cec8c2104e1ec49ef557824134. Production untouched.

CONTINUE • Monitor run 52695985258, confirm exact published source and deployed UI, and record any role audit or browser failures before declaring staging publication complete.


### 30 December 2026 • Shubham • Template cover inventory and replacement plan

- COMPLETED • Read-only staging inventory at 501fb87eab10ae7ab37d46d14d1527d32d6c09f2: 775 tracked image files, 363 in `web/public/images/template-covers/` across 75 folders. 72 categories have five files each; vision-board (1.webp), run-and-coffee (2.webp), and mountain-getaway (2.webp) have one each. The folder occupies approximately 43 MiB in the checked-out tree. Target: 150 new covers, two per category, with 213 fewer files net. Counts describe template types, not dated database events.
- CONTINUE • Shubham requested original, minimal conceptual studio artwork with a recognizable event-related object, bold saturated red/yellow or other high-contrast backgrounds, based on two separately saved user reference images (red laptop with white long-nosed mask; white bowling pins on yellow). Work on template covers only, one batch at a time. No other asset folders, UI or functionality changes without separate approval. Preserve original brand assets and real meetup photographs. No images generated, replaced or deleted yet.
- PENDING • Inspect existing logo assets and brand rules before generating artwork. Propose first pair(s) for Shubham's review before scaling to all 75 categories. Existing `1.webp` and `2.webp` paths should be retained where applicable; prepare replacements before deleting numbered variants; regenerate image manifests and check older image references. `web/src/lib/events.ts` currently filters template illustrations to 1–3 and has a separate one-cover Run Club path; `gift-sports.ts` has a separate one-cover sports path. Existing admin regression tests reference 3.webp and 4.webp. Any compatibility-only selector/test adjustments must be explicitly approved and coordinated with Akash. No changes to real data or booking functionality.
- PENDING • No build or browser tests run; inventory only. No release or production changes. Deployment owner for this image track: Shubham, preview https://shubhamdangii.github.io/meetra-staging/ (no new preview published). Akash's existing concurrent release status is preserved.

CONTINUE • Await Shubham's approval of the initial image-only sample batch and exact paths before any website file changes. After visual approval, work in batches, verify final count and picker/legacy references before removal, and obtain separate approval for deployment.


### 30 December 2026 • Akash • Normal staging landing release verified

- COMPLETED • Akash explicitly approved the landing changes, normal staging publish and the narrow pin + homepage browser workflow gate. Source [f4eabf7](https://github.com/shubhamdangii/meetra/commit/f4eabf714ff542015a741152f1316d4cba049f1a) on staging; staging-hosting workflow [b5198b7](https://github.com/shubhamdangii/meetra-staging/commit/b5198b74fccbd02d971b4e321fe441468fe590cc). Deployment owner Akash. [Release 52695985258](https://github.com/shubhamdangii/meetra-staging/actions/runs/52695985258) build, 15 isolated booking/QR scenarios, 9 Chromium homepage checks, 5 WebKit homepage checks and deploy all passed. CI responsive checks used 320/390/768/1366px and synthetic catalogue responses. Public [ui-version.txt](https://shubhamdangii.github.io/meetra-staging/ui-version.txt) confirmed the exact tested source revision.
- COMPLETED • Live browser verification at [normal staging](https://shubhamdangii.github.io/meetra-staging/?v=f4eabf7): Jaipur (0 upcoming) shows an honest empty state and Request your plan; Ahmedabad/Gandhinagar (13 upcoming in city selector) shows dated next-seven-day event cards without the request section. Removed shelves and carousel chips absent. Existing staging QA-labelled events remain because they are published in staging and no event data was changed. Separate Design revision, Design 1 index/CSS/JS and the three attendee QA preview assets matched pre-release bytes exactly. Production, database, payment workflow and other pages unchanged; no live request/booking/notification writes.
- CONTINUE • Separate [post-deploy-audit](https://github.com/shubhamdangii/meetra-staging/actions/runs/52695985258/job/163086701900) was still running at publish verification; prior four-role login timeouts remain open, and no authenticated acceptance or physical-device sign-off is claimed. The unchanged local carousel-idle.test.cjs fixture fails on baseline and candidate (`layout.fan` undefined); phase-clock-performance.test.cjs passed. Full separate city-photo browser suite and separate reviewer were not run. Source self-review and targeted automated tests completed; visual sign-off pending. See TESTING.md for the checklist.

CONTINUE • Akash/Shubham can review the published normal staging homepage. Check the separate post-deploy audit outcome, complete real-device and authenticated QA when authorized, and take the next explicitly approved landing chunk only. Keep Shubham's independent image-only track intact. No production deployment or change to the database.


### 30 December 2026 • Shubham • First template cover visual review

- COMPLETED • Shubham approved generation only of two Bowling Bash and two Techies Unwind poster concepts, with replacement explicitly deferred until he reviews and approves. Inspected original portrait covers (600 × 800), original brand wordmark, kit and brand.css. Generated four original 3:4 studio-product artworks for review: Bowling Bash 1 golden yellow with white pins and red ball; Bowling Bash 2 electric blue with dynamic falling pins and red ball; Techies Unwind 1 vermilion laptop, headphones and coffee; Techies Unwind 2 turquoise sculptural keyboard-inspired lounge shapes, coffee and USB cable. The latter is more abstract; revise if not clear enough. Artwork-only previews are deliberately text-free and unbranded to match the supplied reference style; confirm any final branding before repository use, using only the official kit if needed.
- PENDING • User visual review. Images are previews in chat; no files in website repository changed. No deletion, manifest changes, selector changes, deployment or browser QA. Continue after explicit approval of exact covers and replacement paths. Preserve Akash's concurrent work, other image folders and production. Deployment owner Shubham; normal staging preview remains unchanged by this track.

CONTINUE • Await Shubham's feedback on the four previews. Upon approval, optimize selected covers, safely check references and use the existing two template file paths per selected category; do not replace or delete anything before approval.


### 30 December 2026 • Shubham • First compressed cover batch staged

- COMPLETED • Shubham approved the four preview images, removal of the six old variants in those two folders only, scoped manifest updates and normal staging workflow source repin. Replaced `web/public/images/template-covers/{bowling-bash,techies-unwind}/{1,2}.webp` and removed their 3/4/5.webp files. Kept approved artwork intact, resized exactly to 600 × 800, WebP quality 76 with metadata stripped. Four sizes: 12,886, 11,524, 18,370 and 14,302 bytes respectively. Total 1,007,434 -> 57,082 bytes (94.3% reduction over former ten source images). Repository template image count 363 -> 357 across unchanged 75 categories. Other assets unchanged.
- COMPLETED • Full image manifest and mobile variants generated, then only selected categories' entries applied to preserve unrelated manifest data. 20 variants at 96, 160, 224, 320 and 480 px across the four originals; smallest 1,210–1,366 bytes. Verified full generator and scoped mobile manifest match. Typecheck passed; unit suite 132 passed, one skipped, including two temporary targeted tests checking exactly two options and 3–5 legacy selection fallback. Local isolated Chromium image-load fixture passed at 390, 768, 1366 width (four images loaded, no errors); responsive files selected, 320px at DPR 2 and 224px at DPR 1. Not full authenticated admin/host journey; no production DB writes. No local WebKit/physical device verification; CI release gates retained.
- COMPLETED • Source commit [91ee0a9](https://github.com/shubhamdangii/meetra/commit/91ee0a94aec51e6f45c581c259e4592a3f43cfea), verified exactly 12 changed paths (four replacements, six deletions, two manifests). Deployment owner Shubham. Normal staging workflow [109107a](https://github.com/shubhamdangii/meetra-staging/commit/109107ac6890ab5f8eef7996a480879ca1bfb92e) changes only five occurrences of pinned source revision; build, payment/QR, Chromium/WebKit landing gate, separate design pins and post-deploy audit unchanged. Akash's preceding run 52695985258 had successful build, browser, landing and deploy jobs, with failed post-deploy audit. New release run 52698178315 queued; live verification pending.
- CONTINUE • Future batches use exactly seven owner-approved bold colours: electric blue, sunshine, watermelon, hot pink, violet, emerald, orange. No terracotta. Do not generate more covers until Shubham reviews the first four on normal staging. Keep UI, functionality, unrelated asset folders, database and production untouched.

CONTINUE • Monitor [staging run 52698178315](https://github.com/shubhamdangii/meetra-staging/actions/runs/52698178315), verify exact published revision and image bytes at https://shubhamdangii.github.io/meetra-staging/ before reporting deployment complete; await visual review before next batch.


- COMPLETED • Normal staging publication for first four covers: run 52698178315 build, booking/QR browser regression, Chromium/WebKit landing regression and deploy jobs all passed. Live ui-version.txt returned 91ee0a94aec51e6f45c581c259e4592a3f43cfea. Verified direct HTTP downloads for all four new WebPs byte-for-byte equal to optimized sources (12,886; 11,524; 18,370; 14,302 bytes). All four 160px responsive thumbs returned successfully (2,280; 2,088; 2,444; 2,528 bytes). All six removed source paths returned HTTP 404; local targeted tests confirmed normal event cover fallback to 2.webp. Current [staging admin desk](https://shubhamdangii.github.io/meetra-staging/admin/) can be used by Shubham to review the event cover chooser. Real authenticated admin/host workflow not tested by this image track; post-deploy four-role audit was still running. No production deployment.

CONTINUE • Wait for Shubham's visual review on staging, and check remaining post-deploy audit result before claiming authenticated roles verified. Generate no additional image batches until he chooses next scope.


### 30 December 2026 • Shubham • Staging-only poster preview events

- COMPLETED • Shubham explicitly requested four temporary visual-review events so he can inspect existing event cards. Verified workflow staging project isolation and used only the isolated meetra-staging database (no production writes). Created four new approved, active, clearly Preview-labelled records in Jaipur with synthetic location/description, no host, no account assignment, no real venue, zero price and closed booking deadline. No notifications, payments, schema changes, website code changes or deployment. No real user data touched. The four records are: Bowling Bash cover 1 [x1275-jaipur-20261231](https://shubhamdangii.github.io/meetra-staging/event/?id=x1275-jaipur-20261231), cover 2 [x1273-jaipur-20261231](https://shubhamdangii.github.io/meetra-staging/event/?id=x1273-jaipur-20261231), Techies Unwind cover 1 [x1274-jaipur-20270101](https://shubhamdangii.github.io/meetra-staging/event/?id=x1274-jaipur-20270101), cover 2 [x1272-jaipur-20270101](https://shubhamdangii.github.io/meetra-staging/event/?id=x1272-jaipur-20270101). Original 1.webp and 2.webp paths retained for each type.
- COMPLETED • Read-back verified all four rows active and approved, closed booking, unassigned hosts, preview locations and correct separate cover paths. Browser: open [Explore](https://shubhamdangii.github.io/meetra-staging/events/) and choose Jaipur; confirmed city count four upcoming, actual Explore list four event dates, and visually inspected yellow and blue Bowling cards, red and turquoise Techies cards. No bookings submitted. Authenticated role lifecycle/physical device tests not performed; this is visual review only. Existing source remains the deployed 91ee0a9 image revision; no further deployment needed. Decision owner Shubham; review pending.

CONTINUE • Wait for Shubham's feedback on actual staging cards; no more poster generation until requested. Remove/archive only the four temporary records after explicit cleanup approval. No live changes.


### 30 December 2026 • Shubham • Refine remaining poster style before next batch

- COMPLETED • Shubham visually approved the four previously published Bowling/Techies covers and requested all remaining 73 categories with two posters each, each under 20 KB, batch review required before replacements. First proposed Acoustic Jam orange guitar and emerald ukulele/perc percussion were rejected; a dark rich gradient edit was also rejected. Restarted with tactile, slightly realistic 3D-cartoon objects inspired by the original reference style, no guitar, no clutter, no dark gradient, approved seven colours. A first small-object composition was rejected as too tiny; latest explicit guidance is hero objects only about 10% smaller than original reference composition, not miniature. Keep clear recognizable silhouettes and modest negative space.
- CONTINUE • Latest corrected Acoustic Jam previews: watermelon two 3D ivory microphones, sunshine yellow rounded red bongo drums and ivory tambourine. Both compressed and checked at 600 × 800: 18,132 and 12,420 bytes, respectively. Corrected artwork previews shown in chat. No website files, image deletions, staging database changes or deployment; only this handoff log updated. Earlier interrupted batch is not approved. Deployment owner Shubham, stage https://shubhamdangii.github.io/meetra-staging/. Review pending. Keep prior four preview events unchanged until separate cleanup instruction.

CONTINUE • Await Shubham's confirmation of the corrected scale and 3D artwork. Then continue in small batches through the remaining categories; show each before replacement, repeat 20 KB validation, preserve Akash's UI and production.


### 30 December 2026 • Akash • Remove old-home embed and add seven-day date list

- PENDING • Akash reports that “More from Minglos · Hosts, community, games and how it works” repeats the previous interface. Source inspection confirmed `web/src/app/page.tsx` mounts an entire former homepage inside a `details.home-more` wrapper. Proposed removal of the embed, not of its feature implementations or standalone pages. Existing hosts, games, past, how-it-works and preferences routes remain available. Familiar Faces is currently only mounted in this wrapper: propose render it on the existing Explore page with the existing account/privacy logic, without redesigning that page. Preserve Community/Club and Tribe access via existing Explore/profile routes. Old seasonal hero components and admin theme settings remain in code; the old hero no longer renders on this landing if approved.
- PENDING • Keep the opening carousel, current light-blue design, seven-day behavior, search, save/share, city switch and 0–3 Request your plan threshold. Below it add a compact chronological list of every real non-ended event occurrence grouped by Indian date (Today, Tomorrow, weekday + date), including same-title events on multiple dates, limited to day 0–6. Existing cover, title, time, price, venue and real capacity/availability where available; event detail link to the original route, no invented counts or new backend. Final Explore link opens all dates. Remove the separate Next weekend shelf so later dates do not leak onto the landing; retain existing non-event community/past/idea shelves without re-embedding the old homepage. Existing Explore filters/data and other routes are unchanged except the proposed minimal Familiar Faces placement.
- PENDING • Proposed exact files: web/src/app/page.tsx (remove legacy wrapper/imports/fetches); web/src/components/Home.tsx (mount grouped list), web/src/components/HomeSections.tsx (new compact section and remove Next weekend shelf), web/src/lib/landing-carousel.ts (shared seven-day grouping), web/src/app/home-feed.css (responsive rows and retire obsolete wrapper styles), web/src/components/pages/EventsPage.tsx (only retain Familiar Faces access), web/tests/unit/landing-carousel.spec.ts and web/scripts/ui-ux-audit.mjs (date boundaries, ordering, links, no duplicate old section, threshold, responsive checks), TESTING.md and MINGLOS-HANDOFF.md. Inspect existing regression tests after approval; do not alter unrelated tests or code without scope confirmation.
- CONTINUE • Read-only inspection at current staging branch; latest recorded published source 91ee0a94aec51e6f45c581c259e4592a3f43cfea, deployment owner Akash for this chunk, preview https://shubhamdangii.github.io/meetra-staging/. No website file edit, build, tests, deploy or database write for this task yet; existing authenticated QA gap stays open. Coordinate with Shubham's independent image track and re-read latest staging head before changes.

CONTINUE • Await Akash’s explicit approval of the proposed files and Familiar Faces placement. Reproduce with failing tests then implement and test on staging only; obtain separate staging publication approval. Production and Design/Design 1 unchanged.


### 30 December 2026 • Shubham • Modern/90s artwork and revised colour proposal

- Shubham preferred the chrome music-note/electric-blue and 90s translucent cassette direction to the rejected toy microphones/bongos, but rejected the hot-pink background. These are drafts only; no source image or staging data changes.
- PENDING • Revised proposed palette: Electric Blue #245BFF and Vibrant Red #FF3025 fixed, Sunshine #FFD000, Tangerine #FF7900, Deep Emerald #009D4D (15% darker), Deep Electric Violet #6734E0 (12% darker), Dark Sky Blue #187FBC replacing turquoise. Optional neon lime #BFFF00 and neon yellow #E7FF00 only after confirmation. No hot pink, turquoise or terracotta. Continue 73 template categories in approval batches, two covers each, <20 KB at 600×800. Preserve previous approved covers and Akash's concurrent work.

CONTINUE • Wait for Shubham's swatch approval before generating the next cover batch; no staging replacement or production changes without separate approval.


### 30 December 2026 • Shubham • HDR-like bright poster lighting

- CONTINUE • Shubham requested HDR-like brighter website artwork. Apply vivid controlled studio highlights, rich saturated colours, crisp material details, readable shadows and SDR tone-mapped brightness. Avoid dark vignette, crushed shadows, blown highlights and over-saturation. Standard web-compatible SDR WebP remains required, not device-dependent true HDR. Revised electric-blue chrome music-note preview generated and compressed at 600 × 800, 19,650 bytes, WebP quality 54; visual review pending. No stage image replacement, other website changes or deployment. Continue modern/90s style, modest object margin, revised colour palette and strictly under 20 KB per cover. No production changes.

CONTINUE • Confirm HDR-like preview and palette before continuing small review batches for remaining 73 event types. No staging replacements without approval.
