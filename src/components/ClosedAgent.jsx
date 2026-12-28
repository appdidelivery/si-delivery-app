import React from 'react';

export default function ClosedAgent({storeId, form, update}) {
  const enabled = form.closedAgentEnabled ?? (storeId === 'acailuisa');
  const set = patch => update(prev => ({...prev,...patch}));
  return <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-3 text-xs text-slate-800">
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <strong>Modo conversacional • Loja fechada</strong>
      <input type="checkbox" role="switch" className="w-6 h-6 accent-emerald-600 shrink-0" checked={enabled}
        onChange={e=>set({closedAgentEnabled:e.target.checked})}/>
    </label>
    <p>{enabled ? 'Ativo. Substitui a mensagem de ausência, responde sobre horários e cardápio e encaminha dúvidas à equipe. Não aceita pedidos.' : 'Desativado. Vale a configuração de ausência abaixo.'}</p>
    <label className="flex items-center justify-between gap-3 cursor-pointer p-3 rounded-xl bg-white border border-amber-200">
      <span><strong>Transferir dúvidas fora do roteiro</strong><small className="block text-slate-600">Na loja aberta ou fechada: registra alerta e pausa o robô até a equipe encerrar o atendimento.</small></span>
      <input type="checkbox" role="switch" aria-label="Transferir dúvidas fora do roteiro"
        className="w-6 h-6 accent-amber-600 shrink-0"
        checked={form.handoffOnUnknown ?? (storeId === 'acailuisa')}
        onChange={e=>set({handoffOnUnknown:e.target.checked})}/>
    </label>
    {enabled && <>
      <label className="block">Estilo de atendimento
        <select className="block w-full mt-1 bg-white rounded-xl p-3 text-sm" value={form.closedStyle || 'warm'} onChange={e=>set({closedStyle:e.target.value})}>
          <option value="warm">Acolhedor com emojis</option>
          <option value="formal">Profissional</option>
          <option value="brief">Direto e curto</option>
        </select>
      </label>
      <label className="flex gap-2 items-center"><input type="checkbox" className="w-5 h-5 accent-emerald-600" checked={form.closedUseName !== false} onChange={e=>set({closedUseName:e.target.checked})}/>Usar o primeiro nome na saudação</label>
      <label className="block">Recado opcional na primeira resposta
        <textarea className="block w-full mt-1 rounded-xl p-3 text-sm" rows={2} maxLength={180} placeholder="Ex. Você pode deixar sua dúvida por aqui." value={form.closedNote || ''} onChange={e=>set({closedNote:e.target.value})}/>
      </label>
      <p>Para entender dúvidas, o assistente pode usar o Gemini. A conversa fica no painel do WhatsApp.</p>
    </>}
    <p className="font-semibold">Salve a integração para aplicar as mudanças.</p>
  </section>;
}
