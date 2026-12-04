import test from 'node:test';
import assert from 'node:assert/strict';
import {REPORTING_POLICY} from '../public/reporting-policy.js';
import {DIRECTOR_INSTRUCTIONS} from '../lib/director.mjs';
import {reportMarkdown} from '../public/reports.js';
test('reporting policy requires evidence and reproducibility',()=>{assert.ok(DIRECTOR_INSTRUCTIONS.includes(REPORTING_POLICY));assert.match(REPORTING_POLICY,/manual reproduction SOP/);assert.match(REPORTING_POLICY,/Do not invent sources/);});
test('report export labels unverified external actions honestly',()=>{const r={id:'report',client_id:'client',source_table:'af_director_turns',source_key:'turn',event_type:'update:completed',profile_version:1,recorded_at:'2026-11-29T00:00:00Z',evidence:{record:{request:'Objective',reply:'Decision rationale'}}};const out=reportMarkdown(r);assert.match(out,/Decision rationale/);assert.match(out,/does not independently verify external actions/);assert.match(out,/Client UUID: client/);});
