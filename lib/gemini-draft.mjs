// Experimental text adapter; deliberately not wired to live routing. Caller must supply a server-side atomic, idempotent reservation and a timeout-bounded fetcher. No default provider or retry.
export async function geminiDraft({clientId,jobId,model,instructions,input,env,permission,reserve,fetcher,maxTokens=2000,now=Date.now()}){
 const id=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
 if(!id(clientId)||!id(jobId)||env?.AF_GEMINI_ENABLED!=="true"||typeof env.GEMINI_API_KEY!=="string"||!env.GEMINI_API_KEY.trim()||permission?.client_id!==clientId||permission.gemini_enabled!==true||!(Date.parse(permission.expires_at)>now)||typeof model!=="string"||!/^gemini-[a-z0-9.-]{1,90}$/.test(model)||!(env.AF_GEMINI_MODELS||"").split(",").map(x=>x.trim()).includes(model)||typeof reserve!=="function"||typeof fetcher!=="function")throw Error("Gemini unavailable or unauthorized");
 if(typeof instructions!=="string"||!instructions.trim()||instructions.length>20000||typeof input!=="string"||!input.trim()||input.length>60000||!Number.isInteger(maxTokens)||maxTokens<1||maxTokens>4200)throw Error("Invalid Gemini draft request");
 if(await reserve({clientId,jobId,model,input,instructions,maxTokens})!==true)throw Error("Gemini budget reservation refused");
 const res=await fetcher("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:instructions}]},contents:[{role:"user",parts:[{text:input}]}],generationConfig:{candidateCount:1,maxOutputTokens:maxTokens}}),redirect:"error"});
 if(!res.ok)throw Error("Gemini request failed; do not retry automatically");
 const data=await res.json(),candidate=data.candidates?.[0];
 if(data.promptFeedback?.blockReason||data.candidates?.length!==1||candidate?.finishReason!=="STOP")throw Error("Gemini incomplete output");
 const output=(candidate.content?.parts||[]).filter(p=>p.thought!==true&&typeof p.text==="string").map(p=>p.text).join("\n");
 if(!output.trim())throw Error("Gemini empty output");
 return {provider:"gemini",output,usage:data.usageMetadata??null};
}
