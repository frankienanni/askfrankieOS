import {serverKeyHeaders,validServerKey} from './supabase-server-key.mjs';
// Claims are used ONLY after the upstream Supabase Auth /user endpoint accepted this exact JWT.
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(x);
export function verifiedClaims(token,user,now=Date.now()){try{const parts=token.slice(7).split('.');if(parts.length!==3||parts[1].length>16000)return null;const p=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));return p.sub===user.id&&uuid(p.session_id)&&p.role==='authenticated'&&Number.isFinite(p.exp)&&p.exp*1000>now&&['aal1','aal2'].includes(p.aal)?p:null}catch{return null}}
export async function sessionAllowed(token,user,env,fetcher=fetch,{privileged=false}={}){
 const strict=env.AF_STRICT_SESSION_CHECK==='true',mfa=privileged&&env.AF_PRIVILEGED_MFA_REQUIRED==='true';
 if(!strict&&!mfa)return true;
 const c=verifiedClaims(token,user);if(!c||mfa&&c.aal!=='aal2')return false;
 if(!strict)return true;
 if(!validServerKey(env.SUPABASE_SERVICE_ROLE_KEY))return false;
 const res=await fetcher(env.SUPABASE_URL+'/rest/v1/rpc/af_session_present',{method:'POST',headers:{...serverKeyHeaders(env.SUPABASE_SERVICE_ROLE_KEY),'Content-Type':'application/json'},body:JSON.stringify({p_user:user.id,p_session:c.session_id}),signal:AbortSignal.timeout(6000),redirect:'error'});
 return res.ok&&await res.json()===true;
}
