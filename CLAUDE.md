# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Overview
minglos (repo and folder name: meetra): hosted meetups for people coming solo. Static Next.js site on GitHub Pages with a custom domain (https://minglos.in), Supabase for auth, database and functions.

## Layout
- `web/` - Next.js 16 + React 19 + Framer Motion, exported as static files. Pages in `web/src/app/<page>/page.tsx`, components in `web/src/components/pages/`, config in `web/src/lib/config.ts`, content in `web/src/lib/data.ts`, styles in `web/src/app/globals.css`.
- `supabase/` - migrations and edge functions (WhatsApp login).
- `db/` - readable schema (`schema.sql`) and notes (`README.md`).
- `.github/workflows/deploy.yml` - CI: audit, typecheck, build, deploy to Pages on push to `main`.
- `.secrets/` - git-ignored local secrets.

## Commands (run in `web/`)
- `npm install`
- `npm run dev` - dev server at http://localhost:3000/meetra/ (local only, the live build has no /meetra)
- `npm run build` - static export to `web/out`
- `npm run typecheck`
- `npm run test:db` - database role tests (reads the 2 main admins, creates its other users inside a transaction that is rolled back)
- `npm run test:e2e` - Playwright tests

## Notes
- Security lives in the database (row level security on every table). The Supabase anon key in `config.ts` is public by design.
- A Content Security Policy is set on every page; no third-party runtime scripts or fonts.
- Dependency versions are pinned; CI fails on high-severity `npm audit` findings.

# PROJECT
Meetra: events platform. Frontend in /web (deployed on GitHub Pages), backend in /supabase and /db. Roles: Admin, Sub-Admin, Host, User.
Test accounts and keys are in /.secrets. Never print, commit or paste them anywhere.

# HOW TO WORK
- Fix the root cause, make minimal changes, do not touch unrelated files.
- Never invent files, tables, columns or APIs. Check they exist first.
- Work on one section at a time. If a task is large, make a plan first and wait for my OK.

# TESTING PROTOCOL (mandatory)
- "Done" means you ran the app in a real browser with Playwright (iPhone WebKit, Pixel Chromium, desktop) and checked screenshots and console output. Reading code is not testing.
- Keep TESTING.md: a checklist of every feature x every role. Tick an item only with evidence (test name or screenshot path). List unticked items in the final report.
- Test full lifecycles: create event -> edit -> activate -> user requests seat -> host assigned -> booking -> cancel -> delete. Then log out, log in as another role, and check navigation, notifications and data.
- Test sad paths too: empty fields, double clicks, refresh mid-flow, back button, expired session.
- Every bug I report: reproduce with a FAILING test first, fix it, then the test must pass and stay in the repo.
- After coding, run a separate reviewer subagent with fresh context to find bugs in your work. Fix what it finds.
- Test on localhost and on the deployed URL.
- Final report: what was tested, what was NOT tested, screenshots, pass/fail counts. Never say "all working".

# UI RULES
- Shubham's modernization track is MOBILE ONLY (up to 767px). At the start of Shubham or Akash UI work, show the mobile-only notice from MINGLOS-HANDOFF.md. Tablet/desktop presentation is locked unless Shubham separately authorizes it; never introduce global overrides. Keep Akash's functionality and role audit separate.
- Mobile design declarations belong inside the media boundary in web/src/app/mobile-modern.css; preserve original brand artwork and controls. Run the mobile isolation regression and verify actual browser screenshots before publishing; never use the mobile UI work to alter booking, host/admin logic, or live data.
- No long dash anywhere. Use "-" or a comma.
- No single word alone on the last line of any text.
- Everything must be responsive and work in iPhone Safari, Android Chrome and desktop.

# DATA RULES
- Do not create QA_ or test data. Use the live events and remove anything a test creates (seat requests, ratings) right after.
- Never delete or change real user data.

# APPROVAL RULE (mandatory)
Before changing any website file, for every point I give you, first reply with:
1. What I understood, in 1 or 2 simple lines.
2. The exact file path(s) you will change and what you will change in each (one line each).
3. Anything that could break or any question you have.
Then STOP and wait. Change files only after I reply "approved" (or "approved except <point>"). Writing and running tests that only reproduce a bug does not need approval. Changing website code or database migrations does. After the change, show a short summary of what was actually changed, file by file.

# SCOPE RULE (mandatory)
- Change ONLY what is in my numbered points list. Never add or change anything else, even if you think it is a bug or an improvement. If you find something extra, tell me in one line and wait. Do not change it.
- Do NOT change the "30+ hosted plans" headline. It is intentional: it shows "30+" until the real count passes 30.
- In every approval request, explain in simple Hinglish: (1) which of MY points this is for (use my point number), (2) what will visibly change on the website, in plain words, (3) the file names. Keep it short. No technical jargon.

# HUMAN-LIKE END-TO-END TESTING (mandatory)
Test every feature the way a real person would use it, as the real chain of roles, not as isolated clicks. "Done" means the whole chain worked in the browser with screenshots.

Chains that must be tested every time they are touched, by actually performing each step:
1. Host proposes an event with every field filled: title, categories, dates and times, scheduling or repeat dates, address, Google Maps link, seats, price, house rules. Also test with the optional fields empty (for example no Maps link).
2. Switch to an admin account and check that the request really ARRIVED in the admin desk with all the data the host entered (dates, Maps link, location, host). Open the Maps link and check it works.
3. Do the admin approval (one main admin approves a host proposal or host application; admin-made changes go live at once and the other main admin gets an FYI notification) and check that the event goes live on Explore, the event page, the host desk, the dashboard counts and the Events library, all with the same dates and details.
4. Assign a host: open the picker, assign, then check that the host sees the event, the event page shows the host, and the dashboard counts match.
5. As the user account: request a seat, check the host and admin see the request, approve it, check the user's notification and the seat count everywhere.
6. Add a date, edit a date, change the schedule, cancel, delete and set inactive, and check that every screen updates and nothing is left inconsistent.
7. After every step, check the browser console and that the data is identical on every role's screen.
Each step needs a screenshot or database proof. If any link in the chain fails, report it as a bug, even if a smaller test passes.

NOTIFICATIONS: These chains notify other main admins. akash.apply4@gmail.com is a friend's account. Never act as him. Only run the chains that notify him after I say "akash is informed". Until then, list them as NOT TESTED. Clean up anything a test creates right after.

REPORT: At the end of every task give a table: Chain step | Role | Result | Evidence, and list every step that was NOT tested and why. Never write "all working" if any step is not tested.

# ACCOUNTS (no passwords or keys here, ever)
There is ONE Supabase project: live (https://minglos.in, project eqzwolwhecotwiphmjrd). The separate meetra-test project was deleted on 2026-11-28. All testing happens on live.

## Accounts and test data (live, from 2026-11-30)
- On 2026-11-30 the owner had every account except the 2 main admins deleted, including the test host and member accounts and all host profiles. Backup: `.backups/2026-11-30-delete-users` (git-ignored).
- Accounts may have been added since. Check what exists before a test, do not assume. A host or member test needs an account the owner provides (a fresh one is created by the owner with "Continue with Google").
- Do NOT create QA_ or "test" data. Use the live events. Anything a test creates (seat requests, ratings, notifications) must be cancelled or removed right after, and changed events restored.
- Payments, refunds, WhatsApp, push and the door scanner are not tested on live.
- Before launch follow `docs/PRE-LAUNCH.md`.

## Live admins and hosts
- Main admins are decided by email, not by a role column: an account is admin only if its CONFIRMED email is in public.main_admin_emails. The old "update users set role = 'admin'" in SETUP-LOGIN.md no longer grants admin.
- A working host is a row in public.host_profiles with user_id = the member's users.id, status 'active', deleted_at null. Normally created by "Approve as host" on an application (one main admin approves, active at once).
- There are exactly two main admins: the owner and a friend ("main admin 2"). Claude has no access to the friend's account and must never use or act as it.
- Main admins are independent (since 2026-11-30): every admin change (events, hosts, team, refunds) applies the moment one main admin makes it, and the other gets an FYI notification.
- Switching accounts: Claude may do it in the browser pane (owner's OK, 2026-11-30): log out, click "Continue with Google", pick the account in Google's chooser. Never ask for or type a password or code; if Google asks for one, the owner signs in.
- Real email addresses are NOT written in this file (the repo is public). The mapping from label to email is in the git-ignored local file accounts-map.md inside the local secrets folder.
- The deployed site is the last pushed commit on main. Uncommitted local changes and unapplied migrations are NOT live, so test results on live may differ from localhost.
- Database migrations: show the exact SQL and wait for "approved" before applying. Never delete or change real user data. Apply with a node script (see TESTING.md) and record the version in supabase_migrations.schema_migrations (older history is incomplete).

# MINGLOS BRAND KIT (mandatory for every creative)
- Before creating any Minglos post, invitation, promotional poster, email graphic, social content, QR artwork, website visual or branded document, inspect the existing logo kit in `web/public/images/brand/` and brand styles in `web/public/brand.css`.
- Use the actual approved logo asset that best fits the format and background: `primary.webp`, `primary-olive.webp`, `wordmark.webp`, `compact.webp` or `inverse.webp`. Inspect the asset before choosing it. Use characters only as supplementary artwork, never a replacement logo.
- Preserve the official logo proportions, color, spacing and legibility. Never redraw, retype, recolor, stretch, invent, or generate a substitute logo. If using image generation, generate artwork without the logo and composite the original asset onto the final output. If the asset cannot be accessed, disclose that and leave a clearly identified placeholder instead of inventing a logo. Verify the final creative before delivery.
