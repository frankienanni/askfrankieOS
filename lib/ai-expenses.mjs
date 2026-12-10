// Unlimited count admission is a deliberate sentinel; zero remains a client stop.
export function dailyCallLimit(env){
 const raw=env.AF_AI_CALL_LIMIT;
 if(raw===undefined||raw==='')return -1;
 if(typeof raw!=='string'||!/^(-1|[1-9][0-9]*)$/.test(raw))return NaN;
 const n=Number(raw);return n===-1||n>=1&&n<=30?n:NaN;
}
export function validCallLimit(n){return n===-1||Number.isInteger(n)&&n>=1&&n<=30}
export function directReserve(env){const raw=env.AF_DIRECT_RESERVE_EUR??env.AF_WORKFLOW_RESERVE_EUR;const n=typeof raw==='string'&&raw.trim()?Number(raw):NaN;return Number.isFinite(n)&&n>0&&n<=100?n:NaN}
const count=n=>Number.isSafeInteger(n)&&n>=0;
const rate=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100000;
export function captureAiUsage({usage,model,env,provider=model?.startsWith('anthropic:')?'anthropic':'openai',now=new Date()}){
 const raw=usage&&typeof usage==='object'&&!Array.isArray(usage)?usage:{};
 let quote=null,estimated=null;
 try{
  const catalog=JSON.parse(env.AF_AI_EUR_RATES_JSON||'{}');
  const r=Object.hasOwn(catalog,model)?catalog[model]:null;
  if(r&&typeof r.evidence_ref==='string'&&r.evidence_ref.trim()&&r.evidence_ref.length<=500&&rate(r.input)&&rate(r.output)){
   const input=raw.input_tokens,output=raw.output_tokens;
   const cached=provider==='anthropic'?(raw.cache_read_input_tokens??0):(raw.input_tokens_details?.cached_tokens??0);
   const write=provider==='anthropic'?(raw.cache_creation_input_tokens??0):0;
   if(count(input)&&count(output)&&count(cached)&&count(write)&&(provider==='anthropic'||cached<=input)&&(!cached||rate(r.cached_input))&&(!write||rate(r.cache_write))){
    const uncached=provider==='anthropic'?input:input-cached;
    const value=(uncached*r.input+output*r.output+cached*(r.cached_input??0)+write*(r.cache_write??0))/1e6;
    if(Number.isFinite(value)&&value<=1e9){estimated=Math.round(value*1e8)/1e8;quote={input:r.input,output:r.output,cached_input:r.cached_input??null,cache_write:r.cache_write??null,evidence_ref:r.evidence_ref};}
   }
  }
 }catch{/* Unknown pricing is not zero cost. */}
 return {...raw,af_cost:{model,provider,observed_at:now.toISOString(),estimated_eur:estimated,rate_snapshot:quote,status:estimated===null?'unpriced_or_uncertain':'estimated'}};
}
