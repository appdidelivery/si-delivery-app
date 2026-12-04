import { useState, useEffect, useMemo } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase';
import { effectivePromoPrice } from '../lib/promotions';
import { orderProductsByCategory, productMatchesCategory } from '../lib/storefrontCategoryOrder.js';
const EMPTY_CATEGORIES = [];

export default function useProducts(storeId, activeCategory, searchTerm, categories = EMPTY_CATEGORIES) {
    const [catalog, setCatalog] = useState({ storeId: null, products: [], loading: true });
    const allProducts = catalog.storeId === storeId ? catalog.products : [];
    const loading = Boolean(storeId) && (catalog.storeId !== storeId || catalog.loading);
    const [visibleCount, setVisibleCount] = useState(12);
    const [promotionClock, setPromotionClock] = useState(() => Date.now());
    useEffect(() => {
      const id = setInterval(() => setPromotionClock(Date.now()), 15000);
      return () => clearInterval(id);
    }, []);

    // Uma assinatura por loja: alterações do painel chegam à vitrine sem
    // reutilizar um catálogo antigo do sessionStorage ou consultar por polling.
    useEffect(() => {
        if (!storeId) return;
        let active = true;
        setCatalog({ storeId, products: [], loading: true });
        const unsubscribe = onSnapshot(
            query(collection(db, 'products'), where('storeId', '==', storeId)),
            snapshot => {
                if (!active) return;
                const docs = snapshot.docs.map(d => ({ ...d.data(), id: d.id }))
                    .filter(p => p.storeId === storeId && p.isActive !== false);
                docs.sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
                setCatalog({ storeId, products: docs, loading: false });
            },
            error => {
                if (!active) return;
                console.error('Erro ao buscar produtos:', error);
                setCatalog(previous => previous.storeId === storeId
                    ? { ...previous, loading: false }
                    : { storeId, products: [], loading: false });
            }
        );
        return () => { active = false; unsubscribe(); };
    }, [storeId]);

    // Reseta a paginação ao trocar de categoria
    useEffect(() => {
        setVisibleCount(12);
    }, [storeId, activeCategory, searchTerm]);

    // Motor In-Memory de Filtro, Busca e Paginação (Super Rápido)
    const { products, hasMore } = useMemo(() => {
        let filtered = allProducts;

        if (activeCategory && activeCategory !== 'all') {
            filtered = filtered.filter(p => productMatchesCategory(p, activeCategory));
        }

        if (searchTerm) {
            const term = searchTerm.toLowerCase().trim();
            filtered = filtered.filter(p => 
                p.name.toLowerCase().includes(term) || 
                (p.description && p.description.toLowerCase().includes(term))
            );
        }

        if (!activeCategory || activeCategory === 'all') {
            filtered = orderProductsByCategory(filtered, categories);
        }

        const paginated = filtered.slice(0, visibleCount).map(p => ({
          ...p,
          promotionOriginalPrice: Number(p.promotionalPrice || 0),
          promotionalPrice: effectivePromoPrice(p, promotionClock)
        }));
        const hasMoreItems = visibleCount < filtered.length;

        return { products: paginated, hasMore: hasMoreItems };
    }, [allProducts, activeCategory, searchTerm, visibleCount, promotionClock, categories]);

    return { 
        products, 
        loading, 
        loadingMore: false, 
        hasMore, 
        loadMore: () => {
            if (hasMore) setVisibleCount(prev => prev + 12);
        } 
    };
}