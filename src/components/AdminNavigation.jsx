import React, {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Search,X,Lock,ChevronRight,RefreshCw,ExternalLink,LogOut} from 'lucide-react';
import {groupMenu,searchMenu} from '../lib/adminNavigation.js';

export default function AdminNavigation({menu,activeTab,onSelect,onClose,getBadgeCount,storeName,storeLogo,storeUrl,version,onUpdate,onLogout,user,children}) {
  const [query,setQuery]=useState('');
  const dialogRef=useRef(null);
  const searchRef=useRef(null);
  const closeRef=useRef(onClose);
  closeRef.current=onClose;
  useEffect(()=>{
    const previous=document.activeElement;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    // Focus the close button rather than opening the mobile keyboard on mount.
    dialogRef.current?.querySelector('button')?.focus();
    const keydown=e=>{
      if(e.key==='Escape'){e.preventDefault();closeRef.current();return;}
      if(e.key!=='Tab'||!dialogRef.current)return;
      const focusable=Array.from(dialogRef.current.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"]')).filter(el=>el.getClientRects().length);
      if(!focusable.length)return;
      const first=focusable[0],last=focusable[focusable.length-1];
      if(e.shiftKey&&(document.activeElement===first||!dialogRef.current.contains(document.activeElement))){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&(document.activeElement===last||!dialogRef.current.contains(document.activeElement))){e.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',keydown);
    return ()=>{document.removeEventListener('keydown',keydown);document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});};
  },[]);
  const searching=query.trim().length>0;
  const results=searchMenu(menu,query);
  const sections=searching?[{title:'Resultados da busca',items:results}]:groupMenu(menu.primary);
  return createPortal(
    <div className="fixed inset-0 z-[90]">
      <div className="absolute inset-0 bg-slate-950/55" onClick={onClose} aria-hidden="true"/>
      <aside id="velo-admin-navigation" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="velo-menu-title" className="absolute left-0 top-0 bottom-0 flex w-full max-w-[380px] flex-col bg-white text-slate-800 shadow-2xl overflow-hidden" style={{height:'100%',maxHeight:'100%',paddingTop:'env(safe-area-inset-top, 0px)',paddingBottom:'env(safe-area-inset-bottom, 0px)'}}>
        <header className="shrink-0 px-4 pt-4 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {storeLogo&&<img src={storeLogo} alt="" className="h-10 w-10 shrink-0 rounded-xl object-cover border border-slate-100"/>}
              <div className="min-w-0"><h2 id="velo-menu-title" className="text-base font-black">Menu da loja</h2><p className="truncate text-xs text-slate-500">{storeName}</p></div>
            </div>
            <button type="button" onClick={onClose} aria-label="Fechar menu" className="shrink-0 rounded-xl bg-slate-100 p-3 text-slate-700"><X size={20}/></button>
          </div>
          <form role="search" className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:border-blue-500" onSubmit={e=>{e.preventDefault();if(results.length)onSelect(results[0]);}}>
            <Search size={19} className="shrink-0 text-slate-500"/>
            <input ref={searchRef} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar pedidos, produtos..." aria-label="Buscar funcionalidades" className="min-w-0 flex-1 bg-transparent py-3 text-base outline-none"/>
            {query&&<button type="button" aria-label="Limpar busca" onClick={()=>{setQuery('');searchRef.current?.focus();}} className="p-2 text-slate-500"><X size={17}/></button>}
          </form>
          <p className="mt-2 text-xs text-slate-500" aria-live="polite">{searching?results.length+' resultado(s)':menu.primary.length+' funcionalidades disponíveis no menu'}</p>
        </header>
        <nav aria-label="Funcionalidades da loja" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3" style={{WebkitOverflowScrolling:'touch',scrollbarGutter:'stable'}}>
          {!searching&&children}
          {searching&&!results.length&&<div className="p-5 text-center text-sm text-slate-500">Nenhuma funcionalidade encontrada. Tente outro termo.</div>}
          {sections.map(section=><section key={section.title} className="mb-4">
            <h3 className="px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-500">{section.title}</h3>
            <div className="space-y-1">{section.items.map(item=>{
              const active=activeTab===item.tab&&item.primary;
              const count=item.locked?0:getBadgeCount(item.tab);
              return <button key={item.key} type="button" aria-current={active?'page':undefined} onClick={()=>onSelect(item)} className={'flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors '+(active?'bg-blue-600 text-white':item.locked?'bg-slate-50 text-slate-500':'text-slate-700 hover:bg-blue-50 hover:text-blue-700')}>
                <span className="shrink-0">{item.icon}</span><span className="min-w-0 flex-1 break-words">{item.label}</span>
                {item.locked?<Lock size={15} aria-label="Recurso de outro plano" className="shrink-0"/>:count>0?<span className="rounded-full bg-red-600 px-2 py-1 text-xs font-bold text-white">{count>99?'99+':count}</span>:<ChevronRight size={15} className="shrink-0 opacity-50"/>}
              </button>;
            })}</div>
          </section>)}
        </nav>
        <footer className="shrink-0 border-t border-slate-100 px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500"><span>Velo · {version}</span><button type="button" onClick={()=>{onClose();onUpdate();}} className="flex items-center gap-1 py-2 font-bold text-blue-600"><RefreshCw size={13}/> Atualizar painel</button></div>
          <div className="mt-1 flex items-center gap-2">
            {storeUrl&&<a href={storeUrl} target="_blank" rel="noopener noreferrer" className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-50 py-3 text-xs font-bold text-blue-700"><ExternalLink size={15}/> Ver loja</a>}
            <button type="button" onClick={()=>{onClose();onLogout();}} className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-xs font-bold text-red-600"><LogOut size={15}/> Sair</button>
          </div>
          <p className="mt-2 truncate text-xs text-slate-500" title={user?.email}>{user?.displayName||user?.email||'Usuário'}</p>
        </footer>
      </aside>
    </div>, document.body);
}
