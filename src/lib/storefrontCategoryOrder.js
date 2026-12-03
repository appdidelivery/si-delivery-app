export function orderStoreCategories(categories) {
  return [...categories].filter(c=>c.isActive!==false).sort((a,b)=>(Number(a.order)||0)-(Number(b.order)||0)||String(a.name||'').localeCompare(String(b.name||''),'pt-BR')||String(a.id||'').localeCompare(String(b.id||'')));
}

export function productMatchesCategory(product, name) {
  return product.category===name || (Array.isArray(product.categories)&&product.categories.includes(name));
}

export function orderProductsByCategory(products, categories) {
  const ranks=new Map(orderStoreCategories(categories).map((c,i)=>[c.name,i]));
  const rank=p=>Math.min(ranks.get(p.category)??Infinity,...(Array.isArray(p.categories)?p.categories.map(c=>ranks.get(c)??Infinity):[]));
  return [...products].sort((a,b)=>{const ra=rank(a),rb=rank(b);return ra===rb?0:ra-rb;});
}

export function getFeaturedProducts(products,storeId) {
    return products.filter(p=>p.storeId===storeId&&p.storefrontFeatured===true&&p.isActive!==false&&(p.stock==null||p.stock===''||Number(p.stock)>0)).sort((a,b)=>(Number(a.order)||0)-(Number(b.order)||0)||String(a.name||'').localeCompare(String(b.name||''),'pt-BR')||String(a.id||'').localeCompare(String(b.id||'')));
}
