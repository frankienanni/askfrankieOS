import {executionTick} from '../lib/execution-runtime.mjs';
import {runWorkflowOnce} from '../lib/workflow.mjs';
import {db,configured} from '../netlify/functions/social.mjs';
import {setTimeout as sleep} from 'node:timers/promises';
const env=process.env;
let stopping=false;
process.on('SIGINT',()=>{stopping=true});
process.on('SIGTERM',()=>{stopping=true});
const once=process.argv.includes('--once');
try {
  do {
    const result=await executionTick({target:'external',env,configured,run:()=>runWorkflowOnce({db,env})});
    // Never log tenant content, job identifiers, provider replies or credentials.
    console.log(JSON.stringify({event:'workflow-tick',state:result.state}));
    if (!['idle','review'].includes(result.state)) {
      if(result.state!=='disabled')process.exitCode=1;
      break;
    }
    if(once||stopping)break;
    await sleep(600000);
  } while(!stopping);
} catch {
  console.error(JSON.stringify({event:'workflow-tick',state:'uncertain-stop'}));
  process.exitCode=1;
}
