// Shared runtime selector: unset preserves the existing Netlify deployment.
export function runtimeMode(env) {
  const mode = env.AF_EXECUTION_RUNTIME;
  return mode === undefined || mode === '' ? 'netlify' :
    ['netlify','external'].includes(mode) ? mode : 'invalid';
}
export async function executionTick({target, env, configured, run}) {
  const mode = runtimeMode(env);
  if (mode === 'invalid') return {state:'configuration_missing'};
  if (mode !== target || env.AF_WORKFLOW_ENABLED !== 'true') return {state:'disabled'};
  if (target === 'external' && env.AF_EXTERNAL_WORKER_ENABLED !== 'true') return {state:'disabled'};
  if (!configured()) return {state:'configuration_missing'};
  // The existing workflow owns DB claim, entitlement, budget and review gates.
  // Never automatically replay an ambiguous provider/database call.
  return run();
}
