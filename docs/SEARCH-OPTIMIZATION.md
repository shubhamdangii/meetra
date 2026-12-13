# Minglos search readiness
The technical SEO foundation has been extended with public meetup guides, semantic page and listing metadata, and optional llms.txt navigation. The optional file is not required by Google and does not guarantee citations. Only public event data is exported. Never put exact protected venue information, booking data, or other private content in the public catalogue or schema.

## Release checks
- Run Node 24.24.0 typecheck, unit tests, full static export, and `node scripts/search-export-audit.mjs out staging` in the isolated staging build.
- Run staging public page, mobile layout and authenticated role regression. Staging must have noindex/nofollow, robots denying crawling, an empty sitemap, separate backend, no real payment.
- Apply `20261213110000_search_experience_analytics.sql` only after confirming that `20261213100000_site_usage_analytics.sql` exists, using the correct environment. The additive migration preserves the old RPC signatures. Apply and verify staging before production.
- In production, use the same search export audit in production mode and check deployments. Search metrics are anonymous aggregate telemetry, not audited booking totals; counts may be incomplete or spoofed by clients. Treat referral counts as observed, not total attribution. CLS units are score × 1000. Existing interaction duration is a proxy, not official field INP.
- After deploy, verify Google Search Console URL Inspection, sitemap and event Rich Results. Monitor mobile LCP/INP/CLS field data where available. Check navigation and event listings from Search. Submit Bing sitemap and test AI search results manually. Avoid promising ranking or indexing or adding unrelated keywords and fabricated ratings.
