import test from 'node:test';
import assert from 'node:assert/strict';
import {INTELLIGENCE_POLICY,classifyChange,WATCH_AREAS} from '../public/platform-intelligence.js';
import {DIRECTOR_INSTRUCTIONS} from '../lib/director.mjs';
import {instructions,roles} from '../lib/logic.mjs';
import {platforms,skills,channelInstructions} from '../public/channel-playbooks.js';
test('all current agent prompt paths include platform intelligence policy',()=>{assert.ok(DIRECTOR_INSTRUCTIONS.includes(INTELLIGENCE_POLICY));for(const role of Object.keys(roles))assert.ok(instructions(role,'brief','Example').includes(INTELLIGENCE_POLICY));for(const platform of Object.keys(platforms))for(const skill of Object.keys(skills))assert.ok(channelInstructions({platform,skill,stage:'awareness'}).includes(INTELLIGENCE_POLICY));});
test('triage never authorises release or treats speculation as fact',()=>{assert.equal(classifyChange({evidence:'hypothesis',impact:'critical'}).severity,'watch');assert.equal(classifyChange({evidence:'official',impact:'critical'}).severity,'urgent');assert.equal(classifyChange({evidence:'official',impact:'material',deadlineHours:12}).severity,'urgent');assert.equal(classifyChange({evidence:'corroborated',impact:'material'}).release,false);assert.throws(()=>classifyChange({evidence:'unknown',impact:'minor'}));assert.equal(WATCH_AREAS.length,15);});

import {emergencyChangeDecision,EMERGENCY_RELEASE_CHECKS} from '../public/platform-intelligence.js';
test('standing approval is limited to verified critical social changes with every trusted check',()=>{
 const checks=Object.fromEntries(EMERGENCY_RELEASE_CHECKS.map(k=>[k,true]));
 const base={platform:'instagram',evidence:'official',impact:'critical',changeType:'api_compatibility',checks};
 assert.equal(emergencyChangeDecision(base).decision,'standing_approval_eligible');
 assert.equal(emergencyChangeDecision(base).release,false);
 for(const key of EMERGENCY_RELEASE_CHECKS)assert.equal(emergencyChangeDecision({...base,checks:{...checks,[key]:false}}).decision,'blocked');
 for(const patch of [{evidence:'hypothesis'},{evidence:'corroborated'},{impact:'material'},{platform:'netlify'},{changeType:'budget'},{changeType:'permission'},{changeType:'external_publish'}])assert.equal(emergencyChangeDecision({...base,...patch}).decision,'review_required');
 assert.equal(emergencyChangeDecision({...base,checks:{}}).decision,'blocked');
});
