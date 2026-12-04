import {initializeApp} from 'firebase/app';
import {getFirestore} from 'firebase/firestore';
import {getAuth} from 'firebase/auth';
const env=import.meta.env;
if(env.VITE_VELO_STAGING_FIREBASE!=='true'||
   env.VITE_VELO_STAGING_FIREBASE_PROJECT_ID!=='velo-homologacao'||
   env.VITE_VELO_STAGING_FIREBASE_AUTH_DOMAIN!=='velo-homologacao.firebaseapp.com'||
   env.VITE_VELO_STAGING_FIREBASE_DATABASE_URL!=='https://velo-homologacao-default-rtdb.firebaseio.com')throw Error('Ambiente isolado obrigatório');
const app=initializeApp({apiKey:env.VITE_VELO_STAGING_FIREBASE_API_KEY,projectId:env.VITE_VELO_STAGING_FIREBASE_PROJECT_ID,authDomain:env.VITE_VELO_STAGING_FIREBASE_AUTH_DOMAIN,databaseURL:env.VITE_VELO_STAGING_FIREBASE_DATABASE_URL,storageBucket:env.VITE_VELO_STAGING_FIREBASE_STORAGE_BUCKET,messagingSenderId:env.VITE_VELO_STAGING_FIREBASE_MESSAGING_SENDER_ID,appId:env.VITE_VELO_STAGING_FIREBASE_APP_ID});
export const db=getFirestore(app),auth=getAuth(app);
