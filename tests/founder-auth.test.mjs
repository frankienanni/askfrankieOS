import test from 'node:test';
import assert from 'node:assert/strict';
import {isFounder} from '../lib/founder-auth.mjs';
const id='00000000-0000-4000-8000-000000000000', env={OWNER_USER_ID:id,OWNER_EMAIL:'owner@example.test'}, user={id,email:env.OWNER_EMAIL,email_confirmed_at:'2026-01-01',is_anonymous:false};
test('founder identity fails closed on wrong UUID, unverified email or missing config',()=>{assert.equal(isFounder(user,env),true);for(const patch of [{id:'11111111-1111-4111-8111-111111111111'},{email_confirmed_at:null},{is_anonymous:true},{email:'other@example.test'}])assert.equal(isFounder({...user,...patch},env),false);assert.equal(isFounder(user,{OWNER_EMAIL:env.OWNER_EMAIL}),false)});
