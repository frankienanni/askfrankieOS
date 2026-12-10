# Integrated Lifecycle release candidate — 10 December 2026

This branch is descended from the green Lifecycle revision 8e0c83f421fa02b0655c14cbd95497be53f1a04e and includes the #2 -> #9 -> #10 -> #12 stack. It is a single review target, not a production merge. Existing PRs remain open for traceability. The website integration (#3) remains a separate coordinated release.

## Read-only production reconciliation
OS project cvkoygnpswtqljgjafgz: active PostgreSQL 17.12. On 10 December the four foundation tables had zero rows, the public schema also contained leads, Auth had one user, migration journal contained only 20261130204245 stage_shared_website_leads. No tenant/workflow/Customer 360/lifecycle tables exist yet. Prior isolated restore on 9 December was reported successful for both projects. A later private empty af-client-assets bucket was observed in the OS database (created 9 Dec 20:56:59 UTC); the earlier backup had no bucket. The migration already inserts this bucket idempotently and forces private visibility. CI now reproduces this pre-existing bucket. Preserve it; refresh the backup/recovery evidence and check current schema before any production change. No data or credentials exported here.

## Staging checks
- Existing native PostgreSQL 17 integration tests, full manifest verification and isolated dump/restore.
- Chromium browser test uses real workflow DOM with synthetic API responses. No authenticated production session; not a hosted Netlify E2E claim.
- Separate GDELT public source test uses one real, bounded unauthenticated read, no customer context, provider spend, or DB write. If it fails, leave public source flags disabled and inspect HTTP status; never substitute news tone for population sentiment.
- Social listening: current aggregate evidence intake remains available. Do not scrape platforms or activate unlicensed commercial API access. Approved aggregate sources and first-party data may be recorded using existing Audience Intelligence; verify scope, lawful basis, sample, and relevance. Automated third-party sentiment ingestion requires authorised provider, data/terms review and a separate read-only live check.
- No production flags, environment, database migrations, credentials, spend, external messages or deployment changed by this branch.

## Cutover prerequisites
1. Exact candidate CI and browser checks green. Inspect live-source result separately before enabling that provider.
2. Fresh restore-tested backup of OS and affected website; reconcile changed bucket and journal, plus restore material and permissions. Confirm intended production release window.
3. Disable legacy writers/workers and prevent new writes during coordinated database migration and application deployment. Existing Netlify control-plane access must be verified; do not assume GitHub merge can safely stop the old functions.
4. Apply only pending hash-bound migrations, in order, and verify schema and grants; deploy matching OS/website revisions, founder authentication, Client 000 tenant and consent bridge. Keep AI execution, external action and new collection flags off until validated.
5. Controlled activation per client, current approved budget and service entitlement. Any failure: stop and follow documented coordinated recovery. Do not reset the production database or invent migration history.

## 10 December coordinated release reconciliation
Founder confirmed fresh encrypted logical archives, 3/3 SHA-256 checks each, separate local PostgreSQL 17 restores with exit 0, OS counts 0|0|0|0|0|1|0|1, website 0|0|0|0. Read-only hosted count checks match those snapshots. This evidence is scoped to the archived schemas and counts, not a full managed platform backup.
Website PR #3 is already merged. Website main now contains seven migrations and protocol 2 exports; old protocol 1 is refused. Reuse existing reviewed candidate code and append OS migration 46 for persistent cursor, correction, removal and privacy review. Keep both lifecycle bridge flags off until the paired release is validated, key rotation and privacy review/retention approved.
Hosted OS Storage now contains the exact required restrictive policy and private bucket; Auth schema usage and session column grantability verified as postgres. Use the hosted-compatible migration 06 and 23 derivatives (not experimental default-deny). They fail closed rather than attempting to modify managed-schema ownership. Neither migration is yet applied, so their pre-release manifest hashes are updated. No database changes in this commit.
Cutover still requires effective legacy writer and old deployment access isolation, current hosted settings and secrets review, production migration journal verification and compatible deploy. Do not equate preview or local test with hosted authenticated E2E. No paid resource or external action authorized.
