# Social automation phase 1 — founder pilot
This is a draft integration, not a production release. The existing main deployment is unchanged. No credentials in Git, no unattended contact outreach, no paid ad changes.
## Setup
1. Run npm test and npm run build on this branch. Review migration supabase/social-automation.sql; back up database, apply to a staging Supabase project first. Existing OS tables remain unchanged.
2. Connect a professional Instagram account using Instagram Login in Meta app dashboard. Obtain authorized token with instagram_business_basic and instagram_business_content_publishing. Confirm API version and account ID. Complete any required Meta app review before live use.
3. Netlify function-only environment: existing SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, OWNER_EMAIL; new AF_IG_API_VERSION, AF_IG_USER_ID, AF_IG_TOKEN. Keep AF_IG_ENABLED=false or absent until approved test. Configure separate staging credentials where possible. Do not expose keys in frontend or commit them.
4. Sign in, verify CRM & social panel, create a draft with a public HTTPS JPEG or Instagram-compatible MP4, verify scheduled time and content. Enable AF_IG_ENABLED=true only for live test. Explicitly approve one test post. Worker runs every 5 minutes UTC, one job per invocation; Meta processing adds latency. Verify media ID and actual post. Turn off flag to pause scheduled processing; an in-flight call may finish.
5. Jobs in uncertain or stale running state require manual reconciliation with Instagram; never blindly resubmit. Waiting jobs may be cancelled before next claim, not after worker claims. Do not manually requeue unknown writes. Store client credentials separately before expanding beyond founder account.
## Attribution
Record incremental events, not repeated cumulative totals. Use stable source refs. Cost and sale amounts are EUR; other values are integer counts. Sale means revenue not number of sales. Use consistent campaign IDs/UTM values. Summary covers at most 1,000 most recent rows, all time within that selection, not a complete period report. Lead status does not automatically create conversion events. Recommendations are conservative rules, not statistical proof. No spend is changed.
## Release gates still open
- Staging DB migration, Node tests, Netlify build/deploy, live Instagram test and account token management.
- Video renderer (FFmpeg/TTS/assets, worker/storage), other social adapters, inbound webhook verification and reply policy, consented inbound lead capture/booking and deduplication, automatic platform analytics ingestion, campaign-level budgets and spend/approval rules, client isolation & retention policies.
- Test each API with authorized accounts, measure costs, verify account separation, add rate limits & monitoring. No fully autonomous execution yet.
Official docs: https://developers.facebook.com/docs/instagram-platform/ ; https://docs.netlify.com/build/functions/scheduled-functions/
