// Server-only Supabase API key adapter. User session JWTs are handled separately.
// New opaque secrets use apikey only; preserve legacy JWT compatibility during cutover.
// Never log or expose the configured key.
export function supabaseServerHeaders(key){
 if(typeof key!=='string'||!key||key.trim()!==key||/[\s\x00-\x1f\x7f]/.test(key))throw Error('Server API key unavailable');
 if(key.startsWith('sb_secret_')&&key.length>'sb_secret_'.length)return {apikey:key};
 if(key.startsWith('sb_'))throw Error('Invalid server API key type');
 return {apikey:key,Authorization:'Bearer '+key};
}
