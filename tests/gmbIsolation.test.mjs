import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gmbRole,isGmbSuperadmin,requireGmbSuperadmin,assertGmbLocation,assertGmbReview} from '../server/gmbIsolation.js';
const fixture={stores:{luisa:{ownerUid:'a'},other:{ownerUid:'b'}},users:{team:{storeId:'luisa',role:'admin'}}};
const db={collection:c=>({doc:id=>({get:async()=>({exists:!!fixture[c]?.[id],data:()=>fixture[c]?.[id]})})})};
test('merchant only accesses own store and cannot discover or rebind',async()=>{
  assert.equal(await gmbRole(db,{uid:'a'},'luisa'),'merchant');
  await assert.rejects(gmbRole(db,{uid:'team'},'luisa'),{statusCode:403});
  assert.equal(await gmbRole(db,{uid:'team',storeId:'luisa',role:'admin'},'luisa'),'merchant');
  await assert.rejects(gmbRole(db,{uid:'team',storeId:'luisa',role:'admin'},'other'),{statusCode:403});
  await assert.rejects(gmbRole(db,{uid:'a'},'other'),{statusCode:403});
  await assert.rejects(gmbRole(db,{uid:'a',admin:true},'other'),{statusCode:403});
  assert.throws(()=>requireGmbSuperadmin('merchant'),{statusCode:403});
});
test('platform identity must be verified or have explicit superAdmin claim',async()=>{
  assert.equal(isGmbSuperadmin({email:'appdidelivery@gmail.com',email_verified:false}),false);
  assert.equal(await gmbRole(db,{uid:'root',email:'appdidelivery@gmail.com',email_verified:true},'other'),'superadmin');
  assert.equal(await gmbRole(db,{uid:'root',superAdmin:true},'luisa'),'superadmin');
  assert.doesNotThrow(()=>requireGmbSuperadmin('superadmin'));
});
test('location and review cannot be overridden by forged or traversal identifiers',()=>{
  const active={locationId:'123',accountId:'99'};
  assert.equal(assertGmbLocation(active,'locations/123'),'123');
  for(const id of ['456','123/../456','accounts/99/locations/456','123?x=y'])assert.throws(()=>assertGmbLocation(active,id),{statusCode:403});
  assert.equal(assertGmbReview(active,'accounts/99/locations/123/reviews/test'),'accounts/99/locations/123/reviews/test');
  for(const name of ['accounts/98/locations/123/reviews/test','accounts/99/locations/456/reviews/test','accounts/99/locations/123/reviews/../x'])assert.throws(()=>assertGmbReview(active,name),{statusCode:403});
});
test('discovery and selection are guarded before reading record, legacy OAuth is authenticated, public metadata has no tokens',()=>{
 const route=readFileSync(new URL('../api/google-gmb.js',import.meta.url),'utf8');
 const index=readFileSync(new URL('../api/index.js',import.meta.url),'utf8');
 const module=readFileSync(new URL('../server/gmbIsolation.js',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/components/GoogleIntegrationDashboard.jsx',import.meta.url),'utf8');
 assert.ok(route.indexOf("['listLocations','selectLocation','disconnect'].includes(action)")<route.indexOf('const record=await getGmbRecord'));
 assert.match(module,/if\(role!=='superadmin'\)return \{active:null,pending:null,legacy:true\}/);
 assert.match(module,/gmb\/used\//);
 assert.match(module,/mergeFields:\['integrations.google_my_business'\]/);
 assert.doesNotMatch(module.match(/const metadata=\{[^\n]+/)[0],/accessToken|refreshToken/);
 assert.doesNotMatch(index,/state=\$\{storeId\}/);
 assert.match(index,/await requireGmbActive\(db,storeId,req.user,locationId\)/);
 assert.match(ui,/canManageLocations && authorized/);
 assert.match(ui,/canManageLocations && <button onClick=\{loadLocations\}/);
});

test('merchant OAuth cannot replace an existing private binding; callback consumes one-time state',()=>{const s=readFileSync(new URL('../server/gmbIsolation.js',import.meta.url),'utf8');assert.match(s,/overwrite:role==='superadmin'/);assert.match(s,/code_challenge_method:'S256'/);assert.match(s,/session\.expiresAt<Date\.now\(\)/);});
