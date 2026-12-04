import {db} from './social.mjs';
import {collectCompetitor} from '../../lib/competitor-watch.mjs';
export default async function(){try{return Response.json(await collectCompetitor({db,env:process.env}))}catch{return Response.json({state:'failed'},{status:502})}}
export const config={schedule:'*/30 * * * *'};
