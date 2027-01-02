# UI handoff

Before every UI change, inspect the matching screenshots in https://github.com/shubhamdangii/minglos-ui-reference under ayvro/mobile/detailed and ayvro/mobile/signed-out, then the relevant feature folder. Check the current layout and states against them. Use the shared Geist type scale, 4/8 px spacing and 44 px controls. Test narrow mobile and desktop, including mixed host and admin access. Record the reference paths and checks in the handoff. Never commit account screenshots or personal data.

## Current pass

Reviewed ayvro/mobile/detailed/06-profile-and-settings/signed-in--redacted-member-profile-viewport.jpg and ayvro/03-event-and-booking/screenshots/14-request-plan.jpg. Use existing city and role permissions. Three interests use the existing three_words field. Plan area, group size and vibe are stored in the request description. No payment or security policies change.

## Verification

Based on a260de492512. Production-format static build passed. Isolated browser checks passed for the two-person fee and transient contact recovery (360, 1280), profile and plan request (390, 1280), unverified email gate, four cross-city cases, mobile admin inbox fallback, mixed-role templates (74 at 390 and 1280), admin/profile navigation, monthly themes and merchandise retirement. MFA retry, unlock, expiry and ordinary member denial passed with mocks. Review live timings and real device push delivery separately. No real accounts, charges or database writes were used for these checks.

Authentication uses the session ID for session ownership and me().id for the private member row. Maintain that distinction. Keep the booking return URL until verification finishes.
