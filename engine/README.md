# Autonomous Execution Engine — Phase 1 (dry-run only)

## Purpose
Separate the control plane (AskFrankie OS) from a portable execution worker. This is a standalone prototype, not a deployed agent, provider integration, or production-ready multi-tenant queue. No database changes, credentials, network calls, AI requests or live marketing actions are needed. Netlify's existing build remains unchanged.

## Local validation
Node.js >=20. Run `npm test` from the repository root.
Create a private spool outside the repository and outside public/ or dist/. Use a dedicated OS account. Example for client 000:

```sh
export AF_ENGINE_CLIENT=000
export AF_ENGINE_SPOOL="$HOME/.local/state/askfrankie-engine"
umask 077
mkdir -p "$AF_ENGINE_SPOOL/000/inbox"
printf '%s\n' '{"id":"demo-1","clientId":"000","action":"content-plan","mode":"dry-run"}' > "$AF_ENGINE_SPOOL/000/inbox/demo-1.tmp"
mv "$AF_ENGINE_SPOOL/000/inbox/demo-1.tmp" "$AF_ENGINE_SPOOL/000/inbox/demo-1.json"
node engine/execution.mjs --once
cat "$AF_ENGINE_SPOOL/000/results/demo-1.json"
```

Omit --once for a local worker polling every five seconds. This does not schedule actual marketing work. Submit jobs atomically using temporary files and rename; job IDs must be unique per tenant. Do not edit an accepted job. The result file is the idempotency marker. Result files must be retained for as long as duplicate jobs may arrive. Only a trusted OS operator may write the spool; it is not a security boundary between mutually untrusted tenants. Never expose it via HTTP. A worker lock prevents concurrent batches per tenant; after an abnormal termination, verify no worker is running before clearing a stale lock. No automated lock reclamation in phase 1.

## Deployment gates
1. Run regression tests and review the existing social automation branch and Toolkit inventory before merging; reuse existing adapters instead of duplicating them.
2. Stage on existing infrastructure where supported, or a dedicated non-root Linux service with restricted filesystem, network denied, resource caps, restart backoff, log rotation and monitored disk usage. No VPS procurement until a measurable runtime requirement is demonstrated. Do not put credentials in the public repository.
3. Replace the local spool with a durable authenticated queue using server-side tenant identity, scoped credentials, leases, bounded retries, dead-letter queue, idempotency keys, quotas, signed approvals and audit trail. Validate in a non-production environment. No schema change while database restoration is underway.
4. Integrate read-only provider adapters one at a time; measure latency, throughput, failure rate, per-client AI and infrastructure cost. Validate tenant isolation with distinct service credentials.
5. Enable only explicitly approved real actions after testing. Founder gates for publishing, outreach, advertising budgets, credential and production changes remain fail-closed. Client 000 accounts may never be used for other clients.
6. Connect the OS dashboard to queue status and execution evidence; add health monitoring, emergency stop and rollback. Budget caps must be enforced server-side, not supplied by an untrusted job. Existing ChatGPT development/intelligence schedule remains separate until proven replacement is approved.

## Acceptance criteria for phase 1
- Valid dry-run job yields a durable simulation result and zero external cost.
- Cross-client, malformed, unknown action and live requests fail closed.
- Publishing, outreach, advertising spend, production and credential changes stay blocked regardless of caller-supplied mode.
- Reprocessing the same ID does not create another outcome.
- Existing build/test and production behavior remain unchanged.
- No claims of actual AI agent operation until adapters, production configuration and end-to-end execution are verified.

## Cost decision
Phase 1 adds no paid service. A VPS is an optional deployment target, not a requirement. Compare incremental hosting/monitoring costs against the existing AI/infrastructure budget; select only after measuring workload. Future model and third-party API usage are separate variable costs.
