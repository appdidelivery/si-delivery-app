import React, { useCallback, useEffect, useRef, useState } from 'react';
import { authenticatedFetch } from '../utils/apiAuth';
import { canSendCatalogTemplate, renderCatalogBody } from '../../lib/whatsappCatalogPolicy.js';
export { canSendCatalogTemplate } from '../../lib/whatsappCatalogPolicy.js';

const empty = { storeId: null, templates: [], needsWaba: false, wabaId: '', error: '', loading: true };
export function useWhatsAppTemplates(storeId, active = true) {
  const [catalog, setCatalog] = useState(empty);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!storeId || !active) return;
    const id = ++generation.current;
    setCatalog({ ...empty, storeId });
    try {
      const res = await authenticatedFetch('/api/whatsapp-send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_templates', storeId })
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Não foi possível consultar os modelos.');
      if (generation.current === id) setCatalog({ ...empty, ...result, storeId, loading: false });
    } catch (error) {
      if (generation.current === id) setCatalog({ ...empty, storeId, loading: false, error: error.message || 'Falha de consulta.' });
    }
  }, [storeId, active]);
  useEffect(() => {
    refresh();
    if(!active)return;
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')refresh();},60000);
    return () => { window.clearInterval(timer); generation.current++; };
  }, [refresh]);
  return { ...(active && catalog.storeId === storeId ? catalog : empty), refresh };
}

export function CatalogVariableFields({ template, values, onChange, disabled=false, special=false }) {
  if (!template) return null;
  return <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
    {template.bodyVariableCount>0 && !special && Array.from({length:template.bodyVariableCount},(_,i)=>
      <label key={i} className="block text-xs font-bold">Variável {i+1}
        <input aria-label={'Variável '+(i+1)} value={values[i]||''} maxLength={1024} disabled={disabled}
          onChange={e=>onChange(Array.from({length:template.bodyVariableCount},(_,j)=>j===i?e.target.value:values[j]||''))}
          placeholder={'Preencha {{'+(i+1)+'}}'} className="block w-full p-2 rounded-lg border bg-white mt-1 text-sm font-normal"/>
      </label>)}
    <p className="text-xs font-bold">Prévia do modelo · {template.category==='UTILITY'?'Utilidade':'Marketing'}</p>
    <p className="text-sm whitespace-pre-wrap break-words">{renderCatalogBody(template,values)}</p>
    <p className="text-xs text-slate-500">Envios podem gerar cobranças da Meta. O preço depende da categoria e do país do destinatário.</p>
  </div>;
}

const statusNames = { APPROVED:'Aprovado', PENDING:'Em análise', REJECTED:'Rejeitado', PAUSED:'Pausado', DISABLED:'Desativado', IN_APPEAL:'Em recurso', PENDING_DELETION:'Exclusão pendente', DELETED:'Excluído', LIMIT_EXCEEDED:'Limite excedido', ARCHIVED:'Arquivado' };
const categoryNames = { MARKETING:'Marketing', UTILITY:'Utilidade', AUTHENTICATION:'Autenticação' };
export function templateStatusLabel(t) {
  return statusNames[t.status] || t.status || 'Status desconhecido';
}
export function templateOptionLabel(t, category, storeId) {
  return t.name + ' — ' + templateStatusLabel(t) + (t.language !== 'pt_BR' ? ' ('+t.language+')' : '') +
    (t.status === 'APPROVED' && t.language === 'pt_BR' && !canSendCatalogTemplate(t, category, storeId) ? ' · formato não suportado' : '');
}

export function WhatsAppCatalogStatus({ storeId, catalog, showList = false }) {
  const [wabaId, setWabaId] = useState('');
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState('');
  useEffect(() => { setWabaId(''); setLinkError(''); }, [storeId]);
  const link = async () => {
    if (!/^\d{6,30}$/.test(wabaId.trim()) || linking) return;
    setLinkError('');
    setLinking(true);
    try {
      const res = await authenticatedFetch('/api/whatsapp-send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'link_waba', storeId, wabaId: wabaId.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível vincular a WABA.');
      setWabaId('');
      await catalog.refresh();
    } catch (err) { setLinkError(err.message || 'Falha na validação.'); }
    finally { setLinking(false); }
  };
  return <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs text-slate-700">
    <div className="flex items-center justify-between gap-2">
      <strong>Modelos oficiais desta loja</strong>
      <button type="button" className="text-blue-700 font-bold" onClick={catalog.refresh} disabled={catalog.loading || linking}>Atualizar</button>
    </div>
    {catalog.loading ? <p role="status">Consultando Meta...</p> : catalog.error ? <p role="alert" className="text-red-700">{catalog.error}</p> : catalog.needsWaba ? <>
      <p>Vincule o ID da conta de mensagens (WABA ID). É diferente do ID do telefone; a Meta confirma se o número ativo pertence à conta antes de salvar.</p>
      <div className="flex flex-wrap gap-2">
        <input aria-label="WABA ID" inputMode="numeric" value={wabaId} onChange={e => setWabaId(e.target.value.replace(/\D/g,''))} placeholder="WABA ID" className="min-w-0 flex-1 p-2 rounded border border-slate-300 bg-white"/>
        <button type="button" disabled={linking || !/^\d{6,30}$/.test(wabaId)} onClick={link} className="px-3 py-2 bg-blue-700 text-white font-bold rounded disabled:opacity-40">{linking ? 'Validando...' : 'Validar e vincular'}</button>
      </div>
      {linkError && <p role="alert" className="text-red-700">{linkError}</p>}
    </> : <>
      <p>WABA {catalog.wabaId} · {catalog.templates.length} modelos · {catalog.templates.filter(t=>t.status==='APPROVED').length} aprovados · atualização a cada minuto</p>
      {showList && <details><summary className="cursor-pointer font-bold text-blue-700">Consultar todos os modelos e status</summary><div className="space-y-2 max-h-56 overflow-y-auto mt-2">
        {catalog.templates.map(t => <div key={t.id} className="rounded bg-white border border-slate-200 p-2 break-all">
          <strong>{t.name}</strong><p>{categoryNames[t.category] || t.category} · {t.language} · {templateStatusLabel(t)}</p>
          {t.bodyText && <p className="whitespace-pre-wrap mt-1">{t.bodyText}</p>}
          {t.status==='APPROVED' && !canSendCatalogTemplate(t,t.category,storeId) && <p className="text-amber-700">Formato ou idioma ainda não suportado para envio pelo painel.</p>}
        </div>)}
        {!catalog.templates.length && <p>Nenhum modelo retornado pela Meta.</p>}
      </div></details>}
    </>}
  </div>;
}

export default function WhatsAppTemplateCatalog({ storeId }) {
  const catalog = useWhatsAppTemplates(storeId);
  return <WhatsAppCatalogStatus storeId={storeId} catalog={catalog} showList />;
}
