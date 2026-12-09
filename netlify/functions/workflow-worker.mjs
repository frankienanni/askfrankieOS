import {runWorkflowOnce} from '../../lib/workflow.mjs';
import {executionTick} from '../../lib/execution-runtime.mjs';
import {db,configured} from './social.mjs';
export default async function(){try{const env=process.env;const d=await executionTick({target:'netlify',env,configured,run:()=>runWorkflowOnce({db,env})});return Response.json(d,{status:d.state==='configuration_missing'?503:200})}catch{return Response.json({state:'failed',message:'Inspect workflow job state; do not retry an uncertain call.'},{status:502})}}
export const config={schedule:'*/10 * * * *'};
