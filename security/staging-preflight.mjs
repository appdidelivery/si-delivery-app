// Read-only staging preflight. Never access live projects or print credentials.
import { initializeApp, cert, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
const target = 'velo-homologacao';
const expectedEmail = 'firebase-adminsdk-fbsvc@velo-homologacao.iam.gserviceaccount.com';
const dbURL = 'https://velo-homologacao-default-rtdb.firebaseio.com';
export async function preflight(env = process.env) {
  if (env.VERCEL_ENV !== 'preview' ||
      env.FIREBASE_PROJECT_ID !== target ||
      env.FIREBASE_CLIENT_EMAIL !== expectedEmail ||
      env.VELO_SIGNUP_STAGING_PROJECT_ID !== target ||
      env.VITE_VELO_STAGING_FIREBASE_PROJECT_ID !== target ||
      env.VITE_VELO_STAGING_FIREBASE_DATABASE_URL !== dbURL ||
      env.VELO_SELF_SIGNUP_ENABLED !== 'false' ||
      env.VELO_DATA_ISOLATION_VERIFIED !== 'false' ||
      !env.FIREBASE_PRIVATE_KEY) {
    throw new Error('STAGING_GUARD_REJECTED');
  }
  let app;
  try {
    const credential = cert({projectId:target,clientEmail:expectedEmail,privateKey:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n')});
    app = initializeApp({projectId:target,credential,databaseURL:dbURL},'velo-readonly-preflight');
    await credential.getAccessToken();
    console.log('VELO_PREFLIGHT: credential OK');
    await getFirestore(app).doc('velo_preflight/read_only_probe').get();
    console.log('VELO_PREFLIGHT: firestore read OK');
    await getAuth(app).getUser('velo-preflight-nonexistent-probe').catch(e=>{if(e.code!=='auth/user-not-found')throw e});
    console.log('VELO_PREFLIGHT: auth read OK');
    await getDatabase(app).ref('velo_preflight/read_only_probe').get();
    console.log('VELO_PREFLIGHT: rtdb read OK');
  } finally {
    if(app) await deleteApp(app);
  }
}
