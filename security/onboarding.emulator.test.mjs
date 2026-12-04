import test from 'node:test';
import assert from 'node:assert/strict';
import admin from 'firebase-admin';
import { initializeApp as clientApp,deleteApp as deleteClient } from 'firebase/app';
import { getAuth,connectAuthEmulator,signInWithEmailAndPassword,signOut } from 'firebase/auth';
import { getFirestore,connectFirestoreEmulator,doc,getDoc,updateDoc } from 'firebase/firestore';
import { createOnboardingHandler } from '../api/onboarding.js';

test('cadastro completo de duas lojas fictícias, captcha simulado, Auth e Firestore reais no emulador',async()=>{
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
  const projectId='demo-velo-security',host='signup.example.test',origin='https://'+host;
  Object.assign(process.env,{VERCEL_ENV:'preview',FIREBASE_PROJECT_ID:projectId,
    VELO_SIGNUP_STAGING_PROJECT_ID:projectId,VITE_VELO_STAGING_FIREBASE_PROJECT_ID:projectId,
    VITE_VELO_STAGING_FIREBASE:'true',VELO_SELF_SIGNUP_ENABLED:'true',VELO_DATA_ISOLATION_VERIFIED:'true',
    VELO_SIGNUP_TURNSTILE_SITE_KEY:'fixture',VELO_SIGNUP_TURNSTILE_SECRET:'fixture',
    VELO_SIGNUP_RATE_SECRET:'fixture-only-not-a-real-key-0123456789',VELO_SIGNUP_ORIGIN:origin});
  const app=admin.initializeApp({projectId},'signup-emulator-only');
  const db=app.firestore(),auth=app.auth();
  const clients=[];
  const handler=createOnboardingHandler({getServices:()=>({db,auth}),
    captchaFetch:async(url,opts)=>{
      assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
      return {ok:true,json:async()=>({success:opts.body.get('response')==='accepted-fixture',hostname:host,action:'velo_signup'})};
    }});
  async function invoke(body,token,headers={}){
    let status=200,result;
    const res={setHeader(){},status(n){status=n;return this},json(x){result=x;return this},end(){return this}};
    await handler({method:'POST',headers:{host,origin,'x-vercel-forwarded-for':'192.0.2.40',...(token?{authorization:'Bearer '+token}:{}),...headers},body},res);
    return {status,result};
  }
  const suffix=Date.now().toString(36);
  const fixture=(i,slug='qa-'+suffix+'-'+i)=>({action:'begin',owner:'Pessoa Teste '+i,name:'Loja Teste '+i,slug,
    email:'qa-'+suffix+'-'+i+'@example.test',phone:'4899990000'+i,password:'fixture-pass-123',acceptTerms:true,captcha:'accepted-fixture'});
  async function login(input){
    const client=clientApp({projectId,apiKey:'fake-api-key',appId:'1:123:web:fixture'},'client-'+input.email);
    clients.push(client);const ca=getAuth(client);connectAuthEmulator(ca,'http://127.0.0.1:9099',{disableWarnings:true});
    const fs=getFirestore(client);connectFirestoreEmulator(fs,'127.0.0.1',8080);
    const cred=await signInWithEmailAndPassword(ca,input.email,input.password);
    return {ca,fs,uid:cred.user.uid,token:()=>cred.user.getIdToken(true)};
  }
  try {
    const a=fixture(1),b=fixture(2);
    assert.equal((await invoke({...a,captcha:'bad-fixture'})).status,403);
    assert.equal((await invoke(a,null,{origin:'https://wrong.example.test'})).status,403);
    assert.equal((await invoke(a)).status,201);
    assert.equal((await invoke(b)).status,201);
    const ca=await login(a),cb=await login(b);
    assert.equal((await invoke({action:'complete'},await ca.token())).status,403);
    assert.equal((await invoke({action:'complete'},'invalid-token')).status,401);
    assert.equal((await db.doc('stores/'+a.slug).get()).exists,false);
    // Simulates successful verification of an address in the isolated Auth emulator.
    await auth.updateUser(ca.uid,{emailVerified:true});
    await auth.updateUser(cb.uid,{emailVerified:true});
    const first=await invoke({action:'complete'},await ca.token());
    assert.equal(first.status,200,JSON.stringify(first));
    assert.equal(first.result.publicUrl,origin+'/loja/'+a.slug);
    assert.equal((await invoke({action:'complete'},await ca.token())).status,200);
    assert.equal((await invoke({action:'complete'},await cb.token())).status,200);
    assert.equal((await invoke(fixture(3,a.slug))).status,409);
    const store=(await db.doc('stores/'+a.slug).get()).data();
    assert.equal(store.ownerUid,ca.uid);assert.equal(store.isOpen,false);assert.equal(store.billingStatus,'teste');
    const member=(await db.doc('velo_access/'+ca.uid+'/stores/'+a.slug).get()).data();
    assert.equal(member.role,'owner');assert.equal(member.active,true);
    const profile=(await db.doc('users/'+ca.uid).get()).data();
    assert.equal(profile.storeId,a.slug);
    const publicData=(await db.doc('public_stores/'+a.slug).get()).data();
    assert.deepEqual(Object.keys(publicData).sort(),['createdAt','isOpen','name','slug']);
    assert.equal((await getDoc(doc(ca.fs,'stores',a.slug))).exists(),true);
    await assert.rejects(getDoc(doc(ca.fs,'stores',b.slug)),e=>e.code==='permission-denied');
    await assert.rejects(updateDoc(doc(ca.fs,'stores',a.slug),{billingStatus:'paid'}),e=>e.code==='permission-denied');
    await signOut(ca.ca);
    assert.equal((await getDoc(doc(ca.fs,'public_stores',a.slug))).exists(),true);
    await assert.rejects(getDoc(doc(ca.fs,'stores',a.slug)),e=>e.code==='permission-denied');
  }finally{for(const client of clients)await deleteClient(client);await app.delete()}
});
