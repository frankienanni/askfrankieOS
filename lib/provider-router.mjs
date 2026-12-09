import {createHash} from 'node:crypto';
// Explicit provider selection only before dispatch. No automatic retry after a network request.
export function providerModels(env,permission){
 const configured=(env.AF_ROUTING_MODELS||'').split(',').map(x=>x.trim()).filter(x=>/^[A-Za-z0-9._:-]{1,100}$/.test(x));
 return [...new Set(configured.filter(x=>!x.includes(':')||(x.startsWith('anthropic:')&&env.AF_ANTHROPIC_ENABLED==='true'&&!!env.ANTHROPIC_API_KEY&&permission?.anthropic_enabled===true&&Date.parse(permission.expires_at)>Date.now())))].slice(0,20);
}
export async function generateDraft({model,instructions,input,env,fetcher=fetch,maxTokens=4200,cacheScope=null,onUsage=()=>{}}){
 if(typeof model!=='string'||!model||!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>4200)throw Error('Invalid model request');
 const other=model.startsWith('anthropic:');
 if(other&&(env.AF_ANTHROPIC_ENABLED!=='true'||!env.ANTHROPIC_API_KEY||!(/^[A-Za-z0-9._-]{1,90}$/).test(model.slice(10))))throw Error('Alternate provider unavailable');
 const cacheKey=!other&&env.AF_PROMPT_CACHE_ACCOUNTING_ENABLED==='true'&&typeof cacheScope==='string'&&/^[0-9a-f-]{36}$/i.test(cacheScope)?createHash('sha256').update('askfrankie-v1:'+cacheScope+':'+model).digest('hex'):null;
 const res=await fetcher(other?'https://api.anthropic.com/v1/messages':'https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',...(other?{'x-api-key':env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01'}:{Authorization:'Bearer '+env.OPENAI_API_KEY})},body:JSON.stringify(other?{model:model.slice(10),system:instructions,messages:[{role:'user',content:input}],max_tokens:maxTokens}:{model,instructions,input,max_output_tokens:maxTokens,store:false,...(cacheKey?{prompt_cache_key:cacheKey}:{})}),redirect:'error',signal:AbortSignal.timeout(22000)});
 if(!res.ok)throw Error('Provider request failed; outcome uncertain');
 const d=await res.json(),usage=d.usage||null;
 onUsage(usage,typeof d.model==='string'&&d.model?(other?'anthropic:'+d.model:d.model):model);
 const output=other?(d.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('\n'):(d.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('\n');
 if(!output||(other?d.stop_reason!=='end_turn':d.status!=='completed'))throw Error('Incomplete output');
 return {output,usage,provider:other?'anthropic':'openai'};
}
