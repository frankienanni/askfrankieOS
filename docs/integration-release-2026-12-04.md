# Integrated OS release — 4 December 2026

The development branch incorporates main's approved branding. The four UI
conflicts across OS and website have been resolved without dropping the tenant
features or the localized enquiry form. This is a release candidate, not a
production deployment.

## Verified configuration

| System | Project | Observed state |
| --- | --- | --- |
| OS | `cvkoygnpswtqljgjafgz` | Active, PostgreSQL 17.12; four empty OS foundation tables plus empty legacy leads |
| Website | `clzuuhnlpbqkdvwouuxe` | Restored after founder-authorized pause of Berserk; active, PostgreSQL 17.12; one empty leads table |

Netlify OS now has `OWNER_USER_ID` in the production context, derived from the
confirmed existing owner's Auth identity and checked against `OWNER_EMAIL`.
The identifier is not an API credential. No new principal or social permission
was created. A deployment is still required for new Functions configuration.

## Database release procedure

1. Run `npm run preflight`. `database-plan.json` fixes the target, PostgreSQL
   major, migration order and full SHA-256 of every source file. It performs no
   database writes. Do not copy SQL test fixtures or synthetic clients to live.
2. Obtain a fresh PostgreSQL 17 backup through an authorized connection and
   verify a restore in an isolated database. Include required roles, policies,
   functions, Storage and Auth recovery material through their supported secure
   mechanisms. A source ZIP or a public-table JSON export is not a full database
   backup. Record the backup and tested recovery point before proceeding.
3. Read the actual Supabase migration journal and schema. Export the
   `list_migrations` result as JSON and run
   `npm run preflight -- --history /absolute/path/history.json`.
   The pending list carries stable names plus full source hashes for
   `apply_migration`. Completed one-time SQL must not be replayed. A changed
   applied hash or a gap fails the preflight; resolve it explicitly rather than
   inventing migration history. Reconcile any manually installed objects first.
4. Coordinate the production application release with schema changes. Stop
   legacy writers and workers for the cutover: `tenant-isolation.sql` makes
   tenant IDs mandatory, while the old main worker does not provide them.
   Apply each pending migration through Supabase's migration mechanism, which
   journals successful applications. After an interruption, refresh the journal
   and resume only pending entries. Check the actual schema before retrying an
   ambiguous provider response. Do not stamp a failed migration as complete.
5. Deploy the reviewed compatible revision under the existing release gate;
   verify founder login with the real confirmed identity, Client 000 binding,
   cross-tenant denials, RPC grants and schema cache. Keep external execution,
   AI worker, tracking and publication flags disabled until individually tested
   and authorized. Restoring an old application alone is not a safe rollback
   after tenant constraints have changed; use the tested coordinated recovery.
6. Re-run security, performance and health advisors. Verify website enquiry
   receipt, authenticated export/import, retry deduplication and consent/deletion
   reconciliation before relying on the bridge for real personal data.

## Validation and remaining dependencies

The original SQL integration assertions and a clean 42-file manifest install
were exercised locally on PostgreSQL 17.5 through PGlite. This is useful SQL
validation, not a hosted Supabase/PostgREST or native Docker restore test.
CI now uses native PostgreSQL 17 to match production's major version and runs
on development pushes. Check the exact release commit's CI results.

The paired website candidate includes optional read-only calendar availability,
with the existing booking URL/email route retained. ChatGPT's Calendar connector
does not supply Netlify OAuth credentials. Verified social tokens, Google offline
authorization, shared bridge secrets and deployment-specific abuse controls
remain prerequisites; their absence must not be reported as a working live
integration. No paid upgrade was made.
