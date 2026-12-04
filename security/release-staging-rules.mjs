// One-off controlled release, ONLY into the independent homologation Firebase.
import {readFileSync} from 'node:fs';
import {initializeApp,cert,deleteApp} from 'firebase-admin/app';
import {getSecurityRules} from 'firebase-admin/security-rules';
import {getDatabase} from 'firebase-admin/database';
const projectId='velo-homologacao';
const clientEmail='firebase-adminsdk-fbsvc@velo-homologacao.iam.gserviceaccount.com';
const databaseURL='https://velo-homologacao-default-rtdb.firebaseio.com';
const env=process.env;
if(env.VERCEL_ENV!=='preview'||env.FIREBASE_PROJECT_ID!==projectId||
   env.VELO_SIGNUP_STAGING_PROJECT_ID!==projectId||env.FIREBASE_CLIENT_EMAIL!==clientEmail||
   env.VITE_VELO_STAGING_FIREBASE_PROJECT_ID!==projectId||
   env.VITE_VELO_STAGING_FIREBASE_DATABASE_URL!==databaseURL||
   env.VELO_SELF_SIGNUP_ENABLED!=='false'||env.VELO_DATA_ISOLATION_VERIFIED!=='false'||
   !env.FIREBASE_PRIVATE_KEY||env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_DATABASE_EMULATOR_HOST) throw new Error('STAGING_GUARD_REJECTED');
const fsSource=readFileSync(new URL('./firestore.rules',import.meta.url),'utf8');
const rtSource=JSON.parse(readFileSync(new URL('./database.rules.json',import.meta.url),'utf8'));
const app=initializeApp({projectId,databaseURL,credential:cert({projectId,clientEmail,privateKey:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n')})},'velo-rules-staging');
const normalize=s=>String(s).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'').replace(/\s/g,'');
const canon=v=>JSON.stringify(v, function(k,val){if(val&&typeof val==='object'&&!Array.isArray(val))return Object.fromEntries(Object.keys(val).sort().map(key=>[key,val[key]]));return val});
try {
  const rules=getSecurityRules(app),rtdb=getDatabase(app);
  const previous=await rules.getFirestoreRuleset();
  const oldFs=previous.source.length===1?previous.source[0].content:'';
  const oldRt=await rtdb.getRulesJSON();
  const fsSame=normalize(oldFs)===normalize(fsSource);
  const rtSame=canon(oldRt)===canon(rtSource);
  const lockedFs=/^(rules_version=['"]2['"];)?servicecloud\.firestore\{match\/databases\/\{database\}\/documents\{match\/\{document=\*\*\}\{allow(read,write|write,read):iffalse;\}\}\}$/.test(normalize(oldFs));
  const root=oldRt?.rules;
  const lockedRt=root&&Object.keys(root).length===2&&[false,'false'].includes(root['.read'])&&[false,'false'].includes(root['.write']);
  if(!fsSame&&!lockedFs)throw new Error('UNEXPECTED_FIRESTORE_RULES');
  if(!rtSame&&!lockedRt)throw new Error('UNEXPECTED_RTDB_RULES');
  console.log('VELO_RULES: prior Firestore ruleset',previous.name);
  if(!fsSame){
    const next=await rules.releaseFirestoreRulesetFromSource(fsSource);
    console.log('VELO_RULES: Firestore candidate released',next.name);
  }
  if(!rtSame)await rtdb.setRules(rtSource);
  const verified=await rules.getFirestoreRuleset();
  if(normalize(verified.source[0]?.content)!==normalize(fsSource))throw new Error('FIRESTORE_READBACK_MISMATCH');
  if(canon(await rtdb.getRulesJSON())!==canon(rtSource))throw new Error('RTDB_READBACK_MISMATCH');
  console.log('VELO_RULES: Firestore and RTDB read-back match approved candidate');
}finally{await deleteApp(app)}
