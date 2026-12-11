// Standalone, simulation-only execution engine. No network or provider access.
import { mkdir, readFile, readdir, rename, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const safeActions = new Set(['health-check', 'content-plan', 'analytics-plan', 'platform-review', 'backup-plan']);
const gatedActions = new Set(['publish', 'outreach', 'ad-spend', 'production-change', 'credential-change']);
export function evaluate(job, tenant) {
  if (!job || typeof job !== 'object' || Array.isArray(job) ||
      typeof job.id !== 'string' || !ID.test(job.id) ||
      typeof job.clientId !== 'string' || !ID.test(job.clientId) ||
      job.clientId !== tenant || typeof job.action !== 'string' ||
      Object.keys(job).some(k => !['id','clientId','action','mode'].includes(k))) {
    return { status: 'rejected', reason: 'invalid-job-or-tenant' };
  }
  if (gatedActions.has(job.action)) return { status: 'blocked', reason: 'founder-gate-no-live-execution' };
  if (job.mode !== 'dry-run' || !safeActions.has(job.action)) return { status: 'rejected', reason: 'unsupported-action-or-mode' };
  return { status: 'simulated', reason: 'no-external-action-performed', estimatedExternalCostCents: 0 };
}

export async function runOnce(root, tenant) {
  if (typeof tenant !== 'string' || !ID.test(tenant)) throw new Error('Invalid tenant');
  const base = join(resolve(root), tenant);
  const inbox = join(base, 'inbox'), results = join(base, 'results'), lock = join(base, 'worker.lock');
  await mkdir(inbox, { recursive: true, mode: 0o700 });
  await mkdir(results, { recursive: true, mode: 0o700 });
  // Single worker per tenant. A stale lock requires operator review.
  await mkdir(lock, { mode: 0o700 });
  try {
    let count = 0;
    for (const entry of await readdir(inbox, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const id = entry.name.slice(0, -5);
      if (!ID.test(id)) continue;
      const src = join(inbox, entry.name), dest = join(results, entry.name);
      try { await readFile(dest); continue; }
      catch (err) { if (err.code !== 'ENOENT') throw err; }
      let outcome;
      try {
        const job = JSON.parse(await readFile(src, 'utf8'));
        outcome = job?.id === id ? evaluate(job, tenant) : { status: 'rejected', reason: 'filename-mismatch' };
      } catch {
        outcome = { status: 'rejected', reason: 'unreadable-job' };
      }
      const result = { id, clientId: tenant, ...outcome, processedAt: new Date().toISOString() };
      const temp = dest + '.tmp';
      await writeFile(temp, JSON.stringify(result) + '\n', { mode: 0o600 });
      await rename(temp, dest);
      count++;
    }
    return count;
  } finally { await rm(lock, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const tenant = process.env.AF_ENGINE_CLIENT;
  const root = process.env.AF_ENGINE_SPOOL;
  if (!tenant || !root) throw new Error('Set AF_ENGINE_CLIENT and AF_ENGINE_SPOOL');
  let stopping = false;
  process.on('SIGINT', () => { stopping = true; });
  process.on('SIGTERM', () => { stopping = true; });
  do {
    const count = await runOnce(root, tenant);
    console.log(JSON.stringify({ event: 'dry-run-tick', count }));
    if (process.argv.includes('--once') || stopping) break;
    await sleep(5000);
  } while (!stopping);
}
