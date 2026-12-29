# Minglos project handoff

Read this first, then check the latest user request, applicable repository instructions, branch head and recent changes. This is the shared record across AI tools. The latest explicit user instruction takes priority.

## Resume here

- Updated 29 December 2026. Shubham is reviewing homepage chunks 01 and 02 on [normal staging](https://shubhamdangii.github.io/meetra-staging/?v=5fefbde).
- CONTINUE • Wait for Shubham's review. Apply only his feedback on these two chunks. If he approves moving forward, the next item is chunk 03, the navigation bar. Do not implement it automatically.
- Source is [shubhamdangii/meetra on staging](https://github.com/shubhamdangii/meetra/tree/staging). The [tested UI commit](https://github.com/shubhamdangii/meetra/commit/5fefbde257925c6c5b7b3b22809803bef1dbd0a2) is separate from this documentation update. Check the deployed UI revision at [ui-version.txt](https://shubhamdangii.github.io/meetra-staging/ui-version.txt).
- Production and Design 1 are outside this release. No production approval. No database schema changes requested.

## How to maintain this file

Update this same file after every task and before pausing unfinished work. Keep one current resume point at the top. Add a dated entry with changes, tests, gaps, branch, commit, deployment owner, preview URL and review decision. Never include credentials, customer information or private test data.

- COMPLETED means the stated scope passed its acceptance checks. Record approval and production status separately.
- CONTINUE means work has started or is waiting for review. Say exactly where to resume and what is blocking progress.
- PENDING means work has not started or a check remains outstanding.

End each handoff with a status and a concrete next action. Check for concurrent edits before saving. Never overwrite another contributor's update.

## Working agreement

1. Inspect the relevant implementation and reproduce bugs first. Preserve unrelated UI and functionality. Reuse existing components and styles. Avoid extra dependencies and workflows.
2. Work mobile first. Use the original Minglos logo, forest green gradient, white surface and neon yellow accents. Use the reference for layout and interaction. Preview major redesigns before expanding scope. Ask before adding new features or database changes.
3. Test locally in a real browser at phone, tablet and desktop sizes. Check touch, keyboard, spacing, overflow, animation, console and network. Run relevant journeys, type checks, unit tests and production build. Add regression coverage for recurring bugs. Provide before and after screenshots for UI work.
4. Use synthetic data only. Never send real notifications or initiate real payments. Keep staging infrastructure isolated from production.
5. Confirm Akash or Shubham for each deployment. Use normal staging for review. Publish only explicitly approved and tested changes to production. Never infer production approval from staging approval.
6. Normal staging is hosted by [meetra-staging](https://github.com/shubhamdangii/meetra-staging). The existing staging-bollytech.yml workflow pins the tested source revision. Preserve the separate /design/ and /design1/ previews. Verify the published version and checks after each release. A successful deploy and a successful post-deployment audit are different results.

## Homepage roadmap

[Six screenshots and four motion references](https://github.com/shubhamdangii/minglos-ui-reference/tree/main/ayvro/01-homepage). Work one approved chunk at a time.

| Chunk | Scope | Status |
| --- | --- | --- |
| 01 | Green gradient, typography, colours, spacing and shadows | COMPLETED for staging, review pending |
| 02 | Original logo, city picker, login/profile and My plans | CONTINUE, deployed. Signed-in verification pending |
| 03 | Floating navigation bar and active indicators | PENDING |
| 04 | Background photos and motion | PENDING |
| 05 | Main white container and responsive spacing | CONTINUE, basic panel exists |
| 06 | People and testimonials slider | PENDING |
| 07 | Search, saved plans and filter entry point | CONTINUE, basic search exists |
| 08 | Date and category navigation | CONTINUE, existing selectors |
| 09 | Fan carousel and motion | CONTINUE, initial interaction implemented |
| 10 | Plan details, pagination and booking action | CONTINUE, initial controls implemented |
| 11 | Request your plan | PENDING |
| 12 | Recommended plans | PENDING |
| 13 | Coming up | PENDING |
| 14 | Most wanted | PENDING |
| 15 | City experiences | PENDING |
| 16 | Footer | PENDING |
| 17 | Navigation menu | PENDING |
| 18 | All plans list | PENDING |
| 19 | Table, People and filters | PENDING |
| 20 | Logged-in homepage and final integration testing | PENDING |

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

CONTINUE • Review chunks 01 and 02 with Shubham before starting chunk 03.
