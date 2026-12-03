import test,{before,after,beforeEach} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDoc,getDocs,setDoc,updateDoc,collection,query,where} from 'firebase/firestore';
let env;
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-velo-security',firestore:{rules:readFileSync(new URL('./firestore.rules',import.meta.url),'utf8')}})});
after(async()=>{if(env)await env.cleanup()});
beforeEach(async()=>{await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
 const db=ctx.firestore();
 for(const [path,value] of Object.entries({
 'velo_access/owner-a/stores/store-a':{role:'owner',active:true},
 'velo_access/employee-a/stores/store-a':{role:'operator',active:true,permissions:{catalog:true}},
 'velo_access/revoked-a/stores/store-a':{role:'owner',active:false},
 'velo_access/owner-b/stores/store-b':{role:'owner',active:true},
 'velo_access/unverified/stores/store-a':{role:'owner',active:true},
 'stores/store-a':{name:'Loja A',ownerUid:'owner-a',billingStatus:'paid'},
 'stores/store-b':{name:'Loja B',ownerUid:'owner-b'},
 'products/p-a':{storeId:'store-a',name:'Produto A',price:10,costPrice:4},
 'products/p-b':{storeId:'store-b',name:'Produto B'},
 'orders/o-a':{storeId:'store-a',customerUid:'buyer-a',customerPhone:'48000000000'},
 'orders/o-b':{storeId:'store-b',customerUid:'buyer-b'},
 'wallets/w-a':{storeId:'store-a',balance:15},
 'users/attacker':{role:'owner',storeId:'store-a'},
 'settings/store-a/private/cert':{secret:'fixture'},
 'public_stores/store-a':{name:'Loja A'},
 'public_stores/store-a/products/p-a':{name:'Produto A',price:10},
 'velo_signup_intents/attacker':{state:'pending'}
 }))await setDoc(doc(db,path),value);
})});
const as=(uid,claims={})=>env.authenticatedContext(uid,{email_verified:true,...claims}).firestore();
const guest=()=>env.unauthenticatedContext().firestore();
test('visitante lê projeção pública, não documentos internos',async()=>{
 const db=guest();await assertSucceeds(getDoc(doc(db,'public_stores/store-a')));
 await assertSucceeds(getDocs(collection(db,'public_stores/store-a/products')));
 for(const path of ['stores/store-a','products/p-a','orders/o-a','wallets/w-a','velo_signup_intents/attacker'])await assertFails(getDoc(doc(db,path)));
 await assertFails(setDoc(doc(db,'public_stores/store-a'),{name:'fake'}));
});
test('proprietário acessa sua loja e não outra; campo tenant imutável',async()=>{
 const db=as('owner-a');await assertSucceeds(getDoc(doc(db,'stores/store-a')));
 await assertFails(getDoc(doc(db,'stores/store-b')));
 await assertSucceeds(updateDoc(doc(db,'products/p-a'),{name:'Atualizado'}));
 await assertFails(updateDoc(doc(db,'products/p-a'),{storeId:'store-b'}));
 await assertFails(updateDoc(doc(db,'products/p-b'),{name:'Alterado'}));
 await assertSucceeds(getDocs(query(collection(db,'products'),where('storeId','==','store-a'))));
 await assertFails(getDocs(collection(db,'products')));
});
test('perfil legado não concede acesso e usuário não pode se promover',async()=>{
 const db=as('attacker');await assertFails(getDoc(doc(db,'stores/store-a')));
 await assertFails(setDoc(doc(db,'velo_access/attacker/stores/store-a'),{role:'owner',active:true}));
 await assertFails(updateDoc(doc(db,'users/attacker'),{role:'admin'}));
 await assertFails(setDoc(doc(db,'stores/new-shop'),{ownerUid:'attacker'}));
});
test('permissão de operador limitada, revogação e verificação de e-mail',async()=>{
 const db=as('employee-a');await assertSucceeds(getDoc(doc(db,'products/p-a')));
 await assertFails(getDoc(doc(db,'wallets/w-a')));
 await assertFails(getDoc(doc(as('revoked-a'),'products/p-a')));
 await assertFails(getDoc(doc(as('unverified',{email_verified:false}),'products/p-a')));
});
test('proprietário não altera faturamento, ownerUid ou credencial fiscal diretamente',async()=>{
 const db=as('owner-a');await assertSucceeds(updateDoc(doc(db,'stores/store-a'),{name:'Outro nome'}));
 await assertFails(updateDoc(doc(db,'stores/store-a'),{billingStatus:'isento'}));
 await assertFails(updateDoc(doc(db,'stores/store-a'),{ownerUid:'other'}));
 await assertFails(getDoc(doc(db,'settings/store-a/private/cert')));
});
test('comprador verificado acessa o próprio pedido, não outro nem escreve status',async()=>{
 const db=as('buyer-a');await assertSucceeds(getDoc(doc(db,'orders/o-a')));
 await assertFails(getDoc(doc(db,'orders/o-b')));
 await assertFails(updateDoc(doc(db,'orders/o-a'),{status:'completed'}));
});
test('admin com claim verificada acessa lojas, sem ler certificado diretamente',async()=>{
 const db=as('admin',{admin:true});await assertSucceeds(getDoc(doc(db,'stores/store-b')));
 await assertFails(getDoc(doc(db,'settings/store-a/private/cert')));
});
