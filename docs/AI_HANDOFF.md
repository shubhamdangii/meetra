# Minglos AI handoff

Start here when continuing work in a new chat, account, computer or coding assistant. GitHub is the shared source of truth, not chat history. This file contains no credentials.

## Start a session

1. Connect or clone `shubhamdangii/meetra` with authorized repository access. Use the latest `main` as the baseline; inspect the current branch, open PRs and any uncommitted work before editing. Do not overwrite someone else's changes.
2. Read root `AGENTS.md`, `CLAUDE.md` (including owner approval and test rules), this file and `docs/DESIGN_SYSTEM.md`. Read `TESTING.md` when present and the relevant feature files. If your assistant does not auto-read these files, explicitly point it to them.
3. Study `web/package.json`, its lockfile and the relevant source. When working locally use Node.js >=20 and `cd web && npm ci` to reproduce the committed dependency set. Verify installed packages before adding new ones.
4. Read relevant project skills from `.agents/skills/`: React Bits and Unslop. Prefer direct-code prototypes; do not reinstall external design services or add integrations without a concrete need and explicit approval.
5. Inspect the latest merged and open PRs, and current deployment status. Use the current repository state rather than assuming a recorded status remains true.
6. Plan the exact scope with the owner, get required approval, implement on a branch, run relevant tests, and open a PR. Do not merge or deploy changes until authorized.

## Current stack and design toolkit (as of 2026-12-25)

- Live site: https://minglos.in. Next.js static export, React, GitHub Pages, Supabase.
- Existing web dependencies include Framer Motion, GSAP, Vanta, Lenis, Three.js and OGL. Playwright is already available as a development dependency.
- PR #302 added GSAP, Vanta and Lenis.
- PR #303 merged repository instructions and project skills for React Bits, a Minglos-adapted Unslop workflow, and Penpot. React Bits components are imported individually as required. PR #303 deployment verified successfully (build commit 0d72bbf).
- Responsive system proposal: `docs/DESIGN_SYSTEM.md`. No site-wide redesign is implemented by these documents. Storybook 11.1.0 with Next.js/Vite is now added to this review branch as dev-only tooling; all subsequent reusable UI changes should include stories and tests. Starter stories: actual FirstMeetupFaq plus button variants. Local isolated build passed, targeted typecheck passed, and Playwright passed 10/10 Chromium checks across five viewport sizes. Full application CI and remaining legacy component stories are pending. No production deployment.
- Reference website: https://ayvro.in (public homepage and event detail reviewed on desktop; mobile/tablet and authenticated audit pending). Use broad design principles only, not an exact copy.
- Penpot was trialed and a private workspace was created, but the owner chose direct-code prototyping instead. Its repo workflow is removed; no external workspace/account was deleted and no Figma connection was added.
- Pending owner approval: first responsive design-system pilot and merging this handoff proposal. An independent responsive prototype is for review only, not a production release.

## Update the handoff at the end of meaningful work

For changes that another AI should resume, update this section or link an issue/PR with: task and scope; changed files; decisions; tests and evidence; deployment or migration status; outstanding work and its next action. Never put passwords, personal login details, tokens, private account data, or notification recipients into Git. Verify current production state, rather than treating handoff notes as proof.

## New AI session starter

“Continue Minglos from GitHub shubhamdangii/meetra. Read AGENTS.md, CLAUDE.md, docs/AI_HANDOFF.md and docs/DESIGN_SYSTEM.md first. Check latest main, open PRs and deployment status, install locked dependencies only if needed, and use the existing project skills. Follow the owner's approval and testing rules before changing anything.”
