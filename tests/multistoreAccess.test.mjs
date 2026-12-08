import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {teamGrant,hasTeamStoreAccess,canRedeemAccess,bindApprovedMultistoreAccount} from '../server/multistoreAccess.js';
const claims={uid:'leticia-test',email:'Leticia@example.test',email_verified:true};
const member={storeId:'xisdale',email:' leticia@example.test ',permissions:{orders:true,team:true}};
const db=records=>({collection:name=>{assert.equal(name,'team');return {where:(field,op,store)=>{assert.equal(field,'storeId');assert.equal(op,'==');return {get:async()=>({docs:records.filter(r=>r.storeId===store).map(r=>({data:()=>r}))})}}}}});
test('team member with verified email and existing permission may switch only to assigned stores',async()=>{assert.ok(teamGrant(member,claims,'xisdale'));assert.ok(await hasTeamStoreAccess(db([member,{...member,storeId:'lovepicados'}]),claims,'lovepicados'));assert.equal(await hasTeamStoreAccess(db([member]),claims,'lovepicados'),false);});
test('unverified email, wrong UID, zero permissions and inactive membership deny access',()=>{assert.equal(teamGrant(member,{...claims,email_verified:false},'xisdale'),false);assert.equal(teamGrant({...member,uid:'different'},claims,'xisdale'),false);assert.ok(teamGrant({...member,uid:claims.uid},{...claims,email_verified:false},'xisdale'));for(const patch of [{active:false},{disabled:true},{status:'revogado'},{permissions:{}}])assert.equal(teamGrant({...member,...patch},claims,'xisdale'),false);});
test('duplicate revoked member denies access',async()=>{assert.equal(await hasTeamStoreAccess(db([member,{...member,disabled:true}]),claims,'xisdale'),false);});
test('ticket revalidation rejects revoked origin or target and unrelated group',async()=>{const groupStores=id=>['xisdale','lovepicados'].includes(id)?['xisdale','lovepicados']:['other'];let allowed=new Set(['xisdale','lovepicados']);let params={source:'xisdale',target:'lovepicados',claims,groupStores,permitted:async(_uid,_claims,id)=>allowed.has(id)};assert.ok(await canRedeemAccess(params));allowed.delete('lovepicados');assert.equal(await canRedeemAccess(params),false);allowed=new Set(['lovepicados']);assert.equal(await canRedeemAccess(params),false);assert.equal(await canRedeemAccess({...params,target:'other'}),false);});
test('handler revalidates before minting and monolithic rewrite delegates to same implementation',()=>{const h=readFileSync(new URL('../server/multistore.js',import.meta.url),'utf8');const i=readFileSync(new URL('../api/index.js',import.meta.url),'utf8');assert.ok(h.indexOf('await canRedeemAccess')<h.indexOf('createCustomToken'));assert.ok(h.includes('source: currentStore'));assert.ok(h.includes('verifyIdToken(token, true)'));assert.ok(i.includes("if (path === '/api/multistore') return handleMultiStore"));});

test('approved existing account binds only two active pre-authorized records and not another UID',async()=>{
 const email='leticia@example.test',uid='existing-uid',now=Date.parse('2026-12-08T23:18:00Z');
 const approval=JSON.stringify({email,existingBefore:'2026-12-08T23:17:00Z',expiresAt:'2026-12-10T23:17:00Z'});
 const records=['lovepicados','xisdale'].map(storeId=>({storeId,email,permissions:{orders:true}}));
 const updates=[],markers=[];
 const db={collection:name=>({doc:id=>({name,id}),where:(_f,_o,id)=>({name,id})}),runTransaction:async fn=>fn({
  get:async q=>q.name==='multistore_uid_approvals'?{exists:markers.length>0,data:()=>markers[0]}:q.name==='stores'?{exists:true}:{docs:records.filter(m=>m.storeId===q.id).map(m=>({data:()=>m,ref:m.storeId}))},
  update:(ref,data)=>updates.push({ref,data}),create:(_ref,data)=>markers.push(data)
 })};
 const auth={getUserByEmail:async()=>({uid,email,disabled:false,metadata:{creationTime:'2026-11-01T00:00:00Z'}})};
 const base={db,auth,claims:{uid,email,email_verified:false},storeId:'xisdale',approval,now};
 assert.equal(await bindApprovedMultistoreAccount({...base,claims:{uid:'other',email}}),false);
 assert.equal(await bindApprovedMultistoreAccount({...base,storeId:'mercadomonteverde'}),false);
 assert.equal(await bindApprovedMultistoreAccount({...base,now:Date.parse('2026-12-11')}),false);
 records[1].active=false;assert.equal(await bindApprovedMultistoreAccount(base),false);delete records[1].active;
 records[1].authUid='different';assert.equal(await bindApprovedMultistoreAccount(base),false);delete records[1].authUid;
 assert.equal(await bindApprovedMultistoreAccount(base),true);
 assert.deepEqual(updates,[{ref:'lovepicados',data:{authUid:uid}},{ref:'xisdale',data:{authUid:uid}}]);
 assert.equal(await bindApprovedMultistoreAccount(base),true);assert.equal(updates.length,2);
});
