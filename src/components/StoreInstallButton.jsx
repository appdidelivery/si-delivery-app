import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

// Listen before the storefront mounts (authentication can delay rendering).
let pendingInstall = null;
const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pendingInstall = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    pendingInstall = null;
    notify();
  });
}

export default function StoreInstallButton({ storeName, compact = false }) {
  const [installed, setInstalled] = useState(() => standalone());
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const update = () => setInstalled(standalone());
    const onInstalled = () => { setInstalled(true); setHelp(false); };
    const media = window.matchMedia('(display-mode: standalone)');
    listeners.add(update);
    window.addEventListener('appinstalled', onInstalled);
    media.addEventListener?.('change', update);
    update();
    return () => {
      listeners.delete(update);
      window.removeEventListener('appinstalled', onInstalled);
      media.removeEventListener?.('change', update);
    };
  }, []);
  if (installed) return null;
  const install = async () => {
    if (busy) return;
    if (!pendingInstall) { setHelp(v => !v); return; }
    const event = pendingInstall;
    pendingInstall = null;
    setBusy(true);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice?.outcome === 'accepted') setHelp(false);
    } catch { setHelp(true); }
    finally { setBusy(false); notify(); }
  };
  const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const embedded = /Instagram|FBAN|FBAV|WhatsApp/i.test(navigator.userAgent);
  return <div className={compact ? 'w-full mb-3' : 'mx-4 mt-3 mb-1'}>
    <button type="button" onClick={install} disabled={busy} aria-expanded={help}
      className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">
      <Download size={16} aria-hidden="true"/> {busy ? 'Abrindo instalação...' : 'Instalar app da loja'}
    </button>
    {help && <div role="status" className="relative rounded-xl border border-slate-200 bg-white mt-2 p-3 pr-9 text-xs text-slate-600">
      <button type="button" aria-label="Fechar instruções" onClick={() => setHelp(false)} className="absolute top-2 right-2"><X size={16}/></button>
      <strong className="block mb-1">Adicionar {storeName || 'a loja'} à tela inicial</strong>
      {embedded ? 'Abra esta loja no Safari ou Chrome do seu celular e siga a opção de instalação do navegador.' : ios ? 'No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.' : 'No menu do navegador, procure Instalar aplicativo ou Adicionar à tela inicial. Se essa opção não estiver disponível, abra a loja no Chrome ou Edge atualizado.'}
    </div>}
  </div>;
}
