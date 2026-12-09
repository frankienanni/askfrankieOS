import {runSyntheticBenchmark} from '../lib/synthetic-benchmark.mjs';
try{const result=await runSyntheticBenchmark({model:process.argv[2],env:process.env});console.log(JSON.stringify(result,null,2));if(result.state!=='completed')process.exitCode=1}catch{console.error('Benchmark not run or failed; check authorised configuration.');process.exitCode=1}
