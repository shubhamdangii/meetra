# Reference UI, event-first staging candidate, 31 December 2026

Owner authorized implementation and staging deployment after reviewing the local design. Latest priority: event page first, then remaining customer pages individually. Production and all staff workflows remain outside this UI pass.

Changed: phone event gallery when real public previews exist, summary, Details/The plan/FAQs navigation, horizontal agenda, compact outlined/notched More plans tickets. Existing event data, booking form, request/payment states, venue and attendee eligibility remain in their original components. Shared mobile chrome restores the reverse header curve, removes excess menu glass, and uses horizontal footer link rows with legal links under Help.

| Check | Result | Evidence |
| --- | --- | --- |
| TypeScript and static export | PASS | Local build, 134 pages |
| Unit suite | PASS, 133 passed, 1 skipped | npm run test:unit |
| Event widths 320,390,430,768 touch,1024 touch,1366,1797 | PASS | scripts/ui-ux-audit.mjs, Simple event detail at |
| Full Pixel 7, normal and 1400ms delayed API responses | PASS, 2 scenarios | scripts/reference-event-audit.mjs, native touch, photo viewer, tabs, single booking form, console, overflow |
| Local headed iPhone 13 WebKit | BLOCKED | Official browser cannot load nghttp3.dll on this Windows installation. Previous CodeIntegrity investigation identified Windows signing policy. No security settings changed. |
| Linux official WebKit and complete staging browser gates | PENDING | Separate no-deploy CI candidate |
| Public staging deployment | PENDING | Release only after candidate checks |
| Host proposes/edits, admin approves/assigns, member requests, host approves, cancellation/payment | NOT TESTED with real accounts | UI-only scope, no real data mutations or notifications to Akash. Existing synthetic booking suite remains a release gate. |

Screenshots and console records for local checks are in the session outputs/staging-implementation folder. Fixture data only exists in intercepted local browser responses and is never written to Supabase.
