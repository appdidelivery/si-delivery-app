// Navegação e busca usam o mesmo catálogo e as mesmas regras de acesso.
export const MENU_GROUPS = [
  { title: 'Operação', ids: ['dashboard','orders','manual','fleet','abandoned','chat'] },
  { title: 'Catálogo e estoque', ids: ['products','categories','ingredients','banners'] },
  { title: 'Clientes e crescimento', ids: ['customers','marketing','partners','google_business','meta_ads','insights','datafuel'] },
  { title: 'Gestão da loja', ids: ['finance','fiscal','team','store_settings','integrations'] },
];
const aliases = {
  dashboard: 'painel resumo inicio dashboard vendas',
  orders: 'pedido pedidos encomenda compras historico gerenciar pedidos acompanhamento status entrega',
  manual: 'pdv caixa balcao comanda pedido manual lancar pedido',
  fleet: 'entregador motoboy entrega frota rastreio',
  abandoned: 'carrinho abandonado perdido recuperacao',
  chat: 'whatsapp wpp atendimento conversa mensagens',
  products: 'produto estoque cardapio catalogo preco item cadastro',
  categories: 'categoria secao cardapio menu',
  ingredients: 'insumo ingrediente ficha tecnica',
  banners: 'banner imagem foto capa',
  customers: 'cliente crm vip cadastro consumidor',
  marketing: 'campanha cupom desconto promocao fidelidade cashback link bio linkbio linktree instagram',
  partners: 'parceiro afiliado influenciador comissao',
  google_business: 'google meu negocio gmb perfil empresa mapas',
  meta_ads: 'anuncio meta instagram facebook ads trafego',
  insights: 'ia inteligencia artificial consultoria',
  datafuel: 'dados analytics ga4 relatorio indicadores data fuel',
  finance: 'financeiro recebimento pagamento pix caixa faturamento',
  fiscal: 'nota fiscal nfe nfce cupom fiscal',
  team: 'equipe funcionario usuario acesso permissao',
  store_settings: 'configuracao loja horario frete dominio vitrine',
  integrations: 'integracao api whatsapp meta google pixel gtm',
};
export function normalizeMenuText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
export function buildMenu(items, shortcuts, hasPermission, hasFeatureAccess, ingredientsEnabled) {
  const allowed = items.filter(item => (item.id !== 'ingredients' || ingredientsEnabled) && hasPermission(item.id));
  const primary = allowed.map(item => ({...item, label:item.name, tab:item.id, locked:!hasFeatureAccess(item.id), keywords:aliases[item.id] || '', key:item.id, primary:true}));
  const byId = new Map(primary.map(item=>[item.id,item]));
  const actions = shortcuts.filter(item=>byId.has(item.tab)).map((item,i)=>({...item, key:'shortcut-'+i, locked:byId.get(item.tab).locked, primary:false}));
  return {primary, actions};
}
export function searchMenu(menu, query) {
  const q=normalizeMenuText(query);
  if(!q) return [];
  const tokens=q.split(' ');
  return [...menu.primary,...menu.actions].map(item=>{
    const label=normalizeMenuText(item.label), haystack=normalizeMenuText([item.label,item.tab,...(Array.isArray(item.keywords)?item.keywords:[item.keywords])].join(' '));
    if(!tokens.every(token=>haystack.includes(token)||(token.length>3&&token.endsWith('s')&&haystack.includes(token.slice(0,-1)))))return null;
    return {item,score:(label===q?100:label.startsWith(q)?70:label.includes(q)?50:10)+(item.primary?5:0)};
  }).filter(Boolean).sort((a,b)=>b.score-a.score).map(x=>x.item);
}
export function groupMenu(items) {
  const assigned=new Set(MENU_GROUPS.flatMap(group=>group.ids));
  return [...MENU_GROUPS.map(group=>({...group, items:group.ids.map(id=>items.find(item=>item.id===id)).filter(Boolean)})), {title:'Outras funcionalidades',items:items.filter(item=>!assigned.has(item.id))}].filter(group=>group.items.length);
}
