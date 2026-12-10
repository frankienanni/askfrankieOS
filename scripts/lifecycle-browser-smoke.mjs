import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
const root=new URL('../',import.meta.url);
const fixture=`<!doctype html><html><body data-result="pending"><main id="host"></main><script type="module">
import {mountWorkflow} from '/public/workflows.js';
const host=document.querySelector('#host');
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const find=(text)=>[...host.querySelectorAll('button')].find(x=>x.textContent===text);
const wait=()=>new Promise(r=>setTimeout(r,25));
let calls=[];
window.confirm=()=>true;
const api=async b=>{calls.push(b);if(b.action==='workflow_load')return {workflows:[],steps:[],jobs:[],dependencies:[]};if(b.action==='contextual_evidence')return {brief:'Synthetic reviewed evidence — Client 000 only',scope:'Fixture only'};if(b.action==='contextual_news')return {scope:'News candidates, not verified sentiment',articles:[{title:'Synthetic public candidate',seen_at:'2026-12-10',source_country:'Malta',language:'English',source_url:'https://example.test/fixture'}]};if(b.action==='workflow_create')return {workflow_id:'fixture'};throw Error('Unexpected API action');};
try{
 const dispose=mountWorkflow(host,{id:'00000000-0000-4000-8000-000000000000',name:'Client 000 fixture'},api,async()=>{});
 await wait();
 const picker=[...host.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='contextual-lifecycle-acquisition'));
 check(picker,'Missing lifecycle preset');
 picker.value='contextual-lifecycle-acquisition';find('Load preset (draft only)').click();
 check(host.querySelectorAll('textarea').length===8,'Expected objective and seven specialist steps');
 find('Load current reviewed lifecycle evidence').click();await wait();
 check([...host.querySelectorAll('textarea')].some(x=>x.value.includes('Synthetic reviewed evidence')),'Evidence was not attached');
 window.confirm=()=>false;
 find('Discover public news candidates').click();await wait();
 check(!calls.some(x=>x.action==='contextual_news'),'Cancelled discovery called API');
 window.confirm=()=>true;
 find('Discover public news candidates').click();await wait();
 check(host.textContent.includes('Synthetic public candidate'),'Discovery candidate missing');
 check(host.textContent.includes('not verified sentiment'),'Discovery warning missing');
 host.querySelector('textarea').value='Synthetic acquisition objective';
 find('Approve draft workflow').click();await wait();
 const request=calls.find(x=>x.action==='workflow_create');check(request?.confirm===true&&request.steps.length===7,'Expected confirmed seven-step draft');
 picker.value='lifecycle-post-acquisition';find('Load preset (draft only)').click();
 check(host.querySelectorAll('textarea').length===6,'Expected objective and five specialist steps');
 dispose();check(host.childNodes.length===0,'Unmount failed');
 document.body.dataset.result='pass';
}catch(e){document.body.dataset.result='fail';document.body.append(document.createTextNode(String(e)));}
</script></body></html>`;
const paths=new Set(['public/workflows.js','public/marketing-presets.js']);
const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://127.0.0.1').pathname;
 if(path==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fixture);return;}
 if(!paths.has(path.slice(1))){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'});res.end(await readFile(new URL(path.slice(1),root)));
}catch{res.writeHead(500);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const {port}=server.address();const browser=spawn(process.env.CHROME_BIN||'google-chrome',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--disable-background-networking','--virtual-time-budget=5000','--dump-dom','http://127.0.0.1:'+port+'/'],{stdio:['ignore','pipe','pipe']});
 let output='',errors='';browser.stdout.on('data',x=>output+=x);browser.stderr.on('data',x=>errors+=x);
 const timer=setTimeout(()=>browser.kill('SIGKILL'),30000);
 const code=await new Promise((resolve,reject)=>{browser.on('error',reject);browser.on('close',resolve)}).finally(()=>clearTimeout(timer));
 assert.equal(code,0,errors.slice(-1500));assert.match(output,/data-result="pass"/,output.slice(-3000));
 console.log('Lifecycle browser smoke PASS: real Chromium DOM; synthetic API, no production or external actions.');
}finally{await new Promise(r=>server.close(r))}
