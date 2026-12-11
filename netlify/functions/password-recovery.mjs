// Supabase-managed recovery OTP; no local password or session storage, no MFA reset.
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export async function recover(req,{env=process.env,fetcher=fetch}={}){
 try{
 if(env.AF_PASSWORD_RECOVERY_ENABLED!=='true'||!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY)return reply({error:'Recovery unavailable; contact your account administrator'},503);
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const raw=await req.text();if(raw.length>4000)return reply({error:'Request refused'},413);const b=JSON.parse(raw);
 if(typeof b.email!=='string'||b.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))return reply({error:'Invalid email format'},400);
 const email=b.email.trim().toLowerCase(),auth=(path,body,token,method='POST')=>fetcher(env.SUPABASE_URL+'/auth/v1/'+path,{method,headers:{apikey:env.SUPABASE_ANON_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});
 if(b.action==='request'){try{await auth('recover',{email})}catch{}return reply({message:'If the account is eligible, follow the recovery instructions sent by your authentication provider.'})}
 if(b.action!=='reset'||typeof b.code!=='string'||!/^\d{6,10}$/.test(b.code)||typeof b.password!=='string'||b.password.length<12||b.password.length>72)return reply({error:'Invalid recovery request'},400);
 const verified=await auth('verify',{email,token:b.code,type:'recovery'});if(!verified.ok)return reply({error:'Recovery not verified'},401);
 const d=await verified.json(),token=d.access_token;
 if(typeof token!=='string'||d.user?.email?.toLowerCase()!==email||!d.user?.email_confirmed_at||d.user?.is_anonymous)return reply({error:'Recovery not verified'},401);
 const update=await auth('user',{password:b.password},token,'PUT');if(!update.ok){await auth('logout?scope=local',undefined,token).catch(()=>{});return reply({error:'Password not changed; follow provider recovery or contact administrator'},409)}
 let revoked=false;try{revoked=(await auth('logout?scope=global',undefined,token)).ok}catch{}
 return reply({password_changed:true,session_revocation_confirmed:revoked,mfa_unchanged:true});
 }catch{return reply({error:'Recovery request refused'},400)}
}
export default recover;
