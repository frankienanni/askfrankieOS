import test from 'node:test';
import assert from 'node:assert/strict';
import {HUMANISATION_POLICY} from '../public/editorial-policy.js';
import {roles,instructions} from '../lib/logic.mjs';
import {platforms,skills,channelInstructions,campaignBrief} from '../public/channel-playbooks.js';
test('every existing role carries mandatory humanisation instructions',()=>{for(const role of Object.keys(roles))assert.ok(instructions(role,'Legacy brief','AskFrankie').includes(HUMANISATION_POLICY))});
test('all native skill combinations carry humanisation policy',()=>{const seed={client:'Client A',campaign:'test-v1',start:'2026-12-01',end:'2026-12-31',stage:'acquisition',objective:'Lead acquisition',audience:'Business owners',promise:'Verified offer',voice:'Practical',language:'English',evidence:'No claims',target:'10 leads',budget:'EUR 200'};for(const platform of Object.keys(platforms))for(const skill of Object.keys(skills)){const c=campaignBrief({...seed,platform,skill});assert.ok(channelInstructions(c).includes(HUMANISATION_POLICY));assert.ok(instructions('social',JSON.stringify(c),seed.client).includes(HUMANISATION_POLICY))}});
