import test from 'node:test';
import assert from 'node:assert/strict';
import {INTELLIGENCE_POLICY,classifyChange,WATCH_AREAS} from '../public/platform-intelligence.js';
import {DIRECTOR_INSTRUCTIONS} from '../lib/director.mjs';
import {instructions,roles} from '../lib/logic.mjs';
import {platforms,skills,channelInstructions} from '../public/channel-playbooks.js';
test('all current agent prompt paths include platform intelligence policy',()=>{assert.ok(DIRECTOR_INSTRUCTIONS.includes(INTELLIGENCE_POLICY));for(const role of Object.keys(roles))assert.ok(instructions(role,'brief','Example').includes(INTELLIGENCE_POLICY));for(const platform of Object.keys(platforms))for(const skill of Object.keys(skills))assert.ok(channelInstructions({platform,skill,stage:'awareness'}).includes(INTELLIGENCE_POLICY));});
test('triage never authorises release or treats speculation as fact',()=>{assert.equal(classifyChange({evidence:'hypothesis',impact:'critical'}).severity,'watch');assert.equal(classifyChange({evidence:'official',impact:'critical'}).severity,'urgent');assert.equal(classifyChange({evidence:'official',impact:'material',deadlineHours:12}).severity,'urgent');assert.equal(classifyChange({evidence:'corroborated',impact:'material'}).release,false);assert.throws(()=>classifyChange({evidence:'unknown',impact:'minor'}));assert.equal(WATCH_AREAS.length,15);});
