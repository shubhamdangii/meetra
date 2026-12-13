# Event share metadata (Cloudflare Worker)

GitHub Pages serves the same exported event HTML for every query string. The Worker
adds fresh Open Graph and Twitter tags to that HTML for public approved events,
using the current anonymous Supabase catalog. It does not change event URLs,
authentication, seat requests, payment, database permissions or the website UI.

## Test
`node --test edge/event-preview/worker.test.mjs`

## Deployment prerequisites
- Confirm who manages minglos.in DNS. If Cloudflare is already the authoritative
  provider, confirm the GitHub Pages DNS record supports proxying and TLS is Full
  (strict). If it is not, plan a DNS migration separately; do not change nameservers
  without explicit owner approval, record backup, and mail/domain verification.
- Create a Worker using worker.mjs as an ES module; set SUPABASE_ANON_KEY to the
  current project's public anon/publishable key. Never configure service_role.
- Establish route `minglos.in/event/*` only (not the whole domain). Origin remains
  GitHub Pages. Do not enable caching for this route.
- Validate before enabling: test a public free and paid event, invalid ID, cancelled
  and draft IDs, non-live city, and database outage. Missing or invalid rows retain
  the generic origin document. Confirm actual cover URLs load publicly.
- After enabling, inspect the raw response HTML for two different existing URLs:
  exactly one each of og:title, og:description, og:image and og:url; values must
  match each particular event. Test the normal page and a newly shared link in
  WhatsApp. Existing WhatsApp previews can remain cached by Meta.
- Rollback: remove the Worker route; no data migration or frontend changes required.

Local tests use a mocked HTTP origin and rewriter adapter, not the production edge
runtime. Actual Worker HTML rewriting, DNS/TLS, and WhatsApp preview rendering
require deployment-stage verification.
