import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDoc,updateDoc} from 'firebase/firestore';
import {readFileSync} from 'node:fs';
import {pilotOrder} from './signup-preview/orderPilot.js';
test('pedido de teste: preço servidor, estoque atômico, reenvio, isolamento e transições',async()=>{
 assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
 const projectId='demo-velo-security',app=initializeApp({projectId},'order-pilot-test'),db=getFirestore(app);
 const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('./firestore.rules',import.meta.url),'utf8')}});
 const a='hamburgueria-homologacao',b='pizzaria-homologacao',ua={uid:'pilot-a',email_verified:true},ub={uid:'pilot-b',email_verified:true};
 const req=(user,storeId,action,extra={})=>pilotOrder(db,user,{storeId,action,...extra});
 const rejects=(p,status)=>assert.rejects(p,e=>e.status===status);
 try{
  for(const [id,u] of [[a,ua],[b,ub]]){
   await db.doc('stores/'+id).set({ownerUid:u.uid,active:true});
   await db.doc('velo_access/'+u.uid+'/stores/'+id).set({role:'owner',active:true});
  }
  await rejects(req({...ua,email_verified:false},a,'prepare'),401);
  await rejects(req(ub,a,'prepare'),403);
  await req(ua,a,'prepare');await req(ub,b,'prepare');
  await req(ua,a,'prepare');
  const p={quantity:2,requestId:'fixture-1234567890',totalCents:1};
  const [o1,o2]=await Promise.all([req(ua,a,'create',p),req(ua,a,'create',p)]);
  assert.equal(o1.id,o2.id);assert.equal(o1.totalCents,3980);assert.equal([o1,o2].filter(o=>o.replayed).length,1);
  assert.equal((await db.doc('products/qa-item-'+a).get()).data().stock,8);
  assert.equal((await db.doc('products/qa-item-'+b).get()).data().stock,10);
  await rejects(req(ua,a,'create',{...p,quantity:3}),409);
  await rejects(req(ub,a,'advance',{orderId:o1.id,status:'preparing'}),403);
  await rejects(req(ub,b,'advance',{orderId:o1.id,status:'preparing'}),403);
  await rejects(req(ua,a,'advance',{orderId:o1.id,status:'completed'}),409);
  const ca=env.authenticatedContext(ua.uid,{email_verified:true}).firestore(),cb=env.authenticatedContext(ub.uid,{email_verified:true}).firestore();
  await assertSucceeds(getDoc(doc(ca,'orders',o1.id)));
  await assertFails(getDoc(doc(cb,'orders',o1.id)));
  await assertFails(updateDoc(doc(ca,'orders',o1.id),{status:'completed'}));
  for(const status of ['preparing','delivery','completed'])assert.equal((await req(ua,a,'advance',{orderId:o1.id,status})).status,status);
  await req(ua,a,'create',{quantity:5,requestId:'fixture-1234567891'});
  await rejects(req(ua,a,'create',{quantity:4,requestId:'fixture-1234567892'}),409);
  assert.equal((await db.doc('products/qa-item-'+a).get()).data().stock,3);
  assert.equal((await db.doc('orders/'+o1.id).get()).data().paymentStatus,'simulation_only');
 }finally{await env.cleanup();await deleteApp(app)}
});
