import React, { useState, useEffect } from 'react';
import { db } from '../services/firebase';
import { collection, query, onSnapshot, addDoc, updateDoc, doc, deleteDoc, serverTimestamp, runTransaction } from 'firebase/firestore';
import { NewProspect, ProspectWhatsApp } from '../components/ProspectWhatsApp';
import {SDR_SOURCE,safeHttps} from '../lib/veloSdrDiscovery.js';
import { disposition, eligibleSlot, normalizePhone, whatsappLink } from '../lib/prospectWhatsApp.js';
import { Search, Loader2, Send, Phone, MapPin, User, Settings, ArrowRight, ArrowLeft, Trash2, CheckCircle2, MessageCircle, Star, Store, Clock, Tag, X, CalendarClock, TrendingUp, AlertCircle, Target } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ProspectChat from '../components/ProspectChat'; // <-- Importando o Chat
import CentralOmnichannel from '../components/CentralOmnichannel'; // <-- Importando a Central Omnichannel

export default function ProspeccaoKanban() {
    const [leads, setLeads] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [activeView, setActiveView] = useState('funil'); // <-- Novo Estado para controlar as Abas
    
    // Filtros de Qualificação Velo
    const [filters, setFilters] = useState({
        onlyWithPhone: false,
        noWebsite: false,      // Ideal para vender a criação da loja
        noOrderLink: false,    // Identifica quem não tem cardápio digital
        hasInstagram: false,   // Bom para saber se o lead é engajado
        maxReviews: '',        // NOVO: Filtrar quem tem poucas ou zero avaliações
        segment: ''            // NOVO: Filtrar por palavra-chave (ex: Pizza)
    });
    
    // Estado para controlar qual lead está com o Chat aberto
    const [activeChatLead, setActiveChatLead] = useState(null);

    // NOVO: Controle do Modal de Abordagem Manual
    const [approachLead, setApproachLead] = useState(null);

    const [addingLead, setAddingLead] = useState(false);
    const [clock, setClock] = useState(() => new Date());
    useEffect(() => {
        const pulse = setInterval(() => setClock(new Date()), 15000);
        return () => clearInterval(pulse);
    }, []);
    // Carregar leads do Firebase
    useEffect(() => {
        const q = query(collection(db, 'leads_prospeccao'));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            const leadsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            // Ordena os mais recentes primeiro
            leadsData.sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
            setLeads(leadsData);
        });
        return () => unsubscribe();
    }, []);

    // Helper: Garante que a chamada API envie o token do admin, se existir
    const secureFetch = async (url, options) => {
        const token = localStorage.getItem('velo_admin_token') || sessionStorage.getItem('velo_admin_token');
        return fetch(url, {
            ...options,
            headers: {
                ...options.headers,
                'Authorization': token ? `Bearer ${token}` : ''
            }
        });
    };

    // 1. Buscar Leads no Google via Vercel Backend
    const handleSearchLeads = async (e) => {
        e.preventDefault();
        if (!searchTerm) return;
        setIsSearching(true);

        console.log(`🚀 [Frontend] Iniciando busca por: "${searchTerm}"`);

        try {
            // Alterado para usar a função de fetch segura para evitar bloqueio A2
            const response = await secureFetch('/api/prospeccao', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'prospeccao_serper', queryTerm: searchTerm })
            });
            
            const contentType = response.headers.get("content-type");
            if (!contentType || !contentType.includes("application/json")) {
                throw new Error("Erro na API da Vercel. Formato de resposta inválido.");
            }

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.error || 'Erro ao buscar no Serper');
            }

            console.log(`📦 [Frontend] O backend entregou ${data.leads.length} restaurantes brutos.`);

            let added = 0;
            for (const place of data.leads) {
                const rawPhone = place.phoneNumber || place.phone_number || place.formatted_phone_number || place.international_phone_number || place.phone || place.telefone;
                const leadName = place.title || place.name || 'Sem Nome';
                
                if (!rawPhone) continue; 

                let cleanPhone = String(rawPhone).replace(/\D/g, ''); 
                if (cleanPhone.length >= 10 && !cleanPhone.startsWith('55')) cleanPhone = `55${cleanPhone}`;
                if (cleanPhone.length < 10) continue;

                const isDuplicate = leads.some(l => l.phone === cleanPhone);
                
                if (!isDuplicate) {
                    const allUrls = [place.website, place.orderUrl].filter(Boolean).join(' ').toLowerCase();
                    let detectedMarketplace = null;
                    if (allUrls.includes('ifood')) detectedMarketplace = 'iFood';
                    else if (allUrls.includes('rappi')) detectedMarketplace = 'Rappi';
                    else if (allUrls.includes('aiqfome')) detectedMarketplace = 'Aiqfome';
                    else if (allUrls.includes('goomer') || allUrls.includes('anotaai') || allUrls.includes('menudino') || allUrls.includes('ola.click')) detectedMarketplace = 'Usa App Terceiro';

                    const leadCategory = place.categoryName || place.category || (place.categories ? place.categories[0] : 'Desconhecido');

                    await addDoc(collection(db, 'leads_prospeccao'), {
                        name: leadName,
                        phone: cleanPhone,
                        address: place.address || place.formatted_address || '',
                        website: place.website || '',
                        orderUrl: place.orderUrl || '',
                        instagram: place.instagram || '',
                        rating: place.rating || null,
                        reviewsCount: place.reviewsCount || 0,
                        isOpen: place.isOpen !== undefined ? place.isOpen : null,
                        marketplace: detectedMarketplace,
                        category: leadCategory, 
                        status: 'extracted',
                        createdAt: serverTimestamp()
                    });
                    added++;
                }
            }
            
            if (added > 0) alert(`🎯 Sucesso! ${added} novos restaurantes adicionados ao funil.`);
            else alert(`Nenhum lead NOVO foi adicionado. A pesquisa não retornou números inéditos.`);
            
        } catch (error) {
            alert(`Erro na busca: ${error.message}`);
        } finally {
            setIsSearching(false);
        }
    };

    // 2. Mudar Status no Kanban
    const handleChangeStatus = async (leadId, newStatus) => {
        try {
            const updatePayload = { 
                status: newStatus,
                updatedAt: serverTimestamp(),
                snoozeUntil: null 
            };
            await updateDoc(doc(db, 'leads_prospeccao', leadId), updatePayload);
        } catch (error) {
            alert('Erro ao atualizar status.');
        }
    };

    const handleDiscard = async (leadId) => {
        const reason = window.prompt('Motivo do descarte:', 'Sem perfil / Inviável');
        if (reason !== null) {
            try {
                await updateDoc(doc(db, 'leads_prospeccao', leadId), { status: 'discarded', discardReason: reason, snoozeUntil: null });
            } catch (error) {
                alert('Erro ao descartar lead.');
            }
        }
    };

    const handleSnooze = async (leadId) => {
        const days = window.prompt('Ocultar e retornar daqui a quantos dias?', '15');
        const parsedDays = parseInt(days, 10);
        if (!isNaN(parsedDays) && parsedDays > 0) {
            try {
                const futureDate = new Date();
                futureDate.setDate(futureDate.getDate() + parsedDays);
                await updateDoc(doc(db, 'leads_prospeccao', leadId), { snoozeUntil: futureDate.toISOString() });
                alert(`⏳ Card ocultado por ${parsedDays} dias.`);
            } catch (error) {
                alert('Erro ao agendar retorno.');
            }
        }
    };

    const liveApproach = leads.find(lead => lead.id === approachLead?.id);
    const leadRef = (id) => doc(db, 'leads_prospeccao', id);
    async function createManualLead(form) {
        const phone = normalizePhone(form.phone), name = form.name.trim();
        if (!phone || !name) throw Error('Informe nome e telefone comercial brasileiro.');
        if (leads.some(lead => normalizePhone(lead.phone) === phone)) throw Error('Este telefone já está no funil. Abra o cartão existente.');
        let website = '';
        if (form.website.trim()) {
            let url;
            try { url = new URL(form.website); } catch { throw Error('A fonte precisa ser um link HTTPS válido.'); }
            if (url.protocol !== 'https:' || url.username || url.password) throw Error('A fonte precisa ser um link HTTPS público.');
            website = url.href;
        }
        await runTransaction(db, async trx => {
            const ref = leadRef('manual-' + phone);
            if ((await trx.get(ref)).exists()) throw Error('Este telefone já está no funil.');
            trx.set(ref, {name, phone, website, category:form.category.trim(), status:'extracted', createdAt:serverTimestamp(), source:'manual'});
        });
    }
    async function saveWhatsApp(lead, values) {
        await runTransaction(db, async trx => {
            const ref = leadRef(lead.id), snapshot = await trx.get(ref);
            const current = snapshot.data();
            if (!current || disposition(current)==='blocked') throw Error('Este contato não está mais disponível para abordagem.');
            const phone = normalizePhone(current.phone);
            if (!whatsappLink(phone,values.message) || !eligibleSlot(values.scheduledFor)) throw Error('Confira telefone, mensagem e janela de segunda a quarta.');
            const old = current.whatsappPlan?.consent;
            const consent = values.consent ? {source:values.consent, at:old?.source===values.consent&&current.whatsappPlan?.phone===phone&&old?.at ? old.at : serverTimestamp()} : null;
            trx.update(ref, {whatsappPlan:{phone,message:values.message,scheduledFor:values.scheduledFor,timezone:'America/Sao_Paulo',consent},updatedAt:serverTimestamp()});
        });
    }
    async function markManualSent(lead) {
        await runTransaction(db, async trx => {
            const ref = leadRef(lead.id), snap = await trx.get(ref), current=snap.data();
            if (!current || ['blocked','no-consent','unprepared'].includes(disposition(current)) || current.whatsappPlan?.message!==lead.whatsappPlan?.message) throw Error('A abordagem mudou. Confira o cartão.');
            trx.update(ref, {status:'contacted',manualWhatsappSentAt:serverTimestamp(),updatedAt:serverTimestamp(),snoozeUntil:null});
        });
    }

    const handleDelete = async (leadId) => {
        if (window.confirm('Excluir este lead definitivamente?')) {
            await deleteDoc(doc(db, 'leads_prospeccao', leadId));
        }
    };

    // Estrutura das Colunas Kanban
    const COLUMNS = [
        { id: 'extracted', title: '🔍 Leads Extraídos', color: 'bg-slate-100', border: 'border-slate-200' },
        { id: 'contacted', title: '💬 Abordagem Inicial', color: 'bg-blue-50', border: 'border-blue-200' },
        { id: 'replied', title: '🔥 Responderam', color: 'bg-orange-50', border: 'border-orange-200' },
        { id: 'closed', title: '✅ Fechados', color: 'bg-green-50', border: 'border-green-200' },
        { id: 'discarded', title: '🗑️ DESCARTADOS', color: 'bg-slate-200/40', border: 'border-slate-400', headerBg: 'bg-slate-500/80', titleColor: 'text-white' }
    ];

    const LeadCard = ({ lead, colIndex }) => {
        // Inteligência 1: Follow-up Visual (Idade do Lead)
        let cardBorder = 'border-slate-200';
        let ageAlert = null;
        if (lead.status === 'contacted' && (lead.updatedAt || lead.createdAt)) {
            const stamp = lead.updatedAt || lead.createdAt;
            const timeMillis = stamp?.toMillis ? stamp.toMillis() : Date.now();
            const diffDays = Math.floor((Date.now() - timeMillis) / (1000 * 60 * 60 * 24));
            
            if (diffDays >= 3 && diffDays <= 5) {
                cardBorder = 'border-yellow-400 ring-2 ring-yellow-400/20';
                ageAlert = <span className="bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest shadow-sm">⚠️ {diffDays} dias parado</span>;
            } else if (diffDays > 5) {
                cardBorder = 'border-red-500 ring-2 ring-red-500/20';
                ageAlert = <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest shadow-sm">🚨 Gelado ({diffDays}d)</span>;
            }
        }

        const stage = disposition(lead, clock);
        const timingStatus = lead.status === 'extracted' && lead.whatsappPlan
            ? stage === 'ready'
                ? { text:'WhatsApp pronto', class:'bg-green-50 text-green-700 border-green-300' }
                : { text:stage==='no-consent'?'Aguardando autorização':stage==='scheduled'?'Abordagem agendada':'Revisar abordagem', class:'bg-amber-50 text-amber-700 border-amber-200' }
            : null;

        return (
            <motion.div layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`bg-white p-4 rounded-2xl shadow-sm border ${cardBorder} flex flex-col gap-2 relative group transition-all`}>
                <button onClick={() => handleDelete(lead.id)} className="absolute top-3 right-3 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 size={14}/></button>
                
                <div className="flex flex-col gap-1 items-start pr-6">
                    <h4 className="font-black text-slate-800 text-sm leading-tight">{lead.name}</h4>
                    {ageAlert}
                </div>
                
                {lead.phone && (
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                        <Phone size={12} className="text-blue-500"/> {lead.phone}
                    </div>
                )}
                {lead.address && (
                    <div className="flex items-start gap-1.5 text-[10px] text-slate-400 font-medium leading-tight">
                        <MapPin size={12} className="shrink-0 mt-0.5"/> {lead.address}
                    </div>
                )}

                <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {lead.category && lead.category !== 'Desconhecido' && (
                        <div className="flex items-center gap-1 bg-purple-50 text-purple-700 text-[9px] font-extrabold px-2 py-0.5 rounded-md border border-purple-200 shadow-sm" title="Segmento no Google">
                            <Tag size={10} /> {lead.category}
                        </div>
                    )}
                    {timingStatus && (
                        <div className={`flex items-center gap-1 text-[9px] font-extrabold px-2 py-0.5 rounded-md border shadow-sm ${timingStatus.class}`} title="Inteligência de Horário">
                            <AlertCircle size={10} /> {timingStatus.text}
                        </div>
                    )}
                    {lead.status === 'extracted' && lead.whatsappPlan?.scheduledFor && (
                        <span className="text-[10px] text-slate-600" title="Horário de Brasília">{lead.whatsappPlan.scheduledFor.replace(/^(\d{4})-(\d{2})-(\d{2})T/, '$3/$2 às ')}</span>
                    )}
                    {lead.isOpen !== null && lead.isOpen !== undefined && !timingStatus && (
                        <div className={`flex items-center gap-1 text-[9px] font-extrabold px-2 py-0.5 rounded-md border shadow-sm ${lead.isOpen ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                            <Clock size={10} /> {lead.isOpen ? 'Aberto Agora' : 'S.I / Fechado'}
                        </div>
                    )}
                </div>

                {lead.source === SDR_SOURCE && lead.sdrEvidence?.note && (
                    <div className="mt-1 rounded-md border border-emerald-100 bg-emerald-50/70 px-2 py-1.5 text-[10px] leading-snug text-emerald-950">
                        <div className="font-extrabold">Encontrado pelo SDR</div>
                        <p className="mt-0.5">{lead.sdrEvidence.note}</p>
                        {safeHttps(lead.sourceUrl) && <a className="mt-1 inline-block font-bold underline" href={lead.sourceUrl} target="_blank" rel="noopener noreferrer">Ver ficha pública</a>}
                    </div>
                )}

                {lead.status === 'discarded' && (
                    <div className="mt-2 bg-slate-200 border border-slate-300 rounded-md p-2 flex items-center justify-center text-[10px] text-slate-700 font-bold w-full uppercase tracking-wider">
                        {lead.discardReason || 'Inviável / Sem Resposta'}
                    </div>
                )}

                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div className="flex gap-1">
                        {colIndex > 0 && (
                            <button onClick={() => handleChangeStatus(lead.id, COLUMNS[colIndex - 1].id)} className="p-1.5 bg-slate-100 text-slate-500 rounded-lg hover:bg-slate-200 transition-colors" title="Voltar coluna"><ArrowLeft size={14}/></button>
                        )}
                        {colIndex < COLUMNS.length - 1 && (
                            <button onClick={() => handleChangeStatus(lead.id, COLUMNS[colIndex + 1].id)} className="p-1.5 bg-slate-100 text-slate-500 rounded-lg hover:bg-slate-200 transition-colors" title="Avançar coluna"><ArrowRight size={14}/></button>
                        )}
                        
                        {lead.status !== 'discarded' && lead.status !== 'closed' && (
                            <button onClick={() => handleDiscard(lead.id)} className="p-1.5 bg-red-50 text-red-400 rounded-lg hover:bg-red-500 hover:text-white transition-all ml-1 shadow-sm border border-red-100" title="Descartar">
                                <X size={14}/>
                            </button>
                        )}

                        {lead.status !== 'discarded' && lead.status !== 'closed' && lead.status !== 'extracted' && (
                            <button onClick={() => handleSnooze(lead.id)} className="p-1.5 bg-indigo-50 text-indigo-400 rounded-lg hover:bg-indigo-600 hover:text-white transition-all shadow-sm border border-indigo-100 ml-1" title="Retornar Depois (Snooze)">
                                <CalendarClock size={14}/>
                            </button>
                        )}
                    </div>

                    {stage === 'ready' && (
                        <a href={whatsappLink(lead.phone, lead.whatsappPlan.message)} target="_blank" rel="noopener noreferrer"
                           onClick={e => { if (disposition(lead,new Date()) !== 'ready') { e.preventDefault(); return; } setApproachLead({id:lead.id, opened:true}); }}
                           className="bg-green-700 text-white text-[10px] font-black uppercase px-3 py-1.5 rounded-lg flex items-center gap-1">
                            <MessageCircle size={12}/> Abrir WhatsApp
                        </a>
                    )}
                    {lead.status === 'extracted' && normalizePhone(lead.phone) && stage !== 'blocked' && stage !== 'ready' && (
                        <button onClick={() => setApproachLead(lead)} className="bg-blue-600 text-white text-[10px] font-black uppercase px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-blue-700 active:scale-95 shadow-sm">
                            <Send size={12}/> Preparar WhatsApp
                        </button>
                    )}
                    
                    {lead.status !== 'extracted' && lead.status !== 'discarded' && lead.phone && (
                        <button onClick={() => setActiveChatLead(lead)} className="bg-[#25D366] text-white text-[10px] font-black uppercase px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-[#1ebd59] active:scale-95 shadow-sm">
                            <MessageCircle size={12}/> Chat
                        </button>
                    )}

                    {lead.status === 'replied' && (
                        <button onClick={() => handleChangeStatus(lead.id, 'closed')} className="bg-green-500 text-white text-[10px] font-black uppercase px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-green-600 active:scale-95 shadow-sm">
                            <CheckCircle2 size={12}/> Vendeu
                        </button>
                    )}
                </div>
            </motion.div>
        );
    };

    return (
        <div className="min-h-screen bg-slate-100 flex flex-col font-sans">
            {/* Header */}
            <header className="bg-slate-900 text-white p-6 flex flex-col md:flex-row justify-between items-center gap-4 shrink-0 shadow-md relative z-20">
                <div className="flex items-center gap-4">
                    <div className="bg-gradient-to-tr from-blue-500 to-indigo-500 p-3 rounded-2xl shadow-lg">
                        <User size={28} className="text-white" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-black italic tracking-tighter uppercase">Velo Máquina de Vendas</h1>
                        <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Encontre restaurantes sem site</p>
                    </div>
                </div>

                <form onSubmit={handleSearchLeads} className="flex w-full md:w-auto gap-2">
                    <div className="relative w-full md:w-80">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                        <input 
                            type="text" 
                            placeholder="Ex: Sushi em Florianópolis, SC"
                            className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-800 text-white border-none outline-none focus:ring-2 ring-blue-500 font-bold placeholder:text-slate-500 text-sm"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <button type="submit" disabled={isSearching || !searchTerm} className="bg-blue-600 hover:bg-blue-700 text-white px-6 rounded-xl font-black uppercase text-xs tracking-widest transition-all disabled:opacity-50 flex items-center justify-center shrink-0">
                        {isSearching ? <Loader2 size={18} className="animate-spin" /> : 'Prospectar'}
                    </button>
                    </form>
            </header>

            {activeView === 'funil' && <div className="px-6 py-2 bg-slate-100"><button type="button" className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-bold text-white" onClick={() => setAddingLead(true)}>Adicionar contato comercial</button></div>}
            {/* Abas de Navegação do CRM */}
            <div className="bg-white border-b border-slate-200 px-6 flex gap-6 shrink-0 relative z-20">
                <button 
                    onClick={() => setActiveView('funil')}
                    className={`py-4 text-sm font-black uppercase tracking-widest border-b-2 transition-colors ${activeView === 'funil' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                >
                    Funil de Prospecção
                </button>
                <button 
                    onClick={() => setActiveView('inbox')}
                    className={`py-4 text-sm font-black uppercase tracking-widest border-b-2 transition-colors flex items-center gap-2 ${activeView === 'inbox' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-400 hover:text-slate-600'}`}
                >
                    Caixa de Entrada <span className="bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-full shadow-sm">Inbox</span>
                </button>
            </div>

            {/* Painel Lateral do Chat (Abre por cima do Kanban) */}
            <AnimatePresence>
                {activeChatLead && (
                    <ProspectChat lead={activeChatLead} onClose={() => setActiveChatLead(null)} />
                )}
            </AnimatePresence>

            {/* TELA DA CAIXA DE ENTRADA (Visível apenas na aba inbox) */}
            {activeView === 'inbox' && (
                <main className="flex-1 p-6 relative bg-slate-50">
                    <CentralOmnichannel storeId="main-app" />
                </main>
            )}

            {/* Barra de Filtros Inteligentes (Oculta na aba inbox) */}
            <div className={`bg-white border-b border-slate-200 px-6 py-3 flex items-center gap-4 overflow-x-auto ${activeView === 'inbox' ? 'hidden' : ''}`}>
                <span className="text-xs font-black text-slate-400 uppercase tracking-widest flex items-center gap-1">
                    <Search size={14}/> Filtros:
                </span>
                
                <button 
                    onClick={() => setFilters(f => ({ ...f, onlyWithPhone: !f.onlyWithPhone }))}
                    className={`text-[10px] font-bold uppercase px-3 py-1.5 rounded-full transition-colors flex items-center gap-1 border ${filters.onlyWithPhone ? 'bg-blue-100 text-blue-700 border-blue-200' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'}`}
                >
                    <Phone size={12}/> Com Telefone
                </button>

                <button 
                    onClick={() => setFilters(f => ({ ...f, noWebsite: !f.noWebsite }))}
                    className={`text-[10px] font-bold uppercase px-3 py-1.5 rounded-full transition-colors border ${filters.noWebsite ? 'bg-red-100 text-red-700 border-red-200' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'}`}
                >
                    Sem Site Próprio
                </button>

                <button 
                    onClick={() => setFilters(f => ({ ...f, noOrderLink: !f.noOrderLink }))}
                    className={`text-[10px] font-bold uppercase px-3 py-1.5 rounded-full transition-colors border ${filters.noOrderLink ? 'bg-orange-100 text-orange-700 border-orange-200' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'}`}
                >
                    Sem Cardápio Digital
                </button>

                <button 
                    onClick={() => setFilters(f => ({ ...f, hasInstagram: !f.hasInstagram }))}
                    className={`text-[10px] font-bold uppercase px-3 py-1.5 rounded-full transition-colors border ${filters.hasInstagram ? 'bg-pink-100 text-pink-700 border-pink-200' : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'}`}
                >
                    Tem Instagram
                </button>

                {/* NOVO: Input de Máximo de Avaliações */}
                <div className="flex items-center gap-2 border-l border-slate-200 pl-4 ml-2">
                    <input
                        type="number"
                        placeholder="Máx. Avaliações (Ex: 10)"
                        value={filters.maxReviews}
                        onChange={(e) => setFilters(f => ({ ...f, maxReviews: e.target.value }))}
                        className="text-[10px] font-bold px-3 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-slate-700 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 w-36 transition-all"
                        title="Restaurantes novos ou com pouca relevância no Google"
                    />

                    {/* NOVO: Input de Segmento */}
                    <input
                        type="text"
                        placeholder="Segmento (Ex: Pizza)"
                        value={filters.segment}
                        onChange={(e) => setFilters(f => ({ ...f, segment: e.target.value }))}
                        className="text-[10px] font-bold px-3 py-1.5 rounded-full border border-slate-200 bg-slate-50 text-slate-700 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 w-32 transition-all"
                    />
                </div>
            </div>

            {/* Dashboard Analítico (Estratégia 4) */}
            <div className={`bg-slate-900 border-b border-slate-800 px-6 py-2 flex items-center gap-8 shadow-inner ${activeView === 'inbox' ? 'hidden' : ''}`}>
                <div className="flex items-center gap-2 text-slate-300">
                    <Target size={16} className="text-blue-400" />
                    <span className="text-xs font-bold uppercase tracking-widest">Leads Ativos:</span>
                    <span className="text-sm font-black text-white">{leads.filter(l => !['discarded', 'closed'].includes(l.status)).length}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-300">
                    <MessageCircle size={16} className="text-orange-400" />
                    <span className="text-xs font-bold uppercase tracking-widest">Taxa de Resposta:</span>
                    <span className="text-sm font-black text-white">
                        {leads.filter(l => ['contacted', 'replied', 'closed'].includes(l.status)).length > 0 
                            ? Math.round((leads.filter(l => ['replied', 'closed'].includes(l.status)).length / leads.filter(l => ['contacted', 'replied', 'closed'].includes(l.status)).length) * 100) 
                            : 0}%
                    </span>
                </div>
                <div className="flex items-center gap-2 text-slate-300">
                    <TrendingUp size={16} className="text-green-400" />
                    <span className="text-xs font-bold uppercase tracking-widest">Conversão Venda:</span>
                    <span className="text-sm font-black text-white">
                        {leads.filter(l => ['contacted', 'replied', 'closed'].includes(l.status)).length > 0 
                            ? Math.round((leads.filter(l => l.status === 'closed').length / leads.filter(l => ['contacted', 'replied', 'closed'].includes(l.status)).length) * 100) 
                            : 0}%
                    </span>
                </div>
            </div>

            {/* Kanban Board (Oculto na aba inbox) */}
            <main className={`flex-1 p-6 overflow-x-auto relative bg-slate-100 ${activeView === 'inbox' ? 'hidden' : ''}`}>
                <div className="flex gap-6 min-w-max h-full">
                    {COLUMNS.map((col, index) => {
                        // Aplica os filtros antes de renderizar as colunas
                        const colLeads = leads.filter(l => {
                            if (l.status !== col.id) return false;
                            
                            // Estratégia 3: Ocultar cards com Snooze agendado para o futuro
                            if (l.snoozeUntil) {
                                const snoozeDate = new Date(l.snoozeUntil);
                                if (snoozeDate > new Date()) {
                                    return false; 
                                }
                            }
                            if (filters.onlyWithPhone && !l.phone) return false;
                            if (filters.noWebsite && l.website) return false;
                            if (filters.noOrderLink && l.orderUrl) return false;
                            if (filters.hasInstagram && !l.instagram) return false;
                            
                            // NOVO: Filtro de Máximo de Avaliações (Invisíveis no Google)
                            if (filters.maxReviews !== '') {
                                const max = parseInt(filters.maxReviews, 10);
                                if (!isNaN(max) && (l.reviewsCount || 0) > max) return false;
                            }

                            // NOVO: Filtro de Segmento (Ex: Pizza, Sushi)
                            if (filters.segment !== '') {
                                if (!l.category || !l.category.toLowerCase().includes(filters.segment.toLowerCase())) {
                                    return false;
                                }
                            }

                            return true;
                        });

                        return (
                           <div key={col.id} className={`w-80 flex flex-col rounded-3xl ${col.color} border ${col.border} overflow-hidden max-h-[calc(100vh-140px)] shadow-sm`}>
                                <div className={`p-4 border-b border-black/5 ${col.headerBg || 'bg-white/50'} backdrop-blur-sm flex justify-between items-center shrink-0`}>
                                    <h3 className={`font-black uppercase text-xs tracking-widest ${col.titleColor || 'text-slate-800'}`}>{col.title}</h3>
                                    <span className="bg-white text-slate-600 text-[10px] font-black px-2 py-0.5 rounded-full shadow-sm">{colLeads.length}</span>
                                </div>
                                <div className="flex-1 p-4 overflow-y-auto custom-scrollbar space-y-3">
                                    {colLeads.length === 0 && <p className="text-center text-xs font-bold text-slate-400 mt-4 opacity-50">Vazio</p>}
                                    {colLeads.map(lead => <LeadCard key={lead.id} lead={lead} colIndex={index} />)}
                                </div>
                            </div>
                        );
                    })}
               </div>
            </main>

            {liveApproach && <ProspectWhatsApp key={liveApproach.id} lead={liveApproach} now={clock} initialOpened={Boolean(approachLead?.opened)}
                onClose={() => setApproachLead(null)} onSave={values => saveWhatsApp(liveApproach, values)}
                onSent={() => markManualSent(liveApproach)}/>}
            {addingLead && <NewProspect onClose={() => setAddingLead(false)} onCreate={createManualLead}/>}

        </div>
    );
}