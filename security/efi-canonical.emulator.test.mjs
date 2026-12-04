import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {findCanonicalEfiOrder,confirmCanonicalEfi} from '../server/efiCanonicalPayment.js';
test('Efí canonical adapter: official receipt, binding, refund, amount and duplicate protection',async()=>{
 assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
 const app=initializeApp({projectId:'demo-velo-security'},'efi-adapter-test'),db=getFirestore(app);
 const orderId='efi-adapter-order',storeId='efi-adapter-store',customerUid='efi-adapter-buyer',account='fixture-efi-account',txid='12345678901234567890123456789012';
 const order=db.doc('orders/'+orderId),intent=db.doc('velo_payment_intents/'+orderId);
 const pix={txid,endToEndId:'E-fixture-transaction',valor:'19.90'};
 const charge={txid,status:'CONCLUIDA',valor:{original:'19.90'},pix:[pix]};
 const call=(patch={})=>confirmCanonicalEfi(db,{orderId,txid,account,charge,...patch});
 const reject=(p,status)=>assert.rejects(p,e=>e.status===status);
 try{
  await order.set({storeId,customerUid,totalCents:1990,status:'pending',paymentStatus:'pending'});
  assert.equal(await findCanonicalEfiOrder(db,txid,account),null);
  assert.equal(await call(),null);
  await intent.set({orderId,storeId,customerUid,provider:'efi_pix',providerAccount:account,paymentId:txid,currency:'BRL',expectedCents:1990,cashbackBasisPoints:200,status:'pending'});
  assert.equal(await findCanonicalEfiOrder(db,txid,account),orderId);
  await reject(findCanonicalEfiOrder(db,txid,'other-account'),409);
  await reject(call({txid:'98765432109876543210987654321098'}),409);
  await reject(call({charge:{...charge,txid:'wrong'}}),409);
  assert.equal((await call({charge:{...charge,status:'ATIVA'}})).paid,false);
  await reject(call({charge:{...charge,pix:[]}}),409);
  await reject(call({charge:{...charge,pix:[{...pix,valor:'19.89'}]}}),409);
  await reject(call({charge:{...charge,valor:{original:'19.89'},pix:[{...pix,valor:'19.89'}]}}),409);
  await reject(call({charge:{...charge,pix:[{...pix,devolucoes:[{status:'EM_PROCESSAMENTO'}]}]}}),409);
  assert.equal((await order.get()).data().paymentStatus,'pending');
  assert.equal((await call()).paid,true);
  assert.equal((await call()).replayed,true);
  assert.equal((await order.get()).data().paymentStatus,'paid');
 }finally{await deleteApp(app)}
});
