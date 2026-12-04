import React, { createContext, useContext, useState, useEffect } from 'react';
import { db, auth } from '../services/firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, onSnapshot, doc } from 'firebase/firestore'; 
import { getStoreIdFromHostname } from '../utils/domainHelper';

const StoreContext = createContext();

export const StoreProvider = ({ children }) => {
  const [store, setStore] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);

    let unsubscribeStore = () => {};
    let unsubscribeUser = () => {}; 

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeStore();
      unsubscribeUser();
      
      // 1. NOVA EXTRAÇÃO DE SLUG (Híbrida via domainHelper)
      const hostname = window.location.hostname;
      const isolatedStaging = import.meta.env.VITE_VELO_STAGING_FIREBASE === 'true';
      let currentSlug = isolatedStaging || hostname === 'app.velodelivery.com.br' ? null : getStoreIdFromHostname();

      // 2. AMBIENTE DE DESENVOLVIMENTO
      if (!isolatedStaging && (hostname.includes('github.dev') || hostname === 'localhost')) {
          currentSlug = import.meta.env.VITE_LOJA_LOCAL || currentSlug || 'csi';
      }

      const loadStore = (slugToLoad, direct = false) => {
        if (!slugToLoad || slugToLoad === "unknown-store") {
            setStore(null);
            setLoading(false);
            return;
        };
        
        unsubscribeStore(); 
        
        // Lojas legadas de teste podem ter apenas o ID do documento, sem slug.
        if (direct || isolatedStaging || (hostname.endsWith('.vercel.app') && import.meta.env.VITE_PREVIEW_STORE_ID)) {
          unsubscribeStore = onSnapshot(doc(db, 'stores', slugToLoad), (snapshot) => {
            setStore(snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null);
            setLoading(false);
          }, () => {
            setStore(null);
            setLoading(false);
          });
          return;
        }

        const q = query(collection(db, 'stores'), where('slug', '==', slugToLoad));
        unsubscribeStore = onSnapshot(q, (querySnapshot) => {
          if (!querySnapshot.empty) {
            const storeDoc = querySnapshot.docs[0];
            setStore({ id: storeDoc.id, ...storeDoc.data() });
          } else if (['mercadomonteverde', 'mercadomonteverdesacogrande'].includes(slugToLoad)) {
             // Unidades MV legadas possuem storeId/documento, mas não o campo slug.
             // Só habilitamos este fallback para os IDs explicitamente associados aos hosts MV.
             unsubscribeStore();
             unsubscribeStore = onSnapshot(doc(db, 'stores', slugToLoad), (snapshot) => {
               setStore(snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null);
               setLoading(false);
             }, () => {
               setStore(null);
               setLoading(false);
             });
             return;
          } else {
             // Loja não existe: Garante que o estado seja limpo, impedindo vazamentos
             setStore(null);
          }
          setLoading(false);
        });
      };

      // 3. REGRA DE ISOLAMENTO: Se existe subdomínio, ignora o perfil do usuário
      if (currentSlug && currentSlug !== 'unknown-store') {
          loadStore(currentSlug);
          return; // Este return impede que a loja da CSI seja carregada acidentalmente
      }

      // 4. FALLBACK: Só busca o perfil do usuário se estiver no domínio central (ex: app.velodelivery)
      if (user) {
          const userRef = doc(db, "users", user.uid);
          
          unsubscribeUser = onSnapshot(userRef, (docSnap) => {
              if (docSnap.exists() && docSnap.data().storeId) {
                  loadStore(docSnap.data().storeId, docSnap.data().signupSource === 'self_service');
              } else {
                  setStore(null);
                  setLoading(false);
              }
          });
          return;
      }

      setStore(null);
      setLoading(false);
    });

    return () => {
      unsubscribeAuth();
      unsubscribeStore();
      unsubscribeUser();
    };

  }, []);

  return (
    <StoreContext.Provider value={{ store, loading }}>
      {children}
    </StoreContext.Provider>
  );
};

export function useStore() {
  return useContext(StoreContext);
}