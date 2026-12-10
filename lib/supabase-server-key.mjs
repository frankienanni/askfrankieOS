// Server-only Supabase API key compatibility. Never import from public modules.
export function validServerKey(key){
 return typeof key==='string'&&key.length>0&&key.length<=8192&&!/[^\x21-\x7e]/.test(key)&&(!key.startsWith('sb_')||/^sb_secret_[A-Za-z0-9_-]+$/.test(key));
}
export function serverKeyHeaders(key){
 if(!validServerKey(key))throw Error('Server database credential unavailable');
 return {apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})};
}
