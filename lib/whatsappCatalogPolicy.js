// Shared, side-effect-free catalog policy (server and client).
export function canSendCatalogTemplate(t,category,storeId) {
  if (!t || t.category!==category || !['UTILITY','MARKETING'].includes(category) || t.status!=='APPROVED' || t.language!=='pt_BR' || t.unsupported) return false;
  if (t.name==='velo_momentos_bebidas') return category==='MARKETING' && storeId==='csi' && t.bodyVariableCount===1;
  if (t.name==='velo_lancamento_dinamico') return category==='MARKETING' && t.bodyVariableCount===2;
  return Number.isInteger(t.bodyVariableCount) && t.bodyVariableCount>=0 && t.bodyVariableCount<=20;
}
export function validCatalogVariables(t,vars) {
  return Array.isArray(vars) && vars.length===t?.bodyVariableCount && vars.every(v=>typeof v==='string' && v.trim().length>0 && v.length<=1024 && !/[\r\n\t]| {5,}/.test(v));
}
export function renderCatalogBody(t,vars=[]) {
  return String(t?.bodyText||'').replace(/\{\{\s*(\d+)\s*\}\}/g,(match,n)=>vars[Number(n)-1]||match);
}
export function catalogChatKey(phone) {
  let value=String(phone||'').replace(/\D/g,'');
  if(value.startsWith('55')&&value.length>=12)value=value.slice(2);
  if(value.length===10)value=value.slice(0,2)+'9'+value.slice(2);
  return value;
}
