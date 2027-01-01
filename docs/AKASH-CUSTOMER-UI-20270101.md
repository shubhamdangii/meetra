# Minglos remaining customer UI — staging candidate

Date: 1 January 2027 IST. Owner: Akash5525.

## Scope
- Extend the current sapphire customer design to desktop, tablet and remaining phone surfaces; keep Landing, Explore, Plans & Passes and Discover structures.
- Align public host directory/profile, games catalogue, archive/gallery, account/profile, login, help, legal and lobby presentation. Preserve original assets, public content, provider colors, booking/QR logic and staff routes.
- New route/role-specific theme marker, CSS tokens scoped to remaining customer surfaces and dialogs, standard event detail polish. No database, payment, credentials, provider configuration or production branch changes.
- Preserve concurrent Shubham changes and independent Design/Design 1 source pins.

## Verification
- Previous public exact source: bf13304d8c2331b71a09016fc4ff9efe3832c431. Public desktop games had olive ink and Inter. Strict new regression reproduced on the exact previous build.
- Final source candidate: 313e21737f53f76e00e0a03c2b80bb1f4fb340d3; identical application code to ff656ea174f6127764c6af4736243d307458cd23 with a test-only change.
- Source files: web/src/app/customer-unified.css, web/src/app/layout.tsx, web/src/components/Chrome.tsx, web/src/components/pages/EventPage.module.css, web/scripts/ui-ux-audit.mjs.
- Run 53074158913 detected and prevented an incorrect mobile Games heading color.
- Run 53075263132: build, TypeScript, 133 unit tests (one existing skip), 134-page export/search audit, Chromium 166/166, and booking/payment/QR 15/15 passed. WebKit 163/166 passed; three official iPhone device checks failed the maxTouchPoints/coarse/no-hover compound assertion before UI checks could complete. Native harness now requires trusted touchstart/touchend on actual city-selector tap as well as viewport/DPR/UA/coarse/no-hover. Chromium still requires positive maxTouchPoints. No visual assertion removed.
- Exact final isolated run [53076595972](https://github.com/shubhamdangii/meetra-staging/actions/runs/53076595972): all five jobs green; Chromium 166/166, WebKit 166/166, 15 booking/payment/QR checks, 133 unit tests (one existing skip), and 134 static pages. Official Android and iPhone native tap events trusted; WebKit reports zero maxTouchPoints while coarse/no-hover and trusted taps confirmed. Visual screenshots inspected on desktop, Android and iPhone.
- Source staging fast-forwarded to 313e21737f53f76e00e0a03c2b80bb1f4fb340d3; normal hosting run [53077931247](https://github.com/shubhamdangii/meetra-staging/actions/runs/53077931247) pin-only update, pending release completion.
- Production main unchanged at 9f69c282a2e656f590f8ca20f2c156aac68dd702. Real production transactions, physical devices and third-party provider behavior remain unverified.
- Public read-only native-device and desktop smoke: [53078557859](https://github.com/shubhamdangii/meetra-staging/actions/runs/53078557859), awaiting exact published revision.
