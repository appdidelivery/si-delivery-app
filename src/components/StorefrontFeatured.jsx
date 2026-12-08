import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Star, Camera, ChevronRight } from 'lucide-react';
import { db } from '../services/firebase';
import { effectivePromoPrice } from '../lib/promotions';
import { isWeightedProduct } from '../lib/weightProducts';
import { getFeaturedProducts } from '../lib/storefrontCategoryOrder.js';

export default function StorefrontFeatured({storeId, theme, ingredients, controlIngredients, onOpen}) {
    const [snapshot, setSnapshot] = useState({storeId:null, products:[]});
    const [clock,setClock] = useState(() => Date.now());
    useEffect(() => {
        if (!storeId) return;
        const unsubscribe = onSnapshot(query(collection(db,'products'),where('storeId','==',storeId),where('storefrontFeatured','==',true)), snap => {
            setSnapshot({storeId,products:snap.docs.map(d=>({...d.data(),id:d.id}))});
        }, error => {
            setSnapshot({storeId,products:[]});
            console.error('Erro ao carregar Destaques:',error);
        });
        return unsubscribe;
    },[storeId]);
    useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),15000);return()=>clearInterval(timer)},[]);
    const items=useMemo(()=>snapshot.storeId===storeId?getFeaturedProducts(snapshot.products,storeId).filter(p=>!controlIngredients||!p.consumedIngredients?.some(ci=>{
        const item=(ingredients||[]).find(i=>i.id===ci.ingredientId);
        return item && Number(item.stock||0)<Number(ci.qty);
    })):[],[snapshot,storeId,ingredients,controlIngredients]);
    if(!items.length)return null;
    return <section id="storefront-featured" aria-label="Destaques" className="px-6 mt-6">
        <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-black italic tracking-tighter uppercase flex items-center gap-2"><Star size={23} className="text-amber-500" fill="currentColor"/> Destaques</h2>
            <span className="flex items-center gap-1 text-[10px] font-bold text-slate-400 uppercase">Deslize <ChevronRight size={15}/></span>
        </div>
        <div className="flex gap-3 overflow-x-auto custom-scrollbar snap-x snap-mandatory pb-3" tabIndex={0} aria-label="Carrossel de produtos em destaque">
            {items.map(p=>{
                const promo=effectivePromoPrice(p,clock);
                const price=Number(p.price||0);
                return <button type="button" key={p.id} onClick={()=>onOpen({...p,promotionalPrice:promo,promotionOriginalPrice:Number(p.promotionalPrice||0)})} className="shrink-0 w-40 md:w-48 snap-start bg-white rounded-3xl p-3 border border-slate-100 shadow-sm flex flex-col text-left hover:shadow-md focus-visible:ring-2 focus-visible:ring-amber-500">
                    <div className="aspect-square w-full rounded-2xl overflow-hidden bg-slate-50 flex items-center justify-center">
                        {p.imageUrl?<img loading="lazy" decoding="async" src={p.imageUrl} alt={p.name} className="w-full h-full object-contain p-1" onError={e=>{e.currentTarget.style.visibility='hidden'}}/>:<Camera size={32} className="text-slate-300"/>}
                    </div>
                    <h3 className="mt-3 mb-2 text-xs font-black uppercase text-slate-800 line-clamp-2 min-h-8">{p.name}{isWeightedProduct(p)?' · R$/kg':''}</h3>
                    <div className="mt-auto">{promo>0&&<span className="block text-[10px] text-slate-400 line-through">R$ {price.toFixed(2)}</span>}<span className={theme.text+' font-black text-base'}>R$ {(promo>0?promo:price).toFixed(2)}</span></div>
                </button>;
            })}
        </div>
    </section>;
}
