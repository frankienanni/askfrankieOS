import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast} from '../public/business-planning.js';
test('cash versus economic contribution and downside assumptions',()=>{const p=forecast({cash:20000,revenue:10000,fixed:1000,variable:2000,hours:10,hourRate:30,salary:3000,loading:25,churn:20,reserveMonths:6,reserveOther:1000,months:12});assert.equal(p.payroll,3750);assert.equal(p.base,3250);assert.equal(p.downside,1250);assert.equal(p.economicContribution,2950);assert.equal(p.requiredReserve,23500);assert.equal(p.affordabilityIndicator,false);assert.equal(p.projection.length,12);assert.throws(()=>forecast({cash:-1}))});
