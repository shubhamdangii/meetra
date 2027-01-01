# Minglos typography — staging candidate

Geist variable is the UI face for customer, host and admin screens. Bricolage Grotesque is reserved for expressive accents (e.g. rotating brand text and footer slogan); Lora italic is reserved for editorial quotations. The approved image/SVG logo and its animation are unchanged. Keep monospace identifiers and functional game glyphs where appropriate.

## Tokens and loading

`web/public/typography.css` defines `--type-ui`, `--type-playful`, `--type-editorial`, and the responsive size scale: hero 28–40, page 24–34, section 18–24, card 16–18, body 14–16, navigation 14, button 15, caption 13, statistic 32–52 CSS pixels. Local component constraints may use smaller compact labels and adjusted line heights; avoid global forced overrides. Existing font variables map to these families. Use 400 for reading, 500 for navigation, 600 for controls and sections, 700 for titles, 700–800 for emphasis. Do not change the wordmark artwork.

Next.js `next/font/google` emits self-hosted variable WOFF2 with `display: swap`; only the UI family is preloaded. No client-side Google Fonts request. The SIL Open Font License notices are included under `web/public/fonts/`. Official source repositories: [Geist](https://github.com/google/fonts/tree/main/ofl/geist), [Bricolage Grotesque](https://github.com/google/fonts/tree/main/ofl/bricolagegrotesque), [Lora](https://github.com/google/fonts/tree/main/ofl/lora).

## Verification

Baseline: [prior staging landing screenshots](https://github.com/shubhamdangii/meetra-staging/actions/runs/53148325029/artifacts/18404859376). The earlier staging deployment succeeded; its separate signed-in role audit failed, so this is not proof of signed-in coverage. Locally: TypeScript and 135 unit tests passed (1 skipped); Next static export completed using synthetic configuration. Full image-generation build needs the real isolated staging catalogue; local Chromium executable was unavailable. CI must verify the exported fonts and layout in Chromium and WebKit at 320/360/390/430/768/1024/1366 px, upload screenshots, and pass deployment gates. The role audit uses read-only mode, no fixture writes or production parity, and remains subject to the existing staging isolation guard. Do not treat pending/blocked QA as a pass.
