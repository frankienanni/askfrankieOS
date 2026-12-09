# Portable workflow runtime (development only)
The existing Netlify workflow worker already schedules draft generation every ten minutes. It uses the existing database claim, approved client profile, entitlement, model route, budget reservation and founder review state. The saved 37-workflow LLM Toolkit is a catalogue of guidance; it is not an executable agent installation.

The new external entry point uses that same workflow rather than the separate filesystem-spool simulation in PR #4. It does not activate social publishing, advertising, outreach, development deployment or other workers. No production database migrations or environment changes are part of this proposal.

## Runtime selection
Unset AF_EXECUTION_RUNTIME (or set netlify) to preserve existing behavior. External execution requires AF_EXECUTION_RUNTIME=external, AF_EXTERNAL_WORKER_ENABLED=true, AF_WORKFLOW_ENABLED=true and all existing DB/provider controls. The portable runner is node scripts/execution-worker.mjs --once for a single tick; without --once it polls every ten minutes. It exits on disabled/configuration failure, failed job or uncertain exception. Do not configure automatic restart on failure until uncertain calls and running jobs are reconciled. Use a dedicated least-privilege service account, protected credentials, restricted network and monitored logs.

## Release gate
Use an isolated staging database and synthetic tenant data only for initial verification. Verify the current claim SQL and migration compatibility, actual permissions, quotas, secret scope, DB recovery and provider cost before setting any flag. Never copy production service-role secrets to a new host as an incidental test. The mode selector is a local environment guard, NOT a distributed lock: stop/disable Netlify workflow scheduling and confirm in-flight jobs have finished before starting the external worker, then verify only one runtime is active. Reverse this sequence for rollback. Other existing workers remain unchanged. No paid infrastructure until the current scheduled worker has a demonstrated limitation. Existing toolkit instructions remain role guidance; executable third-party adapters need separate review and explicit authorization.

## Verification
Run npm test, npm run build and node --check scripts/execution-worker.mjs. Tests use dependency injection; no live provider calls. Measure queue delay, completed drafts, uncertain failures, actual token spend and founder review workload in staging before any deployment.
