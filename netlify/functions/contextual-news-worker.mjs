import {collectContextualNewsWatches} from '../../lib/contextual-opportunity.mjs';
import {db,configured} from './social.mjs';
export default async function(){try{if(process.env.AF_CONTEXTUAL_NEWS_WATCH_ENABLED!=='true'||process.env.AF_CONTEXTUAL_NEWS_ENABLED!=='true')return Response.json({state:'disabled'});if(!configured())return Response.json({state:'configuration_missing'},{status:503});const r=await collectContextualNewsWatches({db,env:process.env});return Response.json(r,{status:r.state==='partial_failure'?502:r.state==='configuration_missing'?503:200})}catch{return Response.json({state:'failed'},{status:502})}}
export const config={schedule:'5,35 * * * *'};
