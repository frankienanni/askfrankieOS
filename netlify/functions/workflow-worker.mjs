import {runWorkflowOnce} from '../../lib/workflow.mjs';
import {db,configured} from './social.mjs';
export default async function(){try{if(process.env.AF_WORKFLOW_ENABLED!=='true')return Response.json({state:'disabled'});if(!configured())return Response.json({state:'configuration_missing'},{status:503});const d=await runWorkflowOnce({db,env:process.env});return Response.json(d,{status:d.state==='configuration_missing'?503:200})}catch{return Response.json({state:'failed',message:'Inspect workflow job state; do not retry an uncertain call.'},{status:502})}}
export const config={schedule:'*/10 * * * *'};
