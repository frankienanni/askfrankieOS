# Storage default-deny experiment — AF-DEC-004 follow-up

**REVIEW ONLY. No production authorization. The restrictive release plan remains authoritative.**

Hosted read-only evidence (9 Dec 2026): private `af-client-assets` exists; zero Storage policies; both `storage.buckets` and `storage.objects` RLS enabled; ordinary roles lack ownership/bypass and TRUNCATE; `service_role` can read bucket metadata and has existing bypass. SQL Editor and connector use nonowner postgres. Supported owner path for creating the restrictive policy is unresolved. The dashboard policy builder did not produce the required restrictive ALL policy. Do not change ownership, grant managed-role memberships, bypass RLS or add permissive policies as workarounds.

## Experiment

Alternative 06 is an independently hashed derivative; all other 43 payloads are unchanged. `experimental-execution-plan.json` is separate from the authoritative manifest and requires explicit experimental selection. Both preflight checks reject an absent/public bucket, nonzero Storage policies, disabled RLS, dangerous role membership or selected dangerous privileges. No managed Storage write is made by the candidate. A server-only SECURITY INVOKER RPC reports `restrictive`, `default-deny` or `unsafe` using live metadata. It grants no managed privilege. It accepts only the exact restrictive policy alone or zero policies across Storage (deliberately conservative; additional unrelated policies stop asset operations). The standalone guard SQL is for review of a future restrictive-path addition; it is embedded in the experimental derivative, so do not execute it again after alternative 06. It is not part of the current strict plan. The main release plan remains byte-identical.

Founder upload/read/list, customer portal download, new portal asset shares and asset-bearing backup reads invoke the guard. `AF_ASSET_ACCESS_ENABLED` must explicitly equal `true` and `AF_STORAGE_POLICY_MODE` must explicitly equal the returned mode; errors or unknown values fail closed. No caching. Downloads recheck before returning bytes. Existing server identity/membership/entitlement, tenant UUID path and integrity checks remain; founder reads also verify returned row identifiers. Existing non-asset modules retain their previous gates. A failed post-write check may leave an object requiring reconciliation; never silently retry or delete it. The existing OS per-file 2 MiB bound remains; the dashboard Free limit is not an increase to OS limits.

**Important security boundary:** zero policies plus RLS deny normal direct access *at that instant*. An administrator or privileged integration can add a permissive policy, change RLS or the bucket, then direct API requests can bypass the OS entirely. Per-operation checks are not atomic with the Storage API and do not prevent those direct requests or detect every transient change. No equivalence to the restrictive policy is claimed. Native experiment deliberately tests that a newly permissive policy allows direct fixture reads while the guard rejects the configuration. An empty bucket with assets disabled is the safest interim configuration. Do not enable either asset flag in production without a separately approved release and security review. Prefer supported restrictive policy administration; if unavailable, keep actual asset ingestion disabled unless a distinct, documented security architecture/risk decision and hosted tests are approved. Do not call this roadblock closed solely from these tests.

## Synthetic validation

From the OS checkout, with a preinstalled local postgres:17 image, no DOCKER_HOST/CONTEXT override:

```
npm run preflight
node scripts/release-review.mjs
npm test
npm run build
node scripts/validate-release-candidate.mjs
node scripts/validate-release-candidate.mjs --experimental-default-deny
```

Both native modes use disposable randomly named, network-none containers without production mounts, secrets, database URLs or ports. Experimental fixture reproduces hosted role characteristics and tests private/default-deny, RLS drift, direct access drift, guard ACL, unsafe TRUNCATE grant, restrictive classification, 44 migrations, privacy regression, source preservation and dump/restore. Do not run the SQL derivative on either hosted database. A separate exact-history review, recovered clone rehearsal, real Auth/REST/Storage/portal E2E and independent security review are needed. Production key rotation, remaining privacy/retention work and coordinated release approval remain open. Verified 9 Dec backup reports prove the prior logical restore, not this new SQL plan. Website unchanged.
