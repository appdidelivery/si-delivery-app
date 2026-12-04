import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signupConfig } from '../server/signupConfig.js';
const live = { VELO_SELF_SIGNUP_ENABLED:'true', VELO_DATA_ISOLATION_VERIFIED:'true',
  VELO_SIGNUP_TURNSTILE_SITE_KEY:'fixture', VELO_SIGNUP_TURNSTILE_SECRET:'fixture',
  VELO_SIGNUP_RATE_SECRET:'x'.repeat(32), VELO_SIGNUP_ORIGIN:'https://app.velodelivery.com.br',
  FIREBASE_PROJECT_ID:'zetesteapp', VERCEL_ENV:'production' };
const host='app.velodelivery.com.br';
const preview = {...live, VERCEL_ENV:'preview', VELO_SIGNUP_ORIGIN:'https://staging.example.com',
  FIREBASE_PROJECT_ID:'demo-velo-security', VELO_SIGNUP_STAGING_PROJECT_ID:'demo-velo-security',
  VITE_VELO_STAGING_FIREBASE:'true', VITE_VELO_STAGING_FIREBASE_PROJECT_ID:'demo-velo-security'};
test('production only on official host with all required settings',()=>{
  assert.ok(signupConfig(live,host));
  for(const patch of [{VELO_SELF_SIGNUP_ENABLED:'false'},{VELO_DATA_ISOLATION_VERIFIED:'false'},
    {VELO_SIGNUP_TURNSTILE_SECRET:''},{VELO_SIGNUP_RATE_SECRET:'short'},{FIREBASE_PROJECT_ID:'other'},
    {VELO_SIGNUP_ORIGIN:'http://app.velodelivery.com.br'},{VELO_SIGNUP_ORIGIN:'https://app.velodelivery.com.br/foo'},
    {VELO_SIGNUP_ORIGIN:'https://app.velodelivery.com.br?x=1'},{VERCEL_ENV:'development'}])
    assert.equal(signupConfig({...live,...patch},host),null);
  assert.equal(signupConfig(live,'other.velodelivery.com.br'),null);
});
test('preview requires separate aligned browser and server Firebase projects',()=>{
  assert.ok(signupConfig(preview,'staging.example.com'));
  for(const patch of [{FIREBASE_PROJECT_ID:'zetesteapp'},{VELO_SIGNUP_STAGING_PROJECT_ID:'zetesteapp'},
    {VITE_VELO_STAGING_FIREBASE:'false'},{VITE_VELO_STAGING_FIREBASE_PROJECT_ID:'zetesteapp'},
    {VELO_SIGNUP_STAGING_PROJECT_ID:''}])
    assert.equal(signupConfig({...preview,...patch},'staging.example.com'),null);
  assert.equal(signupConfig({...preview,VELO_SIGNUP_ORIGIN:live.VELO_SIGNUP_ORIGIN},host),null);
});
test('dedicated onboarding rewrite precedes generic API router',()=>{
 const {rewrites}=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const i=rewrites.findIndex(x=>x.source==='/api/onboarding'&&x.destination==='/api/onboarding');
 assert.ok(i>=0&&i<rewrites.findIndex(x=>x.source==='/api/(.*)'));
});
