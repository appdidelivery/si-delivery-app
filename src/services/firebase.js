// 1. Importações necessárias do Firebase SDK
import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth } from "firebase/auth";

// 2. Sua configuração específica do Firebase (com a URL do Realtime Database adicionada)
const productionConfig = {
  apiKey: "AIzaSyD_LdDobMQqltW6ejDwibcyoeUoX_BoHEs",
  authDomain: "zetesteapp.firebaseapp.com",
  projectId: "zetesteapp",
  storageBucket: "zetesteapp.appspot.com",
  messagingSenderId: "344839359009",
  appId: "1:344839359009:web:b32b55db00fde287d8f160",
  measurementId: "G-04P0556W47",
  databaseURL: "https://zetesteapp-default-rtdb.firebaseio.com"
};

// 3. Inicialização do Firebase
const staging = import.meta.env.VITE_VELO_STAGING_FIREBASE === 'true';
const stagingConfig = {
  apiKey: import.meta.env.VITE_VELO_STAGING_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_VELO_STAGING_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_VELO_STAGING_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_VELO_STAGING_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_VELO_STAGING_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_VELO_STAGING_FIREBASE_APP_ID,
  databaseURL: import.meta.env.VITE_VELO_STAGING_FIREBASE_DATABASE_URL
};
if (staging && (Object.values(stagingConfig).some(v => typeof v !== 'string' || !v.trim()) ||
    stagingConfig.projectId === productionConfig.projectId ||
    stagingConfig.authDomain === productionConfig.authDomain ||
    stagingConfig.databaseURL === productionConfig.databaseURL ||
    stagingConfig.storageBucket === productionConfig.storageBucket ||
    stagingConfig.apiKey === productionConfig.apiKey ||
    stagingConfig.appId === productionConfig.appId)) {
  throw new Error('Firebase de homologação deve ser independente da produção.');
}
export const app = initializeApp(staging ? stagingConfig : productionConfig);

// 4. Inicialização dos serviços que você precisa
const db = getFirestore(app);
const auth = getAuth(app);

// 5. Exportação dos serviços para serem usados em outros arquivos
export { db, auth };