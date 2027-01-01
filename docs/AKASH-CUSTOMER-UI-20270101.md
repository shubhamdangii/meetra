# Minglos remaining customer UI — staging release

Date: 1 January 2027 IST. Owner: Akash5525.

## Scope
- Extend the current sapphire customer design to desktop, tablet and remaining phone surfaces; keep Landing, Explore, Plans & Passes and Discover structures.
- Align public host directory/profile, games catalogue, archive/gallery, account/profile, login, help, legal and lobby presentation. Preserve original assets, public content, provider colors, booking/QR logic and staff routes.
- New route/role-specific theme marker, CSS tokens scoped to remaining customer surfaces and dialogs, standard event detail polish. No database, payment, credentials, provider configuration or production branch changes.
- Preserve concurrent Shubham changes and independent Design/Design 1 source pins.

## Verification
- Previous public exact source: bf13304d8c2331b71a09016fc4ff9efe3832c431. Public desktop games had olive ink and Inter. Strict new regression reproduced on the exact previous build.
- Earlier source candidate: 313e21737f53f76e00e0a03c2b80bb1f4fb340d3; identical application code to ff656ea174f6127764c6af4736243d307458cd23 with a test-only change.
- Source files: web/src/app/customer-unified.css, web/src/app/layout.tsx, web/src/components/Chrome.tsx, web/src/components/pages/EventPage.module.css, web/scripts/ui-ux-audit.mjs.
- Run 53074158913 detected and prevented an incorrect mobile Games heading color.
- Run 53075263132: build, TypeScript, 133 unit tests (one existing skip), 134-page export/search audit, Chromium 166/166, and booking/payment/QR 15/15 passed. WebKit 163/166 passed; three official iPhone device checks failed the maxTouchPoints/coarse/no-hover compound assertion before UI checks could complete. Native harness now requires trusted touchstart/touchend on actual city-selector tap as well as viewport/DPR/UA/coarse/no-hover. Chromium still requires positive maxTouchPoints. No visual assertion removed.
- Earlier isolated run [53076595972](https://github.com/shubhamdangii/meetra-staging/actions/runs/53076595972): all five jobs green; Chromium 166/166, WebKit 166/166, 15 booking/payment/QR checks, 133 unit tests (one existing skip), and 134 static pages. Official Android and iPhone native tap events trusted; WebKit reports zero maxTouchPoints while coarse/no-hover and trusted taps confirmed. Visual screenshots inspected on desktop, Android and iPhone.

## Published mobile update — 1 January 2027

- The earlier normal release 53077931247 reached the 12-minute browser timeout before deployment. The staging browser job now allows 25 minutes. All checks and separate preview pins remain in place.
- Published source `99d4bfd74e2fb01403c37dfa8f9cf631bdf9e9bd` is merged into staging at `4bf1845ff9a2849d8ff335422e24c94909de157a`. Only the handoff differed from the tested source at merge. Customer styling improves form text size, touch targets, keyboard focus, profile panel, support links, text wrapping and scroll clearance. The staging warning may still appear olive on some pages. Staff dashboards, special event skins, games artwork, member ID artwork and provider branding remain separate.
- [Isolated QA](https://github.com/shubhamdangii/meetra-staging/actions/runs/53079838060) passed 133 unit tests with one existing skip, 134 pages built, 15 booking/payment/QR checks, 166 Chromium and 166 WebKit tests with trusted touch events on three Android and three iPhone profiles.
- [Normal staging release](https://github.com/shubhamdangii/meetra-staging/actions/runs/53081073824) passed build, booking, 254 browser checks, deployment and exact published revision verification. [Public smoke](https://github.com/shubhamdangii/meetra-staging/actions/runs/53081167828) passed 22 route checks per engine across phone emulation and desktop. No physical phones tested.
- The separate post-deploy audit failed after deployment (37 passed, 6 failed, 5 blocked). Admin, subadmin and host login returned invalid_credentials, blocking role UI checks and dependent fixture setup. Verify staging test account configuration before repeating. Homepage comparisons at 390 and 1366 flagged intentional font and color differences from production. Keep functional checks intact when reviewing the visual baseline. External integrations and MFA were outside the audit. No credentials changed.
- Production main verified unchanged at `9f69c282a2e656f590f8ca20f2c156aac68dd702`.

## Laptop navigation follow-up — 1 January 2027

- Staging released `231a97c2a26a44dcfcb7962ed451d0b65cf0b6fc` via [53087397963](https://github.com/shubhamdangii/meetra-staging/actions/runs/53087397963). Desktop customer routes at 821px and above keep the landing links, logo, width, glass selection and My plans. The menu retains Explore and keyboard access. Plans and Things to do link back to the homepage anchors. Phone navigation and staff workspaces stay separate.
- [Isolated tests](https://github.com/shubhamdangii/meetra-staging/actions/runs/53086091090) passed 167 checks per engine and 15 booking/QR checks. [Published smoke](https://github.com/shubhamdangii/meetra-staging/actions/runs/53089206383) passed Chromium and WebKit including clicks, reload, Back, saved plans and homepage anchors. First public Chromium attempt timed out before the glass element appeared. The rerun waits up to 20 seconds for hydration before assertions.
- The existing post-deploy audit still reports 37 passed, 6 failed and 5 blocked (three staff logins, dependent fixture and two homepage production comparisons). Production unchanged.
