# Canonical migration reconciliation — 10 December 2026
Review only. No production authorization. Canonical 46-entry database-plan.json remains byte-identical to 31a10138e5a5b75deabecd41d14853c000076f43.

## Crosswalk
- Alternative entries 1–42 correspond to canonical 1–42. 06 and 23 retain hosted-compatible behavior (06 differs by comment; 23 matches exactly).
- Alternative 43 foundation ACL: not represented in canonical manifest; hosted read-only pg_class ACL review showed excess TRUNCATE/REFERENCES/TRIGGER privileges for service_role on four foundation tables. Proposed additive least-privilege repair retains SELECT/INSERT/UPDATE.
- Alternative 44 website lifecycle: canonical 46 matches SQL behavior (comment difference only).
- Alternative 45 AI expense admission: canonical 43, identical hash.
- Alternative 46 lifecycle handoff: canonical 44 has no website consent/review checks. The reviewed alternative adds those checks to both individual tasks and aggregate cohorts; because it depends on canonical 46, replace only the existing function after 46, without recreating the receipts table. Preserve its invoker execution and service-role restriction.
- Alternative 47 contextual news: canonical 45, identical hash.

Candidate docs/recovery/af-dec10-reconciled-acl-lifecycle-review.sql combines the two outstanding changes in a transaction. CI applies it only after the canonical manifest to disposable databases. Test both website consent withdrawal and removal/relink, eligibility of unaffected source, regression of generic lifecycle cohorts, and least-privilege grants. Original manifests and historical branch evidence remain intact. A future canonical migration must be created with the approved migration workflow, checksum and exact reviewed revision, with separate restored-snapshot rehearsal and hosted gate. Do not execute this document against hosted databases. No automated erasure or privacy certification. External processors, retention, Netlify and production authorization remain separate.
