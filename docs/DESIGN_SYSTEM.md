# Minglos fluid responsive design system

Status: proposed baseline; implementation requires owner approval and a reference-site review. The objective is the same visual identity, content and component code across phones, tablets and laptops, not a pixel-identical fixed-width layout.

## Foundation

- Existing brand kit and source CSS are the starting point: inspect `web/public/brand.css`, `web/public/images/brand/` and `web/src/app/globals.css` before changes. Preserve official assets and the approved brand identity.
- Define a single set of semantic design tokens for color, type, spacing, radius, shadows, content width, focus and motion. Reuse tokens instead of per-page magic numbers. Agree on actual values after the visual audit.
- Build one shared React component per purpose wherever possible: button, input, event card, city picker, navigation, modal, image frame, section and layout container. Keep shared content/state/behavior; use responsive CSS to adapt appearance.
- Use CSS Grid and Flexbox, relative sizing, bounded fluid `clamp()` values and container queries when applicable. Make layout breakpoints respond to content constraints rather than individual device names. Do not introduce additional CSS frameworks merely to accomplish this.
- Preserve natural reading order, touch targets, keyboard/focus behavior, reduced motion, loading performance and readable text. Allow real device-specific layout adaptation when important (e.g. admin data tables); don't force desktop columns into tiny screens.

## Visual direction

Clean, social, warm, playful and recognizable as Minglos. Use authentic authorized event imagery; purposeful emojis and motion; restrained, consistent UI chrome. Use React Bits/Framer Motion/GSAP only when a particular interaction benefits. Avoid redundant animation engines and never run a heavy background everywhere. Use Unslop for polishing and direct-code prototypes for validating shared components. Do not connect Figma or Penpot unless a specific workflow warrants it and the owner approves.

## Proposed workflow

1. Audit reference website with permission and compare its broad design principles across viewports. Develop an original Minglos design, not a copy of proprietary branding or interface.
2. Inventory existing components and styles; record duplicate UI, breakpoints and inconsistent states.
3. Agree on design tokens and one pilot (e.g. event card and its surrounding layout). Implement shared primitives incrementally, keeping business logic untouched.
4. Use the development-only Storybook catalog (Next.js + Vite, pinned to 11.1.0). Run `cd web && npm ci && npm run storybook` and open http://127.0.0.1:6006. Add stories for each new or changed component, using deterministic mock data; test its visual variants and keyboard/touch interactions.
5. Use existing Playwright to test interaction, overflow and screenshot comparison. Add reviewed screenshot baselines in a consistent CI environment where appropriate, rather than relying only on manually resizing a window.

## Proposed test matrix

Phone: 360 and 390 CSS px, Chromium and WebKit; small tablet 768 px; tablet 1024 px; laptop 1280 and 1440 px. Also inspect intermediate widths, landscape and reduced motion, and use actual devices when available. Exact viewport choices may evolve with content.

For each changed component: content order/visibility, no unintentional page overflow, no clipped text/buttons, keyboard and touch interactions, image fit, loading/empty/error states, and consistency with approved design. Use screenshot comparisons when deterministic; do not update baselines just to hide regressions. Verify the affected role and user flow as required by the repository testing and approval rules; avoid live customer data changes.

## Definition of ready

Owner agrees on pilot and design direction; a single reusable component implementation works across sizes; relevant UI, accessibility, build and deployment checks are evidenced; regressions and limitations are disclosed. Migrate other areas in small reviewed PRs instead of one risky global redesign.

## Storybook commands

- `cd web && npm ci`: reproduce the locked dependencies (Node 24 used for verification).
- `npm run storybook`: local preview, five viewport presets (360×800, 390×844, 768×1024, 1024×768, 1440×960).
- `npm run build-storybook`: local static catalog; never copy it into the production `out/` directory.
- `npx playwright install chromium` then `npm run test:storybook`: isolated responsive and interaction tests; uses the local Storybook server, not live Minglos.
- Starter catalog contains existing FAQ and button styles. Add event cards, navigation, city selector, booking states and admin/host UI incrementally. Do not pretend that every legacy component has a story yet. No production credentials or real guest records in stories.
