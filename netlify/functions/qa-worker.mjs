import {runQAOnce} from '../../lib/solo-qa.mjs';
import {db} from './social.mjs';
export default async function(){try{const d=await runQAOnce({db,env:process.env});return Response.json(d,{status:d.state==='configuration_missing'?503:200})}catch{return Response.json({state:'failed'},{status:502})}}
export const config={schedule:'*/10 * * * *'};
