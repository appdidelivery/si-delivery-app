import React, { useCallback, useEffect, useRef, useState } from 'react';
import { authenticatedFetch } from '../utils/apiAuth';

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
    return () => { generation.current++; };
  }, [refresh]);
  return { ...(catalog.storeId === storeId ? catalog : empty), refresh };
}

export function canSendCatalogTemplate(t, category, storeId) {
  if (!t || t.category !== category || t.status !== 'APPROVED' || t.language !== 'pt_BR' || t.unsupported) return false;
  if (t.staticSend) return true;
  return category === 'MARKETING' && (
    (storeId === 'csi' && t.name === 'velo_momentos_bebidas' && t.bodyVariableCount === 1) ||
    (t.name === 'velo_lancamento_dinamico' && t.bodyVariableCount === 2)
  );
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
      <p>WABA {catalog.wabaId} · {catalog.templates.length} modelos · {catalog.templates.filter(t=>t.status==='APPROVED').length} aprovados</p>
      {showList && <div className="space-y-2 max-h-56 overflow-y-auto">
        {catalog.templates.map(t => <div key={t.id} className="rounded bg-white border border-slate-200 p-2 break-all">
          <strong>{t.name}</strong><p>{categoryNames[t.category] || t.category} · {t.language} · {templateStatusLabel(t)}</p>
          {t.status==='APPROVED' && !canSendCatalogTemplate(t,t.category,storeId) && <p className="text-amber-700">Formato ou idioma ainda não suportado para envio pelo painel.</p>}
        </div>)}
        {!catalog.templates.length && <p>Nenhum modelo retornado pela Meta.</p>}
      </div>}
    </>}
  </div>;
}

export default function WhatsAppTemplateCatalog({ storeId }) {
  const catalog = useWhatsAppTemplates(storeId);
  return <WhatsAppCatalogStatus storeId={storeId} catalog={catalog} showList />;
}
