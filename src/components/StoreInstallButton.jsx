import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { storeInstallTheme, storeLogoUrl, VELO_DEFAULT_ICON } from '../utils/storeBranding';

// The beforeinstallprompt listener lives in index.html, before React loads.
const installState = () => window.__veloPwaInstall;
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true || installState()?.installed === true;
const canPrompt = () => Boolean(installState()?.prompt);

export default function StoreInstallButton({ storeName, storeProfile = {}, storeId, compact = false }) {
  const theme = storeInstallTheme({ ...storeProfile, name: storeName || storeProfile.name });
  const logo = storeLogoUrl(storeProfile, storeId, window.location.origin);
  const [installed, setInstalled] = useState(() => standalone());
  const [ready, setReady] = useState(canPrompt);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const update = () => {
      setInstalled(standalone());
      setReady(canPrompt());
      if (standalone()) setHelp(false);
    };
    const media = window.matchMedia('(display-mode: standalone)');
    window.addEventListener('velo-pwa-install-change', update);
    media.addEventListener?.('change', update);
    update();
    return () => {
      window.removeEventListener('velo-pwa-install-change', update);
      media.removeEventListener?.('change', update);
    };
  }, []);
  const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const embedded = /Instagram|FBAN|FBAV|WhatsApp/i.test(navigator.userAgent);
  // Never promise one-tap installation when the browser has not offered a prompt.
  if (installed || (!ready && !busy && !(ios && !embedded))) return null;
  const install = async () => {
    if (busy) return;
    const state = installState();
    const event = state?.prompt;
    if (!event) {
      if (ios && !embedded) setHelp(v => !v);
      else setReady(false);
      return;
    }
    state.prompt = null;
    setBusy(true);
    setHelp(false);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice?.outcome === 'accepted') {
        state.installed = true;
        setInstalled(true);
      }
    } catch {
      // The prompt is single-use; wait for a fresh browser event.
    } finally {
      setReady(canPrompt());
      setBusy(false);
      window.dispatchEvent(new Event('velo-pwa-install-change'));
    }
  };
  return <div className={compact ? 'w-full mb-3' : 'mx-4 mt-3 mb-1'}>
    <section aria-label="Aplicativo da loja" className={`relative overflow-hidden rounded-2xl text-white shadow-sm ${compact ? 'p-3' : 'p-3.5'}`}
      style={{ background: `linear-gradient(120deg, ${theme.base}, ${theme.end})` }}>
      <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-12 h-36 w-36 rounded-full border-[16px] border-white/10"/>
      <div className="relative flex items-center gap-3 mb-3">
        <div className="shrink-0 w-12 h-12 rounded-xl bg-white p-1 shadow-sm">
          <img src={logo} alt="" className="w-full h-full object-contain rounded-lg" onError={event => { if (event.currentTarget.dataset.fallback) return; event.currentTarget.dataset.fallback='1'; event.currentTarget.src=VELO_DEFAULT_ICON; }}/>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-tight font-extrabold">{theme.title}</p>
          <p className="text-xs leading-snug mt-1">Peça mais rápido pelo app da loja.</p>
        </div>
      </div>
      <button type="button" onClick={install} disabled={busy} aria-expanded={help}
        className="relative w-full flex items-center justify-center gap-2 rounded-xl bg-white px-3 py-2.5 text-xs font-extrabold shadow-sm active:scale-[0.98] transition-transform disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" style={{color:theme.base}}>
        <Download size={17} aria-hidden="true"/> {busy ? 'Abrindo instalação...' : ready ? 'Instalar aplicativo' : 'Adicionar à tela inicial'}
      </button>
    </section>
    {help && <div role="status" className="relative rounded-xl border border-slate-200 bg-white mt-2 p-3 pr-9 text-xs text-slate-600">
      <button type="button" aria-label="Fechar instruções" onClick={() => setHelp(false)} className="absolute top-2 right-2"><X size={16}/></button>
      <strong className="block mb-1">Adicionar {storeName || 'a loja'} à tela inicial</strong>
      No Safari, toque em Compartilhar e em Adicionar à Tela de Início.
    </div>}
  </div>;
}
