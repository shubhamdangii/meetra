# Minglos typography — staging candidate

Geist variable is the UI face for customer, host and admin screens. Bricolage Grotesque is reserved for expressive accents (e.g. rotating brand text and footer slogan); Lora italic is reserved for editorial quotations. The approved image/SVG logo and its animation are unchanged. Keep monospace identifiers and functional game glyphs where appropriate.

## Tokens and loading

`web/public/typography.css` defines `--type-ui`, `--type-playful`, `--type-editorial`, and the responsive size scale: hero 28–40, page 24–34, section 18–24, card 16–18, body 14–16, navigation 14, button 15, caption 13, statistic 32–52 CSS pixels. Local component constraints may use smaller compact labels and adjusted line heights; avoid global forced overrides. Existing font variables map to these families. Use 400 for reading, 500 for navigation, 600 for controls and sections, 700 for titles, 700–800 for emphasis. Do not change the wordmark artwork.

Next.js `next/font/google` emits self-hosted variable WOFF2 with `display: swap`; only the UI family is preloaded. No client-side Google Fonts request. The SIL Open Font License notices are included under `web/public/fonts/`. Official source repositories: [Geist](https://github.com/google/fonts/tree/main/ofl/geist), [Bricolage Grotesque](https://github.com/google/fonts/tree/main/ofl/bricolagegrotesque), [Lora](https://github.com/google/fonts/tree/main/ofl/lora).

## Verification

Baseline: [prior staging landing screenshots](https://github.com/shubhamdangii/meetra-staging/actions/runs/53148325029/artifacts/18404859376). The earlier staging deployment succeeded; its separate signed-in role audit failed, so this is not proof of signed-in coverage. Locally: TypeScript and 135 unit tests passed (1 skipped); Next static export completed using synthetic configuration. Full image-generation build needs the real isolated staging catalogue; local Chromium executable was unavailable. CI must verify the exported fonts and layout in Chromium and WebKit at 320/360/390/430/768/1024/1366 px, upload screenshots, and pass deployment gates. The role audit uses read-only mode, no fixture writes or production parity, and remains subject to the existing staging isolation guard. Do not treat pending/blocked QA as a pass.

## Follow-up candidate: January 1, 2027

The first typography staging run [53151142962](https://github.com/shubhamdangii/meetra-staging/actions/runs/53151142962) passed build and payment/QR browser regression but failed the landing gate: 320px catalogue height change and 390px accent-font loading. Chromium passed the typography check at the other six widths; WebKit was not reached. The first candidate was not deployed. [Candidate screenshots](https://github.com/shubhamdangii/meetra-staging/actions/runs/53151142962/artifacts/18406478639).

Correction: reserve 48px more space for a narrow-phone pending catalogue, without changing the loaded design; keep the original strict less-than-80px jump limit and log measured heights. Request only the actual self-hosted primary font family in the accent-face browser test, not optional local metric-adjusted fallback faces; require each real face to load. Capture page errors before navigation.

The read-only role audit requires the exact staging URL, staging provisioning marker, four expected QA identities and disabled external notification channels. Additional staging accounts do not block typography-only mode; the existing mutating audit still requires exactly four accounts. Only explicitly listed STABLE/IMMUTABLE RPCs and ordinary authentication are allowed. No fixtures or production navigation. Each primary role route is checked at all seven widths; admin tabs, host workspace tabs and profile sections are additionally checked at 390px and 1366px, with masked screenshots. Baseline and after runs are separate artifacts. Security locks and data/access errors are reported rather than bypassed. Visual checks, actual run results, and deploy verification remain pending.
