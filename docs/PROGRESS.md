# Progress (autonomous mode)

Done
- Batch 1 (28, 26, 27, 29, 24) and batch 2 (30, admin review shows location, no "log in" advice) are live.
- Human audit of the live site: docs/AUDIT.md.
- 2026-11-29 live cleanup (approved): admins now only shujain19 + akash; shubham19dangi is a member; city_admins empty;
  all events, requests, payments, reviews, admin requests, notifications, plan interest, WhatsApp login attempts deleted.
  Backup in .backups/2026-11-29-cleanup/ (git-ignored), rollback notes in docs/ROLLBACK-2026-11-29-cleanup.md.
  WARNING: 8 "Rooftop Open Mic" drafts (REQ-1091..1098) that the owner created AFTER the backup were also deleted;
  their data is in public.audit_log (entity event, "Draft created: Rooftop Open Mic") if they must be re-created.

- Multi-date "More dates" calendar picker live (b9ce4ce).
- 7 real events added through the UI as the host (Pick an event > Add date > tap dates): Introverts' Dinner 30 Nov, 2, 4, 6 Dec;
  Rooftop Open Mic 1, 3, 5 Dec (REQ-1099..1105), approved one by one by admin shujain19 in Approvals. Dashboard 7 active,
  Events tab shows the dates, host desk shows 7 live, host got 7 "approved" notifications, user sees them in Explore.
- Fixes after that check: Approvals tab badge now counts requests waiting for you (was unread bell count); sample plans
  (made-up dates and seat counts) switched off, real events only.

- Phone number field on every profile (plain, optional, no verification): CODE DONE, committed locally, NOT pushed,
  test 09 updated but NOT run yet. Run it, then push.

- 29 Nov: phone field live and checked. All 22 example plans are on. Host added Run Club (free, 6:30 am) for 30 Nov-6 Dec,
  admin approved: 14 live events, 2 per day. Admin dashboard shows 14 after a reload.
- Fixed and checked live 29 Nov (8d1fb8d): "Pick an event" on phone now scrolls to the Event library; admin dashboard
  numbers are always fresh (newest answer wins, reload on account change and when you come back). Re-checked: the "Add
  date button under the bottom bar" was my test script (smooth scrolling), not a site bug; the library sits above the
  Live list on the host page.
- User chain done 29 Nov (live, real accounts): user requested a seat on free Run Club 1 Dec -> "Request sent", user got
  "Seat request received" (unread, badge 1); admin Seat requests showed it (1 pending). Request and its notification were
  removed afterwards (0 seat requests left). Not seen: no notification to the admin or the host about a new seat request
  (by design today; decide if the host should be told). Host view of pending requests not checked.

- 29 Nov (c8c9a01): brand is now "minglos" (site address stays /meetra/), contact email support.minglos@gmail.com,
  home gallery is a plain swipe strip (test point 7 passes on live, phone + desktop), profile: phone number card near the
  top, form first, quests/badges/invites after it. Migration 20261129010000: members who requested, are waitlisted or
  confirmed get "New date or time" when an event is rescheduled (checked in a rolled-back transaction).
- Migration 20261129020000: database messages say "minglos" (2 functions rewritten, 0 old-name messages left).
- Reschedule notification checked live 29 Nov: user request on Run Club 2 Dec, event moved +30 min in the database
  (same change an approved admin reschedule makes): only the user got "New date or time" (and "request received"),
  event page showed 7 am. Time put back (no second notification), request and 2 notifications removed, 0 requests left.
  The admin "Reschedule" button itself was not used: it goes to the friend admin for approval.

- 29 Nov (3195d7f, 7120e8c): short profile (phone page 4236px -> 2743px: top row photo/name/score ring, folded
  "what's left", About you + Contact cards, private extras folded, one house-rules tick, quick wins and badges folded);
  footer WhatsApp community "announcing soon"; point 31 (IST date boxes, Reset for booking close, Hinglish errors);
  point 32 (migration 20261129030000: no rating your own hosted/created plan; checked in a rolled-back transaction).
- Next: point 33 (admin tabs easy on phone). Point 31 error messages not yet seen in the browser.

- 29 Nov: point 31 checked live as admin (Hinglish date errors, Reset clears booking close; nothing saved).
  Point 33 partly: all 10 admin tabs open on phone, no errors, no sideways scroll, clear empty-list messages.

- 29 Nov: footer Instagram -> instagram.com/minglos.in (68bb500). SITE MOVED to https://minglos.in (3e47996): GoDaddy DNS
  (4 GitHub A records, www CNAME, GitHub TXT verified), Pages custom domain + HTTPS, build without /meetra (local dev stays
  /meetra), sw.js/manifest work at either base, functions admin-push/payments/wa-login redeployed (CLI needs --workdir with a
  clean config.toml: repo config.toml has old "inbucket"). Search Console verified, sitemap submitted (Success).
  Google login on minglos.in goes to Google directly (4bbbed6, id_token + signInWithIdToken) so Google shows minglos.in, not
  supabase.co. Checked live: host account login, same old account, host desk 14 live. Admin and user login on the new domain
  not checked yet. For "minglos" on Google's screen: brand verification needs a Privacy Policy page (not built yet).
  Payments tab (0693b1e) was built in a separate session.

- 29-30 Nov: point 33 admin buttons tested on minglos.in (TESTING.md). BUG-4..7 fixed and checked live (55992e9).
  Host applications: ONE main admin approves, host active at once (fcee645, migration 20261129060000). Add host / edit /
  deactivate / remove still need the other admin. Migrations are applied with a node script (see TESTING.md); only 7 of 49
  are recorded in supabase_migrations.schema_migrations (history was never kept). Claude may switch accounts itself with
  "Continue with Google" in the pane (owner's OK, 30 Nov); never type a password or code.

- 30 Nov: main admins independent (fa2676f, every admin change live at once, FYI to the other admin). Events:
  date order, start-end, date filter, bulk active/inactive (bookings block hiding), auto refresh, history (1a6ea28).
  Admin Events redesign (32038ba): one list by day, tabs Live/Hidden/Drafts/Over/Cancelled/Templates, needs-attention
  chips, filters behind one button, tap = event panel; Templates = all 73 event types (photo folders). "73 events
  missing" was the 51 types that had no example plan; nothing was deleted (26 'deleted' log rows were templates
  switched off by the friend). GTA-Goat folder is empty, so it is not on the live site until it has a photo.
  Point 8 (host-assigned notice at a chosen time) planned, NOT built: owner said later.

- 30 Nov (owner-approved, irreversible): ALL accounts except the 2 main admins deleted (13 accounts incl. the old test
  host + member accounts, 4 host profiles, 7 host applications, 4 payments + 2 refunds, 14 admin requests they made,
  175 notifications); 18 events now have no host; everyone logged out. Backup: .backups/2026-11-30-delete-users (git-ignored).
  npm run test:db uses the deleted host/member/sub-admin accounts: it must be rewritten before it can run again.
  Also: notification titles name the event (no REQ codes); Dashboard "Refresh everyone's cache" (5293387).

NEXT IN A NEW CHAT (owner's order):
1. Point 33 fully: as admin, press EVERY button in every admin tab (Dashboard, Approvals, Events incl. add date,
   reschedule, location, assign host, inactive switch, Hosts, Seat requests approve/waitlist/decline, Door, Interest,
   Brands, Team, Activity), phone + desktop. The owner says the friend admin agreed to test approvals; never act as him.
   Restore or remove everything a test creates. Note: REQ-1113 (owner made melodymodi a host) is the owner's real request.
2. Owner's todo (not code): Gmail support.minglos@gmail.com + app password -> Supabase SMTP; domain within the hour,
   then move the site to the domain, Supabase/Google URLs, Google brand verification; Meta WhatsApp later.

Owner's questions to answer first (think like a user):
- Why only 2 events to pick: 20 of the 22 example plans are switched OFF in the admin Event library (public.hidden_templates
  has 20 rows). Admin turns them on in Events > Inactive tab (switch). Then the host can pick them. Goal: 2-3 events per day.
- Admin adding an event or assigning a host goes to the OTHER main admin (akash) for approval (maker-checker), so it waits.
  Host proposals need only one admin. Check and explain; decide if one-admin approval is fine for adds/host changes.
- All events are paid, so the seat-request chain opens payment. Make some events free to test requests and notifications.
- Logged-out visitor: check what they see and must not see (no private data, no admin/host items, request asks to log in).

Next (in order)
0. Seat request chain on a real event: every event is paid (Rs 99 / 299), so a request opens payment, not tested. Decide: one free event, or test payments.
1. (replaced by the UI way above) Step 3: npm script `seed:week` (web/tests/seed or web/scripts): 7 events, one per day from tomorrow (IST), built from the
   hidden templates in web/src/lib/data.ts (TEMPLATES, Ahmedabad/Jaipur variants), host_profiles #23, approved + is_active,
   house rules and Maps link filled, booking open until start; re-runnable, only touches events it created (mark them, e.g. a
   fixed blurb marker or created_by). No QA_ or "test" words. Report: two-person approval bypassed for this setup.
2. Step 4: verify in the browser pane with Google login (owner clicks Google himself if asked): admin shujain19 (dashboard,
   Events dates), host shubhamdangii19 (host desk 7 events), user shubham19dangi (Explore, request a seat, host/admin see it,
   notifications, cancel and remove the request, logout/login bottom bar). Phone + desktop sizes.
3. Step 5: CLAUDE.md + docs/PRE-LAUNCH.md: QA accounts gone, tests use the 3 real accounts with Google login, no QA_/test data,
   remove anything a test creates. Commit, push, wait for deploy.
4. Profile for every role (owner request): make it short and simple, and add an optional phone number field (no verification).
   Keep CONFIG.mobileVerification for verification only; the plain number field must show even when it is false.
5. House rules (owner decision): house rules apply to everyone; show/accept them for every event (host event form + event page).
6. Then points 31, 32, 33, audit #4 #6 #7 #9, and older points 1, 2, 4, 6, 22, 23, 25, 11, 12, 13-21, 3, 7-10.

Needs your decision
- Re-create the 8 "Rooftop Open Mic" drafts from the audit log? (deleted by mistake, see above)
