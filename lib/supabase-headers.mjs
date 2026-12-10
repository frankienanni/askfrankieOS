// Server-only. Supabase opaque API keys are not user JWTs.
// Never log a key, convert a publishable key into privileged credentials,
// or retry with a different key after an authentication failure.
export function serverKeyHeaders(key){
 if(typeof key!=='string'||!key||key.length>16384||/\s|[\x00-\x1f\x7f]/.test(key)||key.startsWith('sb_publishable_')||(key.startsWith('sb_')&&!/^sb_secret_[A-Za-z0-9_-]+$/.test(key)))throw Error('Invalid server database credential');
 // Preserve existing legacy-key configuration. The gateway validates its signature
 // and role. This helper never treats unverified JWT claims as authorization.
 return {apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})};
}
