import React, { useState, useEffect, useContext, useRef } from 'react';
import { db, auth } from '../services/firebase';
import { collection, query, where, orderBy, onSnapshot, addDoc, serverTimestamp, updateDoc, doc, setDoc, deleteDoc, getDoc, getDocs, limit } from 'firebase/firestore';
import { useStore } from '../context/StoreContext';
import { Search, MoreVertical, Paperclip, Mic, Send, User, CheckCheck, Reply, X, Square, Image as ImageIcon, Trash2, Edit3, Save, Info, Phone, ArrowLeft, Store, Loader2, Plus, Bell, BellOff, Megaphone, Package, ShoppingCart, MapPin, Ban, DownloadCloud, BarChart3, Trophy } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { authenticatedFetch } from '../utils/apiAuth';
import { useWhatsAppTemplates, WhatsAppCatalogStatus, canSendCatalogTemplate, templateOptionLabel, CatalogVariableFields } from './WhatsAppTemplateCatalog';
import { validCatalogVariables, catalogChatKey } from '../../lib/whatsappCatalogPolicy.js';
import { resolveWhatsAppChatRecipient, matchesWhatsAppChatSearch, normalizeWhatsAppReplyRecipient } from '../../lib/whatsappReplyRecipient.js';
import { getStorePublicOrigin } from '../utils/domainHelper';
import { MAX_CHAT_PRODUCTS, buildChatProductShare, formatChatProductPrice, chatProductImageUrl, matchesChatProductSearch, isChatCatalogProductVisible } from '../lib/chatProductShare.js';

const CLOUDINARY_CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const CLOUDINARY_UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

// 1. Helper de segurança fora do componente para não ser recriado
const safeEncode = (text) => {
    try {
        return encodeURIComponent(text || "");
    } catch (e) {
        return encodeURIComponent(String(text).replace(/[^\x00-\x7F]/g, "") || "C");
    }
};

export default function AdminChat({ canManageSound = false, storeId, storeProfile }) {
    // O painel resolve o tenant e já utiliza este ID nos listeners e permissões.
    // Nunca recorrer ao contexto de outro estabelecimento para consultas ou envios.
    const { store: contextStore } = useStore();
    const matchingContext = storeId && contextStore?.slug === storeId ? contextStore : null;
    const store = { ...matchingContext, ...storeProfile };
    const [messages, setMessages] = useState([]);
    const [chatLoading, setChatLoading] = useState(true);
    const [chatLoadError, setChatLoadError] = useState('');
    const [chatRetry, setChatRetry] = useState(0);
    const [products, setProducts] = useState([]);
    const [catalogError, setCatalogError] = useState('');
    const [showProductPicker, setShowProductPicker] = useState(false);
    const [productSearchTerm, setProductSearchTerm] = useState('');
    const [selectedProductIds, setSelectedProductIds] = useState([]);
    const [sendingProducts, setSendingProducts] = useState(false);
    const sendingProductsRef = useRef(false);
    const [productShareProgress, setProductShareProgress] = useState(0);
    const [productShareError, setProductShareError] = useState('');
    const [activeChat, setActiveChat] = useState(null);
    const [replyText, setReplyText] = useState('');
    const [loadingSend, setLoadingSend] = useState(false);
    const [replyingTo, setReplyingTo] = useState(null); 
    const [addressBook, setAddressBook] = useState({}); 
    
    const [showContactInfo, setShowContactInfo] = useState(false);
    const [showMiniPdv, setShowMiniPdv] = useState(false); 
    const [customersData, setCustomersData] = useState({});
    const [contactForm, setContactForm] = useState({ name: '', email: '', notes: '' });

    const [blockedContacts, setBlockedContacts] = useState([]);
    const [chatSessions, setChatSessions] = useState({});
    const handoffSeenRef = useRef(null);
    const handoffStoreRef = useRef(null);
    const handoffAudioRef = useRef(null);
    const pendingHandoffCount = Object.values(chatSessions).filter(session => session?.handoffPending === true).length;

    // ESTADOS DO CHAT LIMPOS E CORRIGIDOS
    const [isMuted, setIsMuted] = useState(() => localStorage.getItem('mute_whatsapp_sound') === 'true');
    const [filterUnread, setFilterUnread] = useState(false); 
    const [chatSearchTerm, setChatSearchTerm] = useState(''); 
    const [isExportingGlobal, setIsExportingGlobal] = useState(false); // ESTADO DO BACKUP

    // --- ESTADOS DO TESTE A/B ---
    const [showABTestModal, setShowABTestModal] = useState(false);
    const [abMetrics, setAbMetrics] = useState({ A: { sent: 0, converted: 0 }, B: { sent: 0, converted: 0 }, C: { sent: 0, converted: 0 } });
    const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);

    const fetchAbMetrics = async () => {
        setIsLoadingMetrics(true);
        try {
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
            const q = query(collection(db, 'orders'), where('storeId', '==', storeId), where('createdAt', '>=', thirtyDaysAgo));
            const snapshot = await getDocs(q);
            
            let counts = { A: { sent: 0, converted: 0 }, B: { sent: 0, converted: 0 }, C: { sent: 0, converted: 0 } };
            let customerLastVariant = {};

            snapshot.docs.forEach(doc => {
                const order = doc.data();
                const phone = order.customerPhone;
                
                if (customerLastVariant[phone]) {
                    const prevVariant = customerLastVariant[phone];
                    if (counts[prevVariant]) counts[prevVariant].converted += 1;
                }
                
                if (order.abTestVariant && ['A', 'B', 'C'].includes(order.abTestVariant)) {
                    counts[order.abTestVariant].sent += 1;
                    customerLastVariant[phone] = order.abTestVariant;
                }
            });
            setAbMetrics(counts);
        } catch (error) {
            console.error("Erro AB:", error);
        } finally {
            setIsLoadingMetrics(false);
        }
    };

    // --- FUNÇÃO: EXPORTAR BACKUP GLOBAL (CSV) ---
    const handleExportGlobalChat = async () => {
        if (!window.confirm("Isso gerará um arquivo Excel (.csv) com o histórico de TODAS as conversas da loja (Limitado às últimas 20.000 mensagens por segurança). Pode levar alguns segundos.\n\nDeseja continuar?")) return;
        
        setIsExportingGlobal(true);
        try {
            const res = await authenticatedFetch('/api/export-global-chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storeId: storeId })
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.error || 'Erro na API.');
            }

            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Backup_Completo_Velo_${storeId}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            
        } catch (error) {
            console.error("Erro ao exportar:", error);
            alert("Erro ao tentar gerar o backup global. Verifique a conexão.");
        } finally {
            setIsExportingGlobal(false);
        }
    };

    useEffect(() => {
        if (!storeId) return;
        
        const qBlocked = query(collection(db, 'blocked_contacts'), where('storeId', '==', storeId));
        const unsubBlocked = onSnapshot(qBlocked, (snapshot) => {
            setBlockedContacts(snapshot.docs.map(doc => doc.data().phone));
        });

        const qSessions = query(collection(db, 'whatsapp_sessions'), where('storeId', '==', storeId));
        const unsubSessions = onSnapshot(qSessions, (snapshot) => {
            const sessionsObj = {};
            snapshot.forEach(doc => {
                sessionsObj[doc.data().phone] = doc.data();
            });
            setChatSessions(sessionsObj);
        });

        return () => { unsubBlocked(); unsubSessions(); };
    }, [storeId]);

    const handleToggleBlockContact = async () => {
        if (!activeChat || !storeId) return;

        const isBlocked = blockedContacts.includes(activeChat);
        const docRef = doc(db, 'blocked_contacts', `${storeId}_${activeChat}`);

        try {
            if (isBlocked) {
                if (window.confirm("Deseja DESBLOQUEAR este contato? Ele poderá mandar mensagens e o robô voltará a atendê-lo.")) {
                    await deleteDoc(docRef);
                }
            } else {
                if (window.confirm("🚫 BLOQUEAR CONTATO?\n\nEste número será silenciado no seu painel. Opcionalmente, você pode configurar o Backend/Webhook para ignorar totalmente as mensagens dele.\n\nDeseja confirmar o bloqueio?")) {
                    await setDoc(docRef, {
                        storeId: storeId,
                        phone: activeChat,
                        blockedAt: serverTimestamp()
                    });
                }
            }
        } catch (error) {
            console.error("Erro ao alterar bloqueio:", error);
            alert("Erro de conexão ao tentar bloquear/desbloquear o contato.");
        }
    };

    const [showStoreProfile, setShowStoreProfile] = useState(false);
    const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
    const [storeProfileForm, setStoreProfileForm] = useState({
        description: store?.slogan || 'Atendimento automatizado',
        address: store?.address || '',
        email: store?.ownerEmail || '',
        website: `https://${storeId}.velodelivery.com.br`
    });

    const handleUpdateStoreProfile = async () => {
        setIsUpdatingProfile(true);
        try {
            const res = await authenticatedFetch('/api/whatsapp-send', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    action: 'update_profile', 
                    storeId: storeId,
                    ...storeProfileForm
                })
            });
            if(res.ok) {
                alert("✅ Perfil Comercial atualizado no WhatsApp!");
            } else {
                alert("❌ Erro ao atualizar perfil. Verifique as credenciais.");
            }
        } catch(e) {
            alert("Erro de conexão com o servidor.");
        } finally {
            setIsUpdatingProfile(false);
        }
    };
    
    const [isRecording, setIsRecording] = useState(false);
    const [recordingTime, setRecordingTime] = useState(0);
    const mediaRecorderRef = useRef(null);
    const audioChunksRef = useRef([]);
    const timerIntervalRef = useRef(null);
    const fileInputRef = useRef(null);

    const [showNewChatModal, setShowNewChatModal] = useState(false);
    const [newChatPhone, setNewChatPhone] = useState('');
    const [selectedTemplate, setSelectedTemplate] = useState('');
    const [utilityVariables,setUtilityVariables]=useState([]);
    const [templateChat,setTemplateChat]=useState(null);
    const templateSendLock=useRef(false);
    const [marketingVariables,setMarketingVariables]=useState([]);
    const [isSendingTemplate, setIsSendingTemplate] = useState(false);

    const [showBroadcastModal, setShowBroadcastModal] = useState(false);
    const [broadcastTemplate, setBroadcastTemplate] = useState('');
    const templateCatalog = useWhatsAppTemplates(storeId, showNewChatModal || showBroadcastModal);
    const utilityTemplates = templateCatalog.templates.filter(t => canSendCatalogTemplate(t,'UTILITY',storeId));
    const marketingTemplates = templateCatalog.templates.filter(t => canSendCatalogTemplate(t,'MARKETING',storeId));
    const selectedUtility = utilityTemplates.find(t => t.name === selectedTemplate && t.language === 'pt_BR');
    const selectedMarketing = marketingTemplates.find(t => t.name === broadcastTemplate && t.language === 'pt_BR');
    const utilityReady = !templateCatalog.loading && canSendCatalogTemplate(selectedUtility, 'UTILITY', storeId) && validCatalogVariables(selectedUtility,utilityVariables);
    const marketingReady = !templateCatalog.loading && canSendCatalogTemplate(selectedMarketing, 'MARKETING', storeId);
    const useOccasion = marketingReady && broadcastTemplate === 'velo_momentos_bebidas' && selectedMarketing.bodyVariableCount === 1;
    const useProduct = marketingReady && broadcastTemplate === 'velo_lancamento_dinamico' && selectedMarketing.bodyVariableCount === 2;
    const marketingValuesReady = marketingReady && (useOccasion || useProduct || validCatalogVariables(selectedMarketing,marketingVariables));
    useEffect(()=>{setSelectedTemplate('');setUtilityVariables([]);setTemplateChat(null);setNewChatPhone('');setBroadcastTemplate('');setMarketingVariables([]);setBroadcastSelectedProduct('');setBasePreview(null);setReactivationPreview(null);setShowNewChatModal(false);setShowBroadcastModal(false);},[storeId]);
    const openUtilityModel=(phone=null)=>{setTemplateChat(phone);setNewChatPhone(phone ? (resolveWhatsAppChatRecipient(chats[phone]?.msgs)||'') : '');setSelectedTemplate('');setUtilityVariables([]);setShowNewChatModal(true);};
    const [isBroadcasting, setIsBroadcasting] = useState(false);
    const [broadcastSelectedProduct, setBroadcastSelectedProduct] = useState('');
    const [broadcastAudienceMode, setBroadcastAudienceMode] = useState('reactivation');
    const [reactivationDays, setReactivationDays] = useState(60);
    const [reactivationMaxRecipients, setReactivationMaxRecipients] = useState(20);
    const [reactivationPreview, setReactivationPreview] = useState(null);
    const [basePreview, setBasePreview] = useState(null);
    const [baseMaxRecipients, setBaseMaxRecipients] = useState(1);
    const [broadcastAllProgress, setBroadcastAllProgress] = useState(null);
    const [isLoadingBasePreview, setIsLoadingBasePreview] = useState(false);
    const [isSendingConsentInvites, setIsSendingConsentInvites] = useState(false);
    const [consentInviteResult, setConsentInviteResult] = useState(null);
    const [audienceContacts, setAudienceContacts] = useState([]);
    const [audienceContactsPage, setAudienceContactsPage] = useState(1);
    const [audienceContactsTotalPages, setAudienceContactsTotalPages] = useState(0);
    const [isLoadingAudienceContacts, setIsLoadingAudienceContacts] = useState(false);
    const [audienceContactsError, setAudienceContactsError] = useState('');
    const [broadcastOccasion, setBroadcastOccasion] = useState('Um bom jogo de futebol');
    const [isLoadingAudience, setIsLoadingAudience] = useState(false);
    const [lifecycleMetrics, setLifecycleMetrics] = useState(null);
    const [isLoadingLifecycleMetrics, setIsLoadingLifecycleMetrics] = useState(false);

    useEffect(() => {
        if (activeChat) {
            localStorage.setItem('active_whatsapp_chat', activeChat);
        } else {
            localStorage.removeItem('active_whatsapp_chat');
        }
        return () => localStorage.removeItem('active_whatsapp_chat');
    }, [activeChat]);

    const toggleMute = () => {
        if (!canManageSound) return;
        const newState = !isMuted;
        setIsMuted(newState);
        localStorage.setItem('mute_whatsapp_sound', newState.toString());
    };

    const enableHandoffNotifications = async () => {
        if (!canManageSound) return;
        setIsMuted(false);
        localStorage.setItem('mute_whatsapp_sound', 'false');
        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) {
                if (!handoffAudioRef.current) handoffAudioRef.current = new AudioContextClass();
                await handoffAudioRef.current.resume();
            }
            if ('Notification' in window && window.Notification.permission === 'default') {
                await window.Notification.requestPermission();
            }
        } catch (error) {
            console.warn('[WhatsApp] Aviso de navegador não autorizado:', error?.message);
        }
    };

    useEffect(() => {
        if (!storeId || handoffStoreRef.current !== storeId) {
            handoffStoreRef.current = storeId;
            handoffSeenRef.current = null;
        }
        const pending = Object.entries(chatSessions).filter(([, session]) => session?.handoffPending === true);
        const keys = new Set(pending.map(([phone, session]) => {
            const time = session.handoffAt?.toMillis?.() || session.handoffAt?.seconds || 0;
            return phone + ':' + time;
        }));
        if (handoffSeenRef.current === null) {
            handoffSeenRef.current = keys; // Não repetir notificações antigas ao abrir o painel.
            return;
        }
        const fresh = [...keys].filter(key => !handoffSeenRef.current.has(key));
        handoffSeenRef.current = keys;
        if (!fresh.length || !canManageSound || isMuted) return;
        try {
            const context = handoffAudioRef.current;
            if (context?.state === 'running') {
                const oscillator = context.createOscillator();
                const gain = context.createGain();
                oscillator.connect(gain);
                gain.connect(context.destination);
                oscillator.frequency.value = 820;
                gain.gain.setValueAtTime(0.16, context.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.4);
                oscillator.start();
                oscillator.stop(context.currentTime + 0.4);
            }
            if ('Notification' in window && window.Notification.permission === 'granted') {
                new window.Notification('Velo Delivery — atendimento necessário', {
                    body: 'Uma conversa precisa da equipe. Abra o painel de WhatsApp.',
                    tag: 'velo-human-' + storeId
                });
            }
            window.navigator.vibrate?.([200, 90, 200]);
        } catch (error) {
            console.warn('[WhatsApp] Aviso visual mantido, notificação indisponível:', error?.message);
        }
    }, [storeId, chatSessions, canManageSound, isMuted]);

    const handleReactivationPreview = async () => {
        if (!storeId) return;
        setIsLoadingAudience(true);
        setReactivationPreview(null);
        try {
            const res = await authenticatedFetch('/api/whatsapp-send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'reactivation_preview',
                    storeId,
                    inactivityDays: Number(reactivationDays),
                    maxRecipients: Number(reactivationMaxRecipients)
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Não foi possível calcular o público.');
            setReactivationPreview(data);
        } catch (error) {
            console.error("Erro ao calcular público de reativação:", error);
            alert("Erro ao calcular público: " + error.message);
        } finally {
            setIsLoadingAudience(false);
        }
    };


    const loadAudienceContacts = async (page = 1) => {
        if (!storeId) return;
        setIsLoadingAudienceContacts(true);
        setAudienceContactsError('');
        try {
            const res = await authenticatedFetch('/api/whatsapp-audience', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storeId, page })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Não foi possível consultar os leads');
            setAudienceContacts(data.contacts || []);
            setAudienceContactsPage(data.page || page);
            setAudienceContactsTotalPages(data.totalPages || 0);
        } catch (error) {
            setAudienceContactsError(error.message);
        } finally {
            setIsLoadingAudienceContacts(false);
        }
    };

    const handleConsentInvites = async () => {
        if (!storeId || !window.confirm('Enviar convites de autorização a todos os contatos elegíveis com mensagem nas últimas 24 horas?')) return;
        setIsSendingConsentInvites(true);
        setConsentInviteResult(null);
        const totals = {sent: 0, failed: 0, skipped: 0, recentConversations: 0, scannedMessages: 0, batches: 0, errors: []};
        try {
            // Continue automatically while the server finds new eligible recipients.
            // Each request is bounded to avoid serverless timeouts.
            for (let batch = 0; batch < 100; batch++) {
                const response = await authenticatedFetch('/api/whatsapp-send', {
                    method: 'POST', headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({action: 'csi_consent_invite', storeId, maxRecipients: 20})
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Falha ao enviar convites');
                totals.sent += Number(data.sent || 0);
                totals.failed += Number(data.failed || 0);
                totals.skipped += Number(data.skipped || 0);
                totals.recentConversations = Number(data.recentConversations || 0);
                totals.scannedMessages = Number(data.scannedMessages || 0);
                totals.truncated = !!data.truncated;
                totals.batches++;
                if (Array.isArray(data.errors)) totals.errors.push(...data.errors);
                setConsentInviteResult({...totals, inProgress: true});
                if (!data.sent && !data.failed) break;
            }
            setConsentInviteResult({...totals, inProgress: false});
        } catch (error) {
            setConsentInviteResult({...totals, error: error.message, inProgress: false});
        } finally {
            setIsSendingConsentInvites(false);
        }
    };

    const handleBroadcastAllAuthorized = async () => {
        if (!storeId || !marketingValuesReady || !basePreview?.sendableNow || isBroadcasting) return;
        const estimatedCount = Number(basePreview.eligibleCount || 0);
        if (!window.confirm(
            `Enviar o template "${broadcastTemplate}" automaticamente a TODOS os ${estimatedCount} contatos autorizados da base geral?\\n\\n` +
            'A plataforma processará grupos técnicos sucessivos, registrará falhas e respeitará os limites da Meta. ' +
            'O envio pode gerar cobranças na Meta. Mantenha o painel aberto durante o processamento.'
        )) return;
        let variablesToSend = marketingVariables;
        if (useOccasion) variablesToSend = [broadcastOccasion];
        if (useProduct) {
            if (!broadcastSelectedProduct) return alert('Selecione o produto antes de enviar.');
            const prod = products.find(p => p.id === broadcastSelectedProduct);
            if (!prod) return alert('Produto selecionado não encontrado.');
            variablesToSend = [prod.name, Number(prod.promotionalPrice > 0 ? prod.promotionalPrice : prod.price).toFixed(2).replace('.', ',')];
        }
        setIsBroadcasting(true);
        const totals = {sent: 0, failed: 0, skipped: 0, batches: 0, running: true, finished: false, error: ''};
        setBroadcastAllProgress({...totals});
        try {
            // Each serverless request handles a bounded group. Progress is deduplicated
            // by the backend, so one confirmed operation covers the eligible audience.
            for (let batch = 0; batch < 1000; batch++) {
                const response = await authenticatedFetch('/api/whatsapp-send', {
                    method: 'POST', headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({action: 'broadcast', storeId,
                        templateName: broadcastTemplate, variables: variablesToSend, maxRecipients: 20})
                });
                const data = await response.json();
                if (!response.ok) {
                    if (response.status === 409 && data.code === 'ALL_RECIPIENTS_ALREADY_ATTEMPTED_TODAY') {
                        totals.finished = true;
                        break;
                    }
                    throw new Error(data.metaError?.message || data.error || 'A API recusou o envio');
                }
                totals.sent += Number(data.sent || 0);
                totals.failed += Number(data.failed || 0);
                totals.skipped += Number(data.skippedDailyLimit || 0);
                totals.batches++;
                setBroadcastAllProgress({...totals});
                if (totals.failed > 0) throw new Error(data.metaError?.message || 'A Meta recusou mensagens. Envio pausado para análise.');
                if (!data.sent) { totals.finished = true; break; }
            }
            setBroadcastAllProgress({...totals, running: false});
            setBasePreview(null);
        } catch (error) {
            setBroadcastAllProgress({...totals, running: false, error: error.message});
        } finally {
            setIsBroadcasting(false);
        }
    };

    const handleBasePreview = async () => {
        if (!storeId) return;
        setIsLoadingBasePreview(true);
        setBasePreview(null);
        try {
            const res = await authenticatedFetch('/api/whatsapp-send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'broadcast_preview', storeId, maxRecipients: Number(baseMaxRecipients)
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Erro ao calcular a base.');
            setBasePreview(data);
            await loadAudienceContacts(1);
        } catch (error) {
            alert('Erro ao calcular a base: ' + error.message);
        } finally {
            setIsLoadingBasePreview(false);
        }
    };

    const handleLoadLifecycleMetrics = async () => {
        if (!storeId) return;
        setIsLoadingLifecycleMetrics(true);
        try {
            const res = await authenticatedFetch('/api/whatsapp-send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'lifecycle_metrics',
                    storeId,
                    attributionDays: 7
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Não foi possível carregar as métricas.');
            setLifecycleMetrics(data);
        } catch (error) {
            console.error('Erro ao carregar métricas da jornada:', error);
        } finally {
            setIsLoadingLifecycleMetrics(false);
        }
    };

    useEffect(() => {
        if (showBroadcastModal && storeId === 'csi') handleLoadLifecycleMetrics();
    }, [showBroadcastModal, storeId]);

    const formatMessageTime = (dateObj) => {
        if (!dateObj || isNaN(dateObj.getTime())) return '';
        
        const now = new Date();
        const isToday = dateObj.getDate() === now.getDate() && 
                        dateObj.getMonth() === now.getMonth() && 
                        dateObj.getFullYear() === now.getFullYear();

        const timeString = dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        
        if (isToday) {
            return timeString; 
        } else {
            const dateString = dateObj.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
            return `${dateString} ${timeString}`; 
        }
    };

   useEffect(() => {
        setMessages([]);
        setChatLoadError('');
        setChatLoading(true);
        if (!storeId) {
            setChatLoading(false);
            setChatLoadError('Não foi possível identificar a loja. Reabra o painel.');
            return;
        }
        
        // OTIMIZAÇÃO EXTREMA: Traz conversas de apenas 3 dias. Deixa o chat levíssimo e em tempo real absoluto.
        const threeDaysAgo = new Date();
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

        const q = query(
            collection(db, 'whatsapp_inbound'),
            where('storeId', '==', storeId),
            where('receivedAt', '>=', threeDaysAgo)
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const msgs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            
            msgs.sort((a, b) => {
                const timeA = a.receivedAt?.toMillis ? a.receivedAt.toMillis() : (a.receivedAt?.seconds ? a.receivedAt.seconds * 1000 : Date.now());
                const timeB = b.receivedAt?.toMillis ? b.receivedAt.toMillis() : (b.receivedAt?.seconds ? b.receivedAt.seconds * 1000 : Date.now());
                return timeA - timeB; 
            });

            setMessages(msgs);
            setChatLoading(false);
            setChatLoadError('');
        }, (error) => {
            console.error("🔥 Erro no onSnapshot do WhatsApp:", error);
            setMessages([]);
            setChatLoading(false);
            setChatLoadError(error?.code === 'permission-denied' ? 'Acesso às conversas não autorizado.' : 'Não foi possível carregar as conversas.');
        });

        return () => unsubscribe();
    }, [storeId, chatRetry]);

    useEffect(() => {
        if (!storeId) {
            setProducts([]);
            return;
        }
        setProducts([]);
        setCatalogError('');
        // Mesma visibilidade do estoque: produtos antigos podem nao possuir isActive.
        const q = query(collection(db, 'products'), where('storeId', '==', storeId));
        const unsub = onSnapshot(q, (snapshot) => {
            setProducts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(isChatCatalogProductVisible));
            setCatalogError('');
        }, (error) => {
            console.error('[AdminChat] Falha na sincronizacao do catalogo:', error?.code || error?.message);
            setProducts([]);
            setCatalogError('Nao foi possivel sincronizar os produtos. Atualize o chat e confira o cadastro da loja.');
        });
        return () => unsub();
    }, [storeId]);

    useEffect(() => {
        if (!storeId) return;
        // OTIMIZAÇÃO: Busca apenas os 100 últimos pedidos para montar a agenda de nomes
        const q = query(collection(db, 'orders'), where('storeId', '==', storeId), limit(100));
        const unsub = onSnapshot(q, (snapshot) => {
            const book = {};
            snapshot.forEach(doc => {
                const data = doc.data();
                if (data.customerPhone && data.customerName) {
                    let phone = String(data.customerPhone).replace(/\D/g, '');
                    if (phone.startsWith('55')) phone = phone.substring(2);
                    
                    // DEVOLVEMOS A REGRA AQUI TAMBÉM
                    if (phone.length === 10) phone = phone.substring(0, 2) + '9' + phone.substring(2);
                    
                    book[phone] = data.customerName;
                }
            });
            setAddressBook(book);
        });
        return () => unsub();
    }, [storeId]);

    const handleDeleteMessage = async (msgId) => {
        if (window.confirm("Tem certeza que deseja apagar esta mensagem para você?")) {
            try {
                await deleteDoc(doc(db, 'whatsapp_inbound', msgId));
            } catch (error) {
                console.error("Erro ao apagar mensagem:", error);
                alert("Erro ao tentar apagar a mensagem.");
            }
        }
    };

   // --- OTIMIZAÇÃO DE PERFORMANCE (Fim dos travamentos ao digitar!) ---
    const chats = React.useMemo(() => {
        return messages.reduce((acc, msg) => {
            let rawPhone = msg.direction === 'outbound' ? msg.to : msg.from; 
            if (!rawPhone) return acc;
            
            let phone = String(rawPhone).replace(/\D/g, '');
            if (phone.startsWith('55')) phone = phone.substring(2);
            
            // Regra do 9º dígito mantida para agrupar as mensagens na tela corretamente
            if (phone.length === 10) phone = phone.substring(0, 2) + '9' + phone.substring(2);
            
            const clientName = msg.pushName || msg.profileName || msg.senderName || msg.name || '';

            if (!acc[phone]) {
                acc[phone] = { phone, msgs: [], unreadCount: 0, pushName: clientName };
            }
            
            if (clientName && !acc[phone].pushName) {
                acc[phone].pushName = clientName;
            }
            
            acc[phone].msgs.push(msg);
            
            if (msg.status === 'unread' && msg.direction !== 'outbound') {
                acc[phone].unreadCount += 1;
            }
            return acc;
        }, {});
    }, [messages]);

    const getDisplayName = React.useCallback((phone) => {
        const crmName = customersData[phone]?.name;
        if (crmName && crmName.trim() !== '') return crmName;
        
        const addressBookName = addressBook[phone];
        if (addressBookName && addressBookName.trim() !== '') return addressBookName;

        const pushName = chats[phone]?.pushName;
        if (pushName && pushName.trim() !== '') return pushName;

        return `+${phone}`;
    }, [customersData, addressBook, chats]);

    const chatList = React.useMemo(() => {
        return Object.values(chats)
            .filter(chat => filterUnread ? chat.unreadCount > 0 : true) 
            .filter(chat => {
                return matchesWhatsAppChatSearch(chatSearchTerm, chat.phone, getDisplayName(chat.phone));
            })
            .sort((a, b) => {
                const lastMsgA = a.msgs[a.msgs.length - 1];
                const lastMsgB = b.msgs[b.msgs.length - 1];
                const timeA = lastMsgA?.receivedAt?.toMillis ? lastMsgA.receivedAt.toMillis() : (lastMsgA?.receivedAt?.seconds ? lastMsgA.receivedAt.seconds * 1000 : Date.now());
                const timeB = lastMsgB?.receivedAt?.toMillis ? lastMsgB.receivedAt.toMillis() : (lastMsgB?.receivedAt?.seconds ? lastMsgB.receivedAt.seconds * 1000 : Date.now());
                return timeB - timeA; 
            });
    }, [chats, filterUnread, chatSearchTerm, getDisplayName]);
    
    // Filtro inteligente e blindado: acha a mensagem mesmo se você abrir conversa sem o DDD ou sem o 9
    const activeMessages = React.useMemo(() => {
        if (!activeChat) return [];
        let normalized = String(activeChat).replace(/\D/g, '');
        if (normalized.startsWith('55')) normalized = normalized.substring(2);
        if (normalized.length === 10) normalized = normalized.substring(0, 2) + '9' + normalized.substring(2);
        return chats[normalized]?.msgs || [];
    }, [activeChat, chats]);
    // --------------------------------------------------------

    const openProductPicker = () => {
        if (!activeChat || sendingProductsRef.current || blockedContacts.includes(activeChat) ||
            (chatSessions[activeChat]?.assignedTo && chatSessions[activeChat]?.assignedTo !== auth.currentUser?.email)) return;
        setProductSearchTerm('');
        setSelectedProductIds([]);
        setProductShareError('');
        setProductShareProgress(0);
        setShowProductPicker(true);
    };

    const closeProductPicker = () => {
        if (sendingProductsRef.current) return;
        setShowProductPicker(false);
        setSelectedProductIds([]);
        setProductShareError('');
    };

    useEffect(() => {
        if (sendingProductsRef.current) return;
        setShowProductPicker(false);
        setSelectedProductIds([]);
        setProductShareError('');
    }, [activeChat, storeId]);

    const toggleProductSelection = (productId) => {
        if (sendingProductsRef.current) return;
        setSelectedProductIds(previous => {
            if (previous.includes(productId)) return previous.filter(id => id !== productId);
            if (previous.length >= MAX_CHAT_PRODUCTS) return previous;
            return [...previous, productId];
        });
    };

    const handleSendCatalogProducts = async () => {
        if (sendingProductsRef.current || !activeChat || !storeId || selectedProductIds.length === 0) return;
        if (blockedContacts.includes(activeChat) ||
            (chatSessions[activeChat]?.assignedTo && chatSessions[activeChat]?.assignedTo !== auth.currentUser?.email)) {
            setProductShareError('Esta conversa está bloqueada ou em atendimento por outra pessoa.');
            return;
        }
        const safePhone = resolveWhatsAppChatRecipient(chats[activeChat]?.msgs);
        if (!safePhone) {
            setProductShareError('Não há número oficial validado para este chat. O cliente deve enviar uma mensagem primeiro.');
            return;
        }
        const selected = selectedProductIds
            .map(id => products.find(product => product.id === id && isChatCatalogProductVisible(product) &&
                (product.stock === undefined || product.stock === '' || Number(product.stock) > 0)))
            .filter(Boolean)
            .slice(0, MAX_CHAT_PRODUCTS);
        if (selected.length === 0) {
            setProductShareError('Os produtos selecionados não estão mais disponíveis no catálogo.');
            return;
        }

        sendingProductsRef.current = true;
        setSendingProducts(true);
        setProductShareProgress(0);
        setProductShareError('');
        const publicOrigin = getStorePublicOrigin(storeId, store?.customDomain);
        const sentIds = [];
        let failure = null;
        for (const product of selected) {
            try {
                const image = chatProductImageUrl(product);
                const response = await authenticatedFetch('/api/whatsapp-send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'chat_reply',
                        storeId,
                        toPhone: safePhone,
                        dynamicParams: {
                            text: buildChatProductShare(product, publicOrigin),
                            ...(image ? { mediaUrl: image, mediaType: 'image' } : {})
                        }
                    })
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok || !data.success) {
                    throw new Error(data?.metaDetails?.error?.message || data.error || 'A Meta não confirmou o envio.');
                }
                if (data.tracking_warning) console.warn('[WhatsApp] Produto aceito, registro de histórico pendente:', data.tracking_warning);
                sentIds.push(product.id);
                setProductShareProgress(sentIds.length);
            } catch (error) {
                console.error('[WhatsApp] Falha ao compartilhar produto:', error);
                failure = error;
                break; // Não repetir os produtos anteriores: a Meta pode já ter recebido.
            }
        }

        // Os produtos já foram apresentados; agora o cliente recebe a lista oficial
        // do WhatsApp para indicar ao vendedor qual deseja (sem fechar pedido).
        let selectionFailure = null;
        if (sentIds.length) {
            try {
                const selectionResponse = await authenticatedFetch('/api/whatsapp-send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'chat_product_offer',
                        storeId,
                        toPhone: safePhone,
                        productIds: sentIds
                    })
                });
                const selectionResult = await selectionResponse.json().catch(() => ({}));
                if (!selectionResponse.ok || !selectionResult.success) {
                    throw new Error(selectionResult?.metaDetails?.error?.message || selectionResult.error || 'A Meta recusou a lista de escolha.');
                }
                if (selectionResult.tracking_warning) {
                    console.warn('[WhatsApp] Lista enviada; registro de histórico pendente:', selectionResult.tracking_warning);
                }
            } catch (error) {
                console.error('[WhatsApp] Falha ao apresentar opções de escolha:', error);
                selectionFailure = error;
            }
        }

        if (sentIds.length) {
            const sessionPhone = String(activeChat).replace(/\D/g, '');
            try {
                await setDoc(doc(db, 'whatsapp_sessions', `${storeId}_${sessionPhone}`), {
                    storeId, phone: sessionPhone, botPaused: true, updatedAt: serverTimestamp()
                }, { merge: true });
            } catch (error) {
                console.warn('[WhatsApp] Produtos enviados; não foi possível atualizar a sessão:', error);
            }
        }

        setSelectedProductIds(current => current.filter(id => !sentIds.includes(id)));
        if (failure || selectionFailure) {
            const details = [
                failure ? `O restante não foi enviado: ${failure.message}` : '',
                selectionFailure ? `O botão "Escolher produto" não foi enviado: ${selectionFailure.message}. Os produtos já enviados não devem ser reenviados sem conferir o chat.` : ''
            ].filter(Boolean).join(' ');
            setProductShareError(`${sentIds.length} produto(s) enviado(s). ${details}`);
        } else {
            setShowProductPicker(false);
            setSelectedProductIds([]);
            setProductShareError('');
            setProductShareProgress(0);
        }
        sendingProductsRef.current = false;
        setSendingProducts(false);
    };

    const handleOpenChat = async (phone) => {
        if (sendingProductsRef.current) return;
        setShowProductPicker(false);
        setActiveChat(phone);
        
        setContactForm({
            name: customersData[phone]?.name || addressBook[phone] || chats[phone]?.pushName || '',
            email: customersData[phone]?.email || '',
            notes: customersData[phone]?.notes || ''
        });

        const unreadMsgs = chats[phone].msgs.filter(m => m.status === 'unread' && m.direction !== 'outbound');
        
        for (const msg of unreadMsgs) {
            await updateDoc(doc(db, 'whatsapp_inbound', msg.id), { status: 'read' });
        }
    };

    const getAvatar = (phone, pushName) => {
        let displayName = getDisplayName(phone) || pushName || 'C';
        let initials = displayName.substring(0, 2).toUpperCase();
        
        if (displayName.includes(' ') && displayName !== 'Cliente Google' && displayName !== 'Cliente WhatsApp') {
            const parts = displayName.split(' ');
            if (parts.length >= 2 && parts[1].length > 0) {
                initials = (parts[0][0] + parts[1][0]).toUpperCase();
            }
        }
        // Usando safeEncode para evitar quebra por caracteres URI malformados
        return `https://ui-avatars.com/api/?name=${safeEncode(initials)}&background=random&color=fff&size=128&font-size=0.4&bold=true`;
    };

    const handleExportChat = () => {
        if (!activeChat || activeMessages.length === 0) return alert("Não há mensagens para exportar.");

        const clientName = getDisplayName(activeChat);
        let chatText = `--- HISTÓRICO DE CONVERSA VELO DELIVERY ---\n`;
        chatText += `Cliente: ${clientName} (+${activeChat})\n`;
        chatText += `Loja: ${store?.name || 'Loja'}\n`;
        chatText += `Exportado em: ${new Date().toLocaleString('pt-BR')}\n`;
        chatText += `-------------------------------------------\n\n`;

        [...activeMessages].forEach(msg => {
            const dateObj = msg.receivedAt?.toDate ? msg.receivedAt.toDate() : new Date(msg.receivedAt?.seconds * 1000 || Date.now());
            const dateStr = dateObj.toLocaleDateString('pt-BR');
            const timeStr = dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            
            const sender = msg.direction === 'outbound' ? (store?.name || 'Loja') : clientName;
            
            let content = msg.text || '';
            if (msg.mediaUrl) {
                content += ` [Mídia Anexada: ${msg.mediaUrl}]`;
            }

            chatText += `[${dateStr} ${timeStr}] ${sender}: ${content.trim()}\n`;
        });

        const blob = new Blob([chatText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Backup_Chat_${clientName.replace(/\s+/g, '_')}_${activeChat}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleSaveCustomer = async () => {
        if (!activeChat || !storeId) return;
        
        setCustomersData(prev => ({
            ...prev,
            [activeChat]: {
                ...prev[activeChat],
                phone: activeChat,
                name: contactForm.name,
                email: contactForm.email,
                notes: contactForm.notes
            }
        }));

        try {
            await setDoc(doc(db, 'customers', `${storeId}_${activeChat}`), {
                storeId: storeId,
                phone: activeChat,
                name: contactForm.name,
                email: contactForm.email,
                notes: contactForm.notes,
                updatedAt: serverTimestamp()
            }, { merge: true });
            alert("✅ Dados do cliente salvos com sucesso!");
        } catch (e) {
            console.error("Erro ao salvar cliente:", e);
            alert("Erro ao salvar os dados do contato. Verifique sua conexão.");
        }
    };

    const [miniPdvCart, setMiniPdvCart] = useState([]);
    const [miniPdvSearch, setMiniPdvSearch] = useState('');
    const [miniPdvCustomer, setMiniPdvCustomer] = useState({ payment: 'pix', changeFor: '', deliveryMethod: 'delivery', address: '' });
    const [miniPdvShippingFee, setMiniPdvShippingFee] = useState(0);
    const [isSubmittingMiniPdv, setIsSubmittingMiniPdv] = useState(false);
    const [isCalculatingFreight, setIsCalculatingFreight] = useState(false);

    const calculateDistance = (lat1, lon1, lat2, lon2) => {
        if (!lat1 || !lon1 || !lat2 || !lon2) return null;
        const R = 6371; 
        const dLat = (lat2 - lat1) * (Math.PI / 180);
        const dLon = (lon2 - lon1) * (Math.PI / 180);
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon/2) * Math.sin(dLon/2); 
        return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))); 
    };

    const handleMiniPdvCepSearch = async () => {
        const addressQuery = miniPdvCustomer.address;
        if (!addressQuery || addressQuery.length < 5) return alert("Digite um endereço válido ou CEP.");
        
        setIsCalculatingFreight(true);
        try {
            const storeSnap = await getDoc(doc(db, "stores", storeId));
            const storeData = storeSnap.exists() ? storeSnap.data() : {};
            const zones = storeData.delivery_zones || [];
            const storeLat = storeData.lat;
            const storeLng = storeData.lng;
            const GOOGLE_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

            let logradouro = addressQuery;
            let bairro = "";

            const cleanCep = addressQuery.replace(/\D/g, '');
            if (cleanCep.length === 8) {
                const viaCepRes = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
                const viaCepData = await viaCepRes.json();
                if (!viaCepData.erro) {
                    logradouro = `${viaCepData.logradouro}, ${viaCepData.bairro}, ${viaCepData.localidade} - ${viaCepData.uf}`;
                    bairro = viaCepData.bairro;
                    setMiniPdvCustomer(prev => ({ ...prev, address: logradouro }));
                }
            }

            if (storeLat && storeLng && zones.length > 0 && GOOGLE_API_KEY) {
                try {
                    const geoRes = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(logradouro + ', Brasil')}&key=${GOOGLE_API_KEY}`);
                    const geoData = await geoRes.json();

                    if (geoData.status === "OK" && geoData.results[0]) {
                        const customerLat = geoData.results[0].geometry.location.lat;
                        const customerLng = geoData.results[0].geometry.location.lng;

                        let distanceKm = null;
                        try {
                            if (window.google && window.google.maps) {
                                const service = new window.google.maps.DistanceMatrixService();
                                distanceKm = await new Promise((resolve, reject) => {
                                    service.getDistanceMatrix({
                                        origins: [{ lat: Number(storeLat), lng: Number(storeLng) }],
                                        destinations: [{ lat: customerLat, lng: customerLng }],
                                        travelMode: 'DRIVING'
                                    }, (res, status) => {
                                        if (status === 'OK' && res.rows[0].elements[0].status === 'OK') resolve(res.rows[0].elements[0].distance.value / 1000);
                                        else reject('Falha Matrix');
                                    });
                                });
                            } else { throw new Error("Sem SDK"); }
                        } catch (err) {
                            const straightLine = calculateDistance(Number(storeLat), Number(storeLng), customerLat, customerLng);
                            if (straightLine !== null) distanceKm = straightLine * 1.3;
                        }

                        if (distanceKm !== null) {
                            const matchedZone = [...zones].sort((a, b) => a.radius_km - b.radius_km).find(z => distanceKm <= z.radius_km);
                            if (matchedZone) {
                                setMiniPdvShippingFee(Number(matchedZone.fee));
                                alert(`🗺️ Frete calculado: R$ ${Number(matchedZone.fee).toFixed(2)} (Distância: ${distanceKm.toFixed(1)}km)`);
                                return setIsCalculatingFreight(false);
                            } else {
                                setMiniPdvShippingFee(0);
                                alert(`⚠️ Cliente a ${distanceKm.toFixed(1)}km. Fora da área de entrega mapeada.`);
                                return setIsCalculatingFreight(false);
                            }
                        }
                    }
                } catch (geoError) { console.warn("Google Maps falhou, indo para Fallback"); }
            }

            alert("⚠️ Não foi possível calcular pelo mapa. Insira o valor do frete manualmente.");
        } catch (error) {
            console.error("Erro no cálculo:", error);
            alert("Erro ao calcular frete.");
        } finally {
            setIsCalculatingFreight(false);
        }
    };

    const handleLaunchMiniPdvOrder = async () => {
        if (miniPdvCart.length === 0) return alert("Adicione produtos ao carrinho!");
        
        if (miniPdvCustomer.deliveryMethod === 'delivery' && (!miniPdvCustomer.address || miniPdvCustomer.address.length < 5)) {
            return alert("Digite o endereço de entrega do cliente!");
        }
        
        setIsSubmittingMiniPdv(true);
        let createdOrderId = null;

        try {
            const subtotal = miniPdvCart.reduce((acc, i) => acc + (i.price * i.quantity), 0);
            const frete = miniPdvCustomer.deliveryMethod === 'delivery' ? Number(miniPdvShippingFee || 0) : 0;
            const cartTotal = subtotal + frete;
            
            const phoneForMeta = resolveWhatsAppChatRecipient(chats[activeChat]?.msgs);
            if (!phoneForMeta) {
                alert('Não foi possível identificar o número original recebido pela Meta. Peça ao cliente para enviar uma mensagem antes de enviar a confirmação.');
                return;
            }
            const cleanPhone = String(activeChat).replace(/\D/g, '');
            const customerName = getDisplayName(activeChat);

            const sellerName = auth.currentUser?.displayName || auth.currentUser?.email?.split('@')[0] || 'Equipe';
            const sellerEmail = auth.currentUser?.email || 'owner';

            const newOrderRef = await addDoc(collection(db, "orders"), {
                storeId: storeId,
                customerName: customerName,
                customerPhone: cleanPhone,
                customerAddress: miniPdvCustomer.deliveryMethod === 'delivery' ? miniPdvCustomer.address : 'Retirada no Balcão',
                items: miniPdvCart,
                subtotal: subtotal,
                shippingFee: frete,
                total: cartTotal,
                paymentMethod: miniPdvCustomer.payment,
                status: 'preparing',
                paymentStatus: 'pending',
                changeFor: miniPdvCustomer.payment === 'dinheiro' ? miniPdvCustomer.changeFor : null,
                tipo: 'delivery',
                source: 'whatsapp_pdv',
                vendedor: sellerName,
                sellerEmail: sellerEmail,
                createdAt: serverTimestamp()
            });

            const orderId = newOrderRef.id;
            createdOrderId = orderId;

            // O backend grava o WAMID e atualiza a entrega via webhook.
            // Não criar uma segunda mensagem local nem assumir sucesso sem a Meta aceitar.
            const sendOrderWhatsapp = async (text) => {
                const response = await authenticatedFetch('/api/whatsapp-send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'chat_reply', storeId, toPhone: phoneForMeta,
                        dynamicParams: { text }
                    })
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok || !data.success) {
                    throw new Error(data?.metaDetails?.error?.message || data.error || 'A Meta não aceitou a confirmação do pedido.');
                }
                if (data.tracking_warning) console.warn('[Mini-PDV] Meta aceitou, mas o histórico exige atenção:', data.tracking_warning);
                return data.message_id;
            };
            const resumoItens = miniPdvCart.map(i => `▪️ ${i.quantity}x ${i.name}`).join('\n');
            let msgConfirmacao = `✅ *Pedido #${orderId.slice(-5).toUpperCase()} Lançado!*\n\n*Resumo:*\n${resumoItens}\n\n*Total a pagar: R$ ${cartTotal.toFixed(2)}*\n`;

            let pixCodeToShare = null;

            if (miniPdvCustomer.payment === 'pix') {
                try {
                    const storeSnap = await getDoc(doc(db, "stores", storeId));
                    const isVeloPay = storeSnap.exists() && storeSnap.data().velopayStatus === 'active';

                    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
                    const baseUrl = isLocal ? 'http://localhost:3000' : '';
                    
                    const endpoint = isVeloPay ? `${baseUrl}/api/velopay-pix` : `${baseUrl}/api/processar-pagamento-transparente-velo`;
                    
                    const payload = isVeloPay ? {
                        storeId, orderId, totalAmount: cartTotal
                    } : {
                        storeId, orderId, transaction_amount: cartTotal, payment_method_id: 'pix',
                        payer: { email: 'cliente@velodelivery.com.br', first_name: customerName.split(' ')[0] || 'Cliente' }
                    };

                    const pixRes = await fetch(endpoint, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    });

                    const contentType = pixRes.headers.get("content-type");
                    if (contentType && contentType.indexOf("application/json") !== -1) {
                        const pixData = await pixRes.json();

                        if (pixRes.ok && (pixData.success || pixData.txid)) {
                            for (let i = 0; i < 3; i++) {
                                await new Promise(resolve => setTimeout(resolve, 1000));
                                const updatedOrderSnap = await getDoc(doc(db, "orders", orderId));
                                if (updatedOrderSnap.exists() && updatedOrderSnap.data().pixCopiaECola) {
                                    pixCodeToShare = updatedOrderSnap.data().pixCopiaECola;
                                    break;
                                }
                            }
                        } else {
                            console.warn(`Falha ao gerar PIX (${isVeloPay ? 'VeloPay' : 'Mercado Pago'}):`, pixData);
                        }
                    } else {
                        console.error(`Erro na API: O servidor retornou ${pixRes.status} (Não é um JSON). Verifique se o backend está rodando na porta correta.`);
                    }
                } catch (err) {
                    console.error("Erro de rede na requisição de PIX:", err);
                }
            }

            if (miniPdvCustomer.payment === 'pix') {
                if (pixCodeToShare) {
                    msgConfirmacao += `*Pagamento:* 💠 PIX\n\nCopie o código na mensagem abaixo e pague no seu app do banco. 👇\n\n*A cozinha já foi avisada e começará a preparar assim que o pagamento for confirmado!* 🚀`;
                    
                    await sendOrderWhatsapp(msgConfirmacao);

                    await sendOrderWhatsapp(pixCodeToShare);

                } else {
                    msgConfirmacao += `*Pagamento:* 💠 PIX\n\n_Ocorreu uma falha ao gerar o código automático. O atendente enviará a Chave PIX da loja em instantes._`;
                    await sendOrderWhatsapp(msgConfirmacao);
                }
            } else {
                const formaPagtoTxt = miniPdvCustomer.payment === 'cartao' ? '💳 Cartão na Entrega' : '💵 Dinheiro';
                const trocoTxt = miniPdvCustomer.payment === 'dinheiro' && miniPdvCustomer.changeFor ? `\n*Troco para:* R$ ${miniPdvCustomer.changeFor}` : '';
                msgConfirmacao += `*Pagamento:* ${formaPagtoTxt}${trocoTxt}\n\nSeu pedido já foi enviado para a cozinha! 👨‍🍳`;

                await sendOrderWhatsapp(msgConfirmacao);
            }

            setMiniPdvCart([]);
            setMiniPdvSearch('');
            setMiniPdvCustomer({ payment: 'pix', changeFor: '' });
            setShowMiniPdv(false);
            
            await setDoc(doc(db, 'whatsapp_sessions', `${storeId}_${cleanPhone}`), {
                storeId: storeId, phone: cleanPhone, botPaused: true, updatedAt: serverTimestamp()
            }, { merge: true });

        } catch (error) {
            console.error("Erro ao lançar pedido PDV:", error);
            if (createdOrderId) {
                alert('O pedido #' + createdOrderId.slice(-5).toUpperCase() +
                    ' foi registrado, mas não foi possível confirmar o envio no WhatsApp: ' +
                    error.message + '. Verifique o pedido antes de tentar novamente para evitar duplicidade.');
            } else {
                alert('Erro ao lançar o pedido: ' + error.message);
            }
        } finally {
            setIsSubmittingMiniPdv(false);
        }
    };

    const uploadToCloudinary = async (file, resourceType = 'auto') => {
        if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_UPLOAD_PRESET) {
            throw new Error('Envio de mídia não configurado. A Velo precisa configurar o Cloudinary no projeto.');
        }
        if (resourceType === 'image' && (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024)) {
            throw new Error('Selecione uma imagem válida de até 5 MB para enviar pelo WhatsApp.');
        }
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
        let res;
        try {
            res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`, { method: 'POST', body: formData });
        } catch {
            throw new Error('Falha na conexão com o armazenamento da imagem. Confira sua internet e tente novamente.');
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.secure_url) {
            throw new Error(data?.error?.message || 'O serviço de imagens não confirmou o upload.');
        }
        return data.secure_url;
    };

    const startRecording = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorderRef.current = new MediaRecorder(stream);
            audioChunksRef.current = [];

            mediaRecorderRef.current.ondataavailable = (e) => {
                if (e.data.size > 0) audioChunksRef.current.push(e.data);
            };

            mediaRecorderRef.current.onstop = async () => {
                const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/mp3' });
                setLoadingSend(true);
                try {
                    const file = new File([audioBlob], "audio_message.mp3", { type: 'audio/mp3' });
                    const mediaUrl = await uploadToCloudinary(file, 'video'); 
                    await sendMediaMessage(mediaUrl, 'audio');
                } catch (e) {
                    alert("Erro ao enviar áudio.");
                } finally {
                    setLoadingSend(false);
                }
                stream.getTracks().forEach(track => track.stop()); 
            };

            mediaRecorderRef.current.start();
            setIsRecording(true);
            setRecordingTime(0);
            timerIntervalRef.current = setInterval(() => setRecordingTime(prev => prev + 1), 1000);
        } catch (err) {
            alert("Permissão de microfone negada. Libere no navegador.");
        }
    };

    const stopRecordingAndSend = () => {
        if (mediaRecorderRef.current && isRecording) {
            mediaRecorderRef.current.stop();
            setIsRecording(false);
            clearInterval(timerIntervalRef.current);
        }
    };

    const cancelRecording = () => {
        if (mediaRecorderRef.current && isRecording) {
            mediaRecorderRef.current.stop(); 
            audioChunksRef.current = []; 
            setIsRecording(false);
            clearInterval(timerIntervalRef.current);
            setTimeout(() => setLoadingSend(false), 500); 
        }
    };

    const handleFileSelect = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setLoadingSend(true);
        try {
            const mediaUrl = await uploadToCloudinary(file, 'image');
            await sendMediaMessage(mediaUrl, 'image');
        } catch (err) {
            console.error('[WhatsApp] Falha no envio da imagem:', err);
            alert('Não foi possível enviar a imagem: ' + (err.message || 'erro desconhecido'));
        } finally {
            setLoadingSend(false);
            e.target.value = ''; 
        }
    };

   const sendMediaMessage = async (mediaUrl, type) => {
        if (!activeChat) throw new Error('Selecione um atendimento antes de enviar a mídia.');

        const safePhone = resolveWhatsAppChatRecipient(chats[activeChat]?.msgs);
        if (!safePhone) {
            throw new Error('Não foi possível identificar o destinatário oficial. Peça ao cliente para enviar uma mensagem primeiro.');
        }

        try {
            const response = await authenticatedFetch('/api/whatsapp-send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'chat_reply',
                    storeId: storeId,
                    toPhone: safePhone,
                    dynamicParams: { 
                        text: '', 
                        mediaUrl: mediaUrl,
                        mediaType: type
                    }
                })
            });

            const data = await response.json();
            if (!response.ok || !data.success) {
                throw new Error(data?.metaDetails?.error?.message || data.error || 'A Meta recusou o arquivo.');
            }
            if (data.tracking_warning) console.warn('[WhatsApp] Mensagem aceita; histórico pendente:', data.tracking_warning);
            // O backend já grava a mensagem com o WAMID, sem cópia no navegador.
        } catch (error) {
            console.error('Erro ao enviar mídia:', error);
            if (/131047|outside the allowed window|more than 24 hours|24.hour/i.test(error?.message || '')) {
                throw new Error('A janela de atendimento de 24 horas expirou. Use um modelo aprovado para iniciar a conversa.');
            }
            throw error;
        }
    };

    const handleSendReply = async () => {
        if (!replyText.trim() || !activeChat) return;
        const safePhone = resolveWhatsAppChatRecipient(chats[activeChat]?.msgs);
        if (!safePhone) {
            alert('Não há uma mensagem recebida válida para identificar o destinatário oficial. Peça ao cliente para enviar uma mensagem primeiro.');
            return;
        }
        setLoadingSend(true);

        try {

            const response = await authenticatedFetch('/api/whatsapp-send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'chat_reply',
                    storeId: storeId,
                    toPhone: safePhone,
                    dynamicParams: { text: replyText }
                })
            });

            const data = await response.json();

            // CHECAGEM RIGOROSA: Tem que ser Status 200 E success: true
            if (response.ok && data.success) {
                // A API oficial já gravou o envio e seu WAMID no Firestore.
                // O webhook da Meta atualizará sent/delivered/read no mesmo registro.
                if (data.tracking_warning) console.warn('[WhatsApp] Registro de entrega pendente:', data.tracking_warning);
                let normalizedPhoneForSession = safePhone.replace(/\D/g, '');
                if (normalizedPhoneForSession.startsWith('55')) normalizedPhoneForSession = normalizedPhoneForSession.substring(2);
                if (normalizedPhoneForSession.length === 10) normalizedPhoneForSession = normalizedPhoneForSession.substring(0, 2) + '9' + normalizedPhoneForSession.substring(2);

                await setDoc(doc(db, 'whatsapp_sessions', `${storeId}_${normalizedPhoneForSession}`), {
                    storeId: storeId,
                    phone: normalizedPhoneForSession,
                    botPaused: true,
                    updatedAt: serverTimestamp()
                }, { merge: true });

                setReplyText('');
                setReplyingTo(null); 
            } else {
                // TRATAMENTO DE ERRO INTELIGENTE (Lendo o erro da Meta)
                console.error('Erro detalhado da Meta:', data);
                
                let errorMsg = 'Falha ao enviar mensagem.\n\n';
                const metaError = data.metaDetails?.error?.message || data.error;
                
                if (metaError) {
                    errorMsg += `Motivo: ${metaError}`;
                }

                // Traduzindo os erros da Meta para você entender rápido no painel:
                if (errorMsg.includes('outside the allowed window') || errorMsg.includes('more than 24 hours')) {
                    errorMsg = "⚠️ JANELA DE 24H EXPIRADA!\n\nVocê não pode enviar texto livre porque a última mensagem do cliente foi há mais de 24 horas.\n\nSolução: Use a opção 'Iniciar Nova Conversa' com um Template para falar com ele.";
                } else if (errorMsg.includes('Recipient phone number not in allowed list') || errorMsg.includes('test list')) {
                    errorMsg = "🛑 BLOQUEIO MODO DEV DA META!\n\nSeu app no painel da Meta está em 'Modo de Desenvolvimento'. A Meta SÓ permite enviar mensagens para números cadastrados na aba 'Números de Teste'.\n\nSolução: Coloque o app 'Ao Vivo' na Meta ou cadastre este número lá.";
                }

                alert(errorMsg);
            }
        } catch (error) {
            console.error('Erro de Rede:', error);
            alert('Erro de conexão com o servidor. Verifique sua internet.');
        } finally {
            setLoadingSend(false);
        }
    };

    const handleTakeOverChat = async () => {
        if (!activeChat || !storeId || !auth.currentUser?.email) return;

        const currentSession = chatSessions[activeChat] || {};
        const previousName = currentSession.assignedName || currentSession.assignedTo || 'outro atendente';

        if (currentSession.assignedTo && currentSession.assignedTo !== auth.currentUser.email) {
            const confirmed = window.confirm(`Este atendimento está marcado para ${previousName}. Deseja assumir a conversa agora?`);
            if (!confirmed) return;
        }

        const myName = auth.currentUser?.displayName || auth.currentUser?.email?.split('@')[0] || 'Equipe';
        await setDoc(doc(db, 'whatsapp_sessions', `${storeId}_${activeChat}`), {
            storeId,
            phone: activeChat,
            assignedTo: auth.currentUser.email,
            assignedName: myName,
            botPaused: true,
            updatedAt: serverTimestamp()
        }, { merge: true });
    };

    const handleEndSession = async () => {
        if (!activeChat || !storeId) return;
        
        if (window.confirm("Encerrar este atendimento? O robô voltará a responder este cliente automaticamente na próxima mensagem.")) {
            try {
                await setDoc(doc(db, 'whatsapp_sessions', `${storeId}_${activeChat}`), {
                    storeId: storeId,
                    phone: activeChat,
                    botPaused: false,
                    handoffPending: false,
                    assignedTo: null,
                    assignedName: null,
                    updatedAt: serverTimestamp()
                }, { merge: true });
                
                alert("✅ Atendimento encerrado! O bot foi reativado para este cliente.");
                setActiveChat(null); 
            } catch (error) {
                console.error("Erro ao reativar bot:", error);
                alert("Erro ao encerrar atendimento.");
            }
        }
    };

    const handleDeleteEntireChat = async () => {
        if (!activeChat || !storeId) return;

        if (window.confirm("🔴 Tem certeza que deseja apagar TODA a conversa com este cliente do seu painel? Esta ação não pode ser desfeita.")) {
            try {
                const msgsToDelete = chats[activeChat]?.msgs || [];
                
                for (const msg of msgsToDelete) {
                    await deleteDoc(doc(db, 'whatsapp_inbound', msg.id));
                }

                alert("✅ Conversa apagada com sucesso!");
                setActiveChat(null); 
                setShowContactInfo(false); 
            } catch (error) {
                console.error("Erro ao apagar conversa:", error);
                alert("Erro ao tentar apagar a conversa. Verifique sua conexão.");
            }
        }
    };
    return (
        <div className="flex h-187.5 border border-slate-200 rounded-2xl bg-[#f0f2f5] overflow-hidden shadow-lg">
            {/* Sidebar: Lista de Contatos */}
            <div className="w-[35%] max-w-100 min-w-75 border-r border-gray-200 bg-white flex flex-col relative overflow-hidden">
                
                {/* Header Sidebar (Gatilhos) */}
                <div className="h-16 px-4 bg-[#f0f2f5] flex items-center justify-between border-b border-gray-200 shrink-0">
                    <div 
                        className="w-10 h-10 rounded-full bg-gray-300 flex items-center justify-center text-white overflow-hidden cursor-pointer hover:opacity-80 transition-opacity"
                        onClick={() => setShowStoreProfile(true)}
                        title="Editar Perfil da Loja"
                    >
                        {store?.storeLogoUrl ? <img src={store.storeLogoUrl} className="w-full h-full object-cover" /> : <Store size={20} />}
                    </div>
                    <div className="flex items-center gap-2 text-gray-500">
                        <button onClick={() => setShowStoreProfile(true)} className="p-2 hover:bg-gray-200 rounded-full transition-colors" title="Configurações do Perfil">
                            <MoreVertical size={20} />
                        </button>
                    </div>
                </div>

                {/* --- MENU DESLIZANTE: PERFIL DA LOJA (WPP WEB STYLE) --- */}
                <div className={`absolute inset-0 bg-[#f0f2f5] z-30 flex flex-col transition-transform duration-300 ${showStoreProfile ? 'translate-x-0' : '-translate-x-full'}`}>
                    <div className="h-28 bg-[#008069] text-white flex items-end px-6 pb-4 shrink-0 shadow-md gap-6">
                        <button onClick={() => setShowStoreProfile(false)} className="hover:bg-white/20 p-2 rounded-full transition-colors mb-1">
                            <ArrowLeft size={24} />
                        </button>
                        <h2 className="text-xl font-bold">Perfil Comercial</h2>
                    </div>
                    
                    <div className="flex-1 overflow-y-auto custom-scrollbar bg-[#f0f2f5]">
                        <div className="bg-white p-6 flex flex-col items-center justify-center shadow-sm mb-2">
                            <div 
                                className="w-40 h-40 rounded-full bg-gray-200 flex items-center justify-center text-gray-400 overflow-hidden mb-4 relative group cursor-pointer shadow-md" 
                                onClick={() => window.open('https://business.facebook.com/wa/manage/phone-numbers/', '_blank')}
                            >
                                {store?.storeLogoUrl ? <img src={store.storeLogoUrl} className="w-full h-full object-cover" /> : <Store size={64} />}
                                <div className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                    <span className="text-white text-xs font-bold text-center px-2">MUDAR FOTO<br/>NA META</span>
                                </div>
                            </div>
                            <h3 className="font-black text-xl text-slate-800">{store?.name || 'Sua Loja'}</h3>
                        </div>

                        <div className="bg-white p-5 shadow-sm mb-2 space-y-4">
                            <div>
                                <label className="text-xs font-bold text-[#008069] mb-1 block">Recado / Slogan</label>
                                <textarea 
                                    rows="2"
                                    className="w-full border-b-2 border-gray-200 focus:border-[#008069] outline-none text-sm text-gray-700 resize-none py-1 bg-transparent transition-colors"
                                    value={storeProfileForm.description}
                                    onChange={(e) => setStoreProfileForm({...storeProfileForm, description: e.target.value})}
                                    placeholder="Ex: Atendimento das 18h às 23h"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#008069] mb-1 block">Endereço</label>
                                <input 
                                    type="text"
                                    className="w-full border-b-2 border-gray-200 focus:border-[#008069] outline-none text-sm text-gray-700 py-1 bg-transparent transition-colors"
                                    value={storeProfileForm.address}
                                    onChange={(e) => setStoreProfileForm({...storeProfileForm, address: e.target.value})}
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#008069] mb-1 block">E-mail de Contato</label>
                                <input 
                                    type="email"
                                    className="w-full border-b-2 border-gray-200 focus:border-[#008069] outline-none text-sm text-gray-700 py-1 bg-transparent transition-colors"
                                    value={storeProfileForm.email}
                                    onChange={(e) => setStoreProfileForm({...storeProfileForm, email: e.target.value})}
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-[#008069] mb-1 block">Site</label>
                                <input 
                                    type="text"
                                    className="w-full border-b-2 border-gray-200 focus:border-[#008069] outline-none text-sm text-gray-700 py-1 bg-transparent transition-colors"
                                    value={storeProfileForm.website}
                                    onChange={(e) => setStoreProfileForm({...storeProfileForm, website: e.target.value})}
                                />
                            </div>
                        </div>

                        <div className="p-6">
                            <button 
                                onClick={handleUpdateStoreProfile}
                                disabled={isUpdatingProfile}
                                className="w-full bg-[#008069] text-white py-3.5 rounded-full font-bold uppercase tracking-widest text-xs shadow-md hover:bg-[#016d5a] transition-all flex items-center justify-center gap-2 disabled:opacity-70 active:scale-95"
                            >
                                {isUpdatingProfile ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                                {isUpdatingProfile ? 'Salvando...' : 'Salvar Perfil'}
                            </button>
                            <p className="text-center text-[10px] text-gray-400 mt-4">
                                O nome da empresa e a foto oficial devem ser alterados diretamente no portal da Meta por questões de segurança.
                            </p>
                        </div>
                    </div>
                </div>
                
                {pendingHandoffCount > 0 && (
                    <div role="status" className="px-3 py-3 bg-red-50 border-b border-red-200 text-red-800 font-bold text-sm">
                        🚨 {pendingHandoffCount} atendimento(s) aguardando humano. Abra a conversa destacada e encerre o atendimento ao finalizar.
                    </div>
                )}
                {/* Busca e Nova Conversa */}
                <div className="p-2 border-b border-gray-200 bg-white flex items-center gap-2">
                    <div className="bg-[#f0f2f5] flex-1 flex items-center gap-3 px-3 py-1.5 rounded-lg">
                        <Search size={18} className="text-gray-500" />
                        <input 
                            type="text" 
                            placeholder="Buscar nome ou número..." 
                            value={chatSearchTerm}
                            onChange={(e) => setChatSearchTerm(e.target.value)}
                            className="bg-transparent border-none outline-none w-full text-sm text-gray-700 placeholder-gray-500"
                        />
                        {chatSearchTerm && (
                            <button onClick={() => setChatSearchTerm('')} className="text-gray-400 hover:text-red-500 transition-colors">
                                <X size={16} />
                            </button>
                        )}
                    </div>
                    
                    {canManageSound && (
                    <button type="button" onClick={enableHandoffNotifications}
                        className="px-2 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold"
                        title="Permitir som e aviso do navegador enquanto o painel estiver aberto">
                        Ativar avisos
                    </button>
                    )}
                    {canManageSound && (
                    <button 
                        onClick={toggleMute}
                        className={`p-2 rounded-lg transition-colors shadow-sm ${isMuted ? 'bg-red-50 text-red-500 border border-red-100' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                        title={isMuted ? "Ligar Som do Chat" : "Desligar Som do Chat"}
                    >
                        {isMuted ? <BellOff size={20} /> : <Bell size={20} />}
                    </button>
                    )}

                    <button 
                        onClick={() => setShowBroadcastModal(true)}
                        className="bg-blue-600 text-white p-2 rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
                        title="Disparo em Massa (Campanhas)"
                    >
                        <Megaphone size={20} />
                    </button>

                    <button 
                        onClick={handleExportGlobalChat}
                        disabled={isExportingGlobal}
                        className={`text-white p-2 rounded-lg transition-colors shadow-sm ${isExportingGlobal ? 'bg-slate-400 cursor-not-allowed' : 'bg-slate-800 hover:bg-slate-900'}`}
                        title="Baixar Backup Global (Excel / CSV)"
                    >
                        {isExportingGlobal ? <Loader2 size={20} className="animate-spin" /> : <DownloadCloud size={20} />}
                    </button>

                    {/* Resultados legados do piloto CSI; não oferecer a outras lojas. */}
                    {storeId === 'csi' && <button 
                        onClick={() => { setShowABTestModal(true); fetchAbMetrics(); }}
                        className="bg-purple-600 text-white p-2 rounded-lg hover:bg-purple-700 transition-colors shadow-sm"
                        title="Resultados Teste A/B (Retenção IA)"
                    >
                        <BarChart3 size={20} />
                    </button>}

                    <button 
                        onClick={() => openUtilityModel()}
                        className="bg-[#008069] text-white p-2 rounded-lg hover:bg-[#016d5a] transition-colors shadow-sm"
                        title="Iniciar Nova Conversa"
                    >
                        <Plus size={20} />
                    </button>
                </div>

                {/* MODAL DE NOVA CONVERSA */}
                <AnimatePresence>
                    {showNewChatModal && (
                        <div className="absolute inset-0 bg-white z-40 flex flex-col animate-in slide-in-from-bottom-full">
                            <div className="h-16 bg-[#008069] text-white flex items-center px-4 shrink-0 shadow-md gap-4">
                                <button onClick={() => setShowNewChatModal(false)} className="hover:bg-white/20 p-2 rounded-full transition-colors">
                                    <ArrowLeft size={20} />
                                </button>
                                <h2 className="text-lg font-bold">{templateChat ? 'Enviar modelo ao contato' : 'Nova Conversa'}</h2>
                            </div>
                            <div className="p-6 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
                                {/* BLINDAGEM VELO: Aviso Educativo sobre Regra da Meta */}
                                <div className="bg-red-50 border border-red-200 p-3 rounded-xl flex gap-3 items-start">
                                    <div className="text-red-500 mt-0.5"><Info size={18} /></div>
                                    <p className="text-[11px] text-red-700 leading-relaxed font-medium">
                                        <strong className="block mb-1 text-red-800">⚠️ Regra do WhatsApp Oficial</strong>
                                        Mensagens livres exigem uma janela de atendimento de <strong>24 horas</strong> após o cliente escrever. Para iniciar atendimento, selecione um modelo de utilidade aprovado e pertinente. Ofertas devem usar Campanhas com consentimento.
                                    </p>
                                </div>

                               <p className="text-sm text-gray-500 font-medium mt-2">Digite o WhatsApp do cliente com DDD (Ex: 48999999999)</p>
                                <input 
                                    type="tel" 
                                    placeholder="Apenas números (DDD + Tel sem espaços)"
                                    value={newChatPhone}
                                    readOnly={Boolean(templateChat)}
                                    onChange={(e) => setNewChatPhone(e.target.value.replace(/\D/g, ''))}
                                    className="w-full p-4 bg-[#f0f2f5] rounded-xl outline-none focus:ring-2 ring-[#008069] text-gray-800 font-bold"
                                />

                               <div className="mt-2">
                                    <WhatsAppCatalogStatus storeId={storeId} catalog={templateCatalog} showList />
                                    <p className="text-sm text-gray-500 font-medium my-2">Selecione um modelo de utilidade da sua loja:</p>
                                    <select 
                                        value={selectedTemplate}
                                        onChange={(e) => {setSelectedTemplate(e.target.value);setUtilityVariables([]);}}
                                        className="w-full p-4 bg-[#f0f2f5] rounded-xl outline-none focus:ring-2 ring-[#008069] text-gray-800 font-bold appearance-none cursor-pointer"
                                    >
                                        <option value="">{templateChat?'Selecione um modelo aprovado':'Sem modelo — abrir conversa existente'}</option>
                                        {utilityTemplates.length===0 && !templateCatalog.loading && <option disabled value="__none">Nenhum modelo de utilidade disponível</option>}
                                        {utilityTemplates.map(t => <option key={t.id} value={t.language === 'pt_BR' ? t.name : t.id} disabled={!canSendCatalogTemplate(t, 'UTILITY', storeId)}>{templateOptionLabel(t, 'UTILITY', storeId)}</option>)}
                                    </select>
                                </div>

                                <CatalogVariableFields template={selectedUtility} values={utilityVariables} onChange={setUtilityVariables} disabled={isSendingTemplate}/>
                                <button 
                                    disabled={isSendingTemplate || (Boolean(templateChat) && !selectedTemplate) || (!!selectedTemplate && !utilityReady)}
                                    onClick={async () => {
                                        if(templateSendLock.current)return;
                                        const finalPhone = normalizeWhatsAppReplyRecipient(newChatPhone);
                                        if(!finalPhone)return alert('Informe um telefone válido com DDD.');
                                        const chatKey=catalogChatKey(finalPhone);
                                        if(blockedContacts.includes(chatKey))return alert('Este contato está bloqueado.');
                                        if(chatSessions[chatKey]?.assignedTo && chatSessions[chatKey]?.assignedTo!==auth.currentUser?.email)return alert('Assuma o atendimento antes de enviar.');
                                        
                                        if (selectedTemplate) {
                                            if (!utilityReady) return alert('Atualize e selecione um modelo de utilidade aprovado.');
                                            // --- DISPARO DE TEMPLATE OFICIAL DA META ---
                                            if(!window.confirm('Enviar este modelo de utilidade ao contato? O envio pode gerar cobrança da Meta.'))return;
                                            templateSendLock.current=true;
                                            setIsSendingTemplate(true);
                                            try {
                                                const res = await authenticatedFetch('/api/whatsapp-send', {
                                                    method: 'POST',
                                                    headers: { 'Content-Type': 'application/json' },
                                                    body: JSON.stringify({
                                                        action: 'send_catalog_template',
                                                        storeId: storeId,
                                                        toPhone: finalPhone,
                                                        templateName: selectedTemplate,
                                                        variables: utilityVariables
                                                    })
                                                });
                                                
                                                const result=await res.json();
                                                if (res.ok && result.success) {
                                                    setActiveChat(chatKey);
                                                    if(result.tracking_warning)alert('Modelo aceito pela Meta; histórico ainda não confirmado. Não reenvie sem conferir.');
                                                    setShowNewChatModal(false);
                                                    setNewChatPhone('');
                                                    setSelectedTemplate(''); // Reseta pro próximo
                                                } else {
                                                    alert('Modelo não enviado: ' + (result.error || 'A Meta não confirmou o envio.'));
                                                }
                                            } catch (error) {
                                                alert("Erro de conexão ao acionar a API da Meta.");
                                            } finally {
                                                templateSendLock.current=false;
                                                setIsSendingTemplate(false);
                                            }
                                        } else {
                                            const existingPhone = Object.keys(chats).find(phone => phone===chatKey);
                                            if (!existingPhone) return alert('Nenhuma conversa existente com esse telefone. Selecione um modelo aprovado ou aguarde o cliente escrever.');
                                            setActiveChat(existingPhone);
                                            setShowNewChatModal(false);
                                            setNewChatPhone('');
                                        }
                                    }}
                                    className={`w-full text-white py-4 rounded-xl font-bold uppercase tracking-widest text-xs shadow-md transition-all flex items-center justify-center gap-2 mt-2 ${selectedTemplate ? 'bg-[#008069] hover:bg-[#016d5a]' : 'bg-gray-400 hover:bg-gray-500'}`}
                                >
                                    {isSendingTemplate ? <Loader2 className="animate-spin" size={18} /> : null}
                                    {selectedTemplate ? 'Enviar Modelo e Abrir Chat' : 'Abrir Conversa Existente'}
                                </button>
                            </div>
                        </div>
                    )}
                </AnimatePresence>
                {/* MODAL DE DISPARO EM MASSA (BROADCAST) */}
                <AnimatePresence>
                    {showBroadcastModal && (
                        <div className="absolute inset-0 bg-white z-40 flex flex-col animate-in slide-in-from-bottom-full">
                            <div className="h-16 bg-blue-600 text-white flex items-center px-4 shrink-0 shadow-md gap-4">
                                <button onClick={() => setShowBroadcastModal(false)} className="hover:bg-white/20 p-2 rounded-full transition-colors">
                                    <ArrowLeft size={20} />
                                </button>
                                <h2 className="text-lg font-bold">Campanhas WhatsApp</h2>
                            </div>
                            
                            <div className="p-6 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
                                <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl flex gap-3 items-start shadow-sm">
                                    <div className="text-blue-500 mt-0.5"><Megaphone size={20} /></div>
                                    <p className="text-[12px] text-blue-800 leading-relaxed font-medium">
                                        <strong className="block mb-1 text-blue-900">Campanhas pela API Oficial da Meta 🚀</strong>
                                        Segmente clientes por tempo sem comprar, calcule o público antes do envio e use somente templates aprovados. Campanhas não usam o failover da Evolution API.
                                    </p>
                                </div>


                                {storeId === 'csi' ? <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-sm">
                                    <div className="flex items-center justify-between gap-3 mb-3">
                                        <div>
                                            <p className="text-[10px] uppercase tracking-widest text-slate-400 font-black">Resultados da Jornada Automática</p>
                                            <p className="text-sm font-black">Retenção 30 / 60 / 90 dias</p>
                                        </div>
                                        <button
                                            onClick={handleLoadLifecycleMetrics}
                                            disabled={isLoadingLifecycleMetrics}
                                            className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-black uppercase tracking-wider flex items-center gap-2"
                                        >
                                            {isLoadingLifecycleMetrics && <Loader2 size={13} className="animate-spin" />}
                                            Atualizar
                                        </button>
                                    </div>

                                    {lifecycleMetrics ? (
                                        <>
                                            <div className="grid grid-cols-3 gap-2 mb-3">
                                                <div className="bg-white/10 rounded-xl p-3">
                                                    <p className="text-[9px] uppercase text-slate-400 font-black">Enviadas</p>
                                                    <p className="text-xl font-black">{lifecycleMetrics.overall?.sent || 0}</p>
                                                </div>
                                                <div className="bg-white/10 rounded-xl p-3">
                                                    <p className="text-[9px] uppercase text-slate-400 font-black">Pedidos atribuídos</p>
                                                    <p className="text-xl font-black">{lifecycleMetrics.overall?.attributedOrders || 0}</p>
                                                </div>
                                                <div className="bg-white/10 rounded-xl p-3">
                                                    <p className="text-[9px] uppercase text-slate-400 font-black">Receita atribuída</p>
                                                    <p className="text-lg font-black">R$ {Number(lifecycleMetrics.overall?.attributedRevenue || 0).toFixed(2).replace('.', ',')}</p>
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-4 gap-2 mb-4 text-center">
                                                <div><p className="text-[9px] text-slate-400 uppercase font-bold">Entrega</p><strong>{lifecycleMetrics.overall?.deliveryRate || 0}%</strong></div>
                                                <div><p className="text-[9px] text-slate-400 uppercase font-bold">Leitura</p><strong>{lifecycleMetrics.overall?.readRate || 0}%</strong></div>
                                                <div><p className="text-[9px] text-slate-400 uppercase font-bold">Resposta</p><strong>{lifecycleMetrics.overall?.responseRate || 0}%</strong></div>
                                                <div><p className="text-[9px] text-slate-400 uppercase font-bold">Conversão</p><strong>{lifecycleMetrics.overall?.conversionRate || 0}%</strong></div>
                                            </div>

                                            <div className="space-y-2">
                                            <div className="mt-4 pt-3 border-t border-white/10">
                                                <p className="text-[9px] uppercase tracking-widest text-slate-400 font-black mb-2">Antes dos 30 dias</p>
                                                <div className="space-y-2">
                                                    {[
                                                        ['abandoned_cart', 'Carrinho'],
                                                        ['post_sale', 'Pós-venda'],
                                                        ['second_purchase', '2ª compra']
                                                    ].map(([stage, label]) => {
                                                        const metric = lifecycleMetrics.pre30Stages?.[stage] || {};
                                                        return (
                                                            <div key={stage} className="bg-white/5 rounded-xl px-3 py-2 grid grid-cols-5 gap-2 items-center text-[10px]">
                                                                <strong className="text-white">{label}</strong>
                                                                <span><b>{metric.sent || 0}</b> env.</span>
                                                                <span><b>{metric.readRate || 0}%</b> leitura</span>
                                                                <span><b>{metric.convertedCustomers || 0}</b> conv.</span>
                                                                <span className="text-right"><b>R$ {Number(metric.attributedRevenue || 0).toFixed(2).replace('.', ',')}</b></span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                                {[30, 60, 90].map(stage => {
                                                    const metric = lifecycleMetrics.stages?.[stage] || {};
                                                    return (
                                                        <div key={stage} className="bg-white/5 rounded-xl px-3 py-2 grid grid-cols-5 gap-2 items-center text-[10px]">
                                                            <strong className="text-white">{stage} dias</strong>
                                                            <span><b>{metric.sent || 0}</b> env.</span>
                                                            <span><b>{metric.readRate || 0}%</b> leitura</span>
                                                            <span><b>{metric.convertedCustomers || 0}</b> conv.</span>
                                                            <span className="text-right"><b>R$ {Number(metric.attributedRevenue || 0).toFixed(2).replace('.', ',')}</b></span>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            <p className="text-[9px] leading-relaxed text-slate-400 mt-3">
                                                Atribuição: pedido do mesmo WhatsApp realizado até {lifecycleMetrics.attributionDays || 7} dias após o último disparo 30/60/90. Entregas e leituras vêm dos receipts oficiais da Meta.
                                            </p>
                                        </>
                                    ) : (
                                        <div className="text-xs text-slate-400 py-3">
                                            {isLoadingLifecycleMetrics ? 'Calculando resultados...' : 'Ainda não há disparos automáticos suficientes para exibir resultados.'}
                                        </div>
                                    )}
                                </div> : <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">Jornadas automáticas de recompra e retenção ainda não disponíveis para esta loja. Campanhas manuais usam os modelos oficiais aprovados e o consentimento dos clientes.</p>}

                                <div className="mt-2">
                                    <p className="text-sm text-gray-700 font-bold mb-2">Público da campanha:</p>
                                    <select
                                        value={broadcastAudienceMode}
                                        onChange={(e) => {
                                            setBroadcastAudienceMode(e.target.value);
                                            setReactivationPreview(null);
                                            setBasePreview(null);
                                            setAudienceContacts([]);
                                            setAudienceContactsPage(1);
                                        }}
                                        className="w-full p-4 bg-[#f0f2f5] rounded-xl outline-none focus:ring-2 ring-blue-600 text-gray-800 font-medium border border-gray-200 shadow-sm"
                                    >
                                        <option value="reactivation">🎯 Reativação — clientes sem comprar</option>
                                        <option value="all">📣 Base geral — clientes com consentimento</option>
                                    </select>
                                </div>

                                {broadcastAudienceMode === 'all' && (
                                    <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-3 text-sm text-blue-950">
                                        <p className="font-black">Base geral: independente do tempo sem comprar</p>
                                        {storeId === 'csi' && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                                            <p className="font-bold">Autorização de ofertas por WhatsApp</p>
                                            <p className="text-xs">Envia convites automaticamente a todos os contatos elegíveis que escreveram nas últimas 24h, sem exigir novos cliques. Exclui quem já recebeu convite, recusou ou bloqueou. Não envia promoções sem autorização.</p>
                                            <button type="button" onClick={handleConsentInvites} disabled={isSendingConsentInvites}
                                                className="w-full rounded-xl bg-amber-600 text-white font-black py-3 disabled:opacity-50">
                                                {isSendingConsentInvites ? 'Enviando convites...' : 'Enviar convite a todos os elegíveis'}
                                            </button>
                                            {consentInviteResult && <p className="text-xs" role="status">{consentInviteResult.error || `Convites aceitos pela Meta: ${consentInviteResult.sent}. Falhas: ${consentInviteResult.failed}. Ignorados: ${consentInviteResult.skipped}. Contatos únicos com mensagem nas últimas 24h: ${consentInviteResult.recentConversations}. ${consentInviteResult.truncated ? 'Atenção: a varredura atingiu o limite técnico; pode haver mais contatos.' : (consentInviteResult.inProgress ? 'Envio em andamento...' : 'Processamento encerrado.')}`}</p>}
                                        </div>}
                                        <p className="text-xs">Inclui compradores e leads que procuraram a loja pelo WhatsApp, mesmo sem pedido. Conversas recentes podem ser atendidas dentro da janela de 24h; campanha promocional exige autorização registrada. Calcular não envia mensagens.</p>
                                        <label className="block font-bold text-xs">Tamanho de cada lote (até 20 destinatários por envio)</label>
                                        <select value={baseMaxRecipients}
                                            onChange={e => { setBaseMaxRecipients(Number(e.target.value)); setBasePreview(null); }}
                                            className="w-full rounded-xl border border-blue-200 p-3 bg-white font-semibold">
                                            <option value={1}>1 cliente — teste inicial</option>
                                            <option value={5}>5 clientes</option>
                                            <option value={10}>10 clientes</option>
                                            <option value={20}>20 clientes por lote</option>
                                        </select>
                                        <button onClick={handleBasePreview} disabled={isLoadingBasePreview}
                                            className="w-full rounded-xl bg-blue-700 text-white font-black py-3 disabled:opacity-50">
                                            {isLoadingBasePreview ? 'Calculando base...' : 'Calcular público antes de enviar'}
                                        </button>
                                        {basePreview && (
                                            <div className="rounded-xl border border-blue-200 bg-white p-3 space-y-1 text-xs">
                                                <div className="flex justify-between"><span>Contatos únicos visíveis no CRM — compras e WhatsApp</span><b>{basePreview.uniqueCustomers}</b></div>
                                                <div className="flex justify-between"><span>Com histórico de pedidos</span><b>{basePreview.buyers ?? '—'}</b></div>
                                                <div className="flex justify-between"><span>Leads só do WhatsApp (sem pedido)</span><b>{basePreview.onlyInboundLeads ?? '—'}</b></div>
                                                <div className="flex justify-between"><span>Conversas abertas nas últimas 24h</span><b>{basePreview.activeService24h ?? '—'}</b></div>
                                                <div className="flex justify-between"><span>Conversas recentes sem aceite de campanhas</span><b>{basePreview.activeServiceWithoutMarketingConsent ?? '—'}</b></div>
                                                <hr className="my-2 border-blue-100" />
                                                <div className="flex justify-between font-semibold"><span>Elegíveis para modelo de marketing</span><b>{basePreview.eligibleCount}</b></div>
                                                <div className="flex justify-between"><span>Autorizações confirmadas pelo WhatsApp</span><b>{basePreview.explicitWhatsAppConsents ?? '—'}</b></div>
                                                <div className="flex justify-between"><span>Sem autorização de marketing registrada</span><b>{basePreview.missingMarketingConsent ?? basePreview.missingConsentOrAdultConfirmation}</b></div>
                                                <div className="flex justify-between"><span>Sem registro de maioridade aplicável</span><b>{basePreview.missingAdultRecord ?? '—'}</b></div>
                                                <div className="flex justify-between"><span>Bloqueados / descadastrados</span><b>{basePreview.blockedOrOptOut}</b></div>
                                                <div className="flex justify-between font-black"><span>Próximo lote disponível</span><b>{basePreview.sendableNow}</b></div>
                                                <div className="flex justify-between"><span>Tentativas de campanha hoje</span><b>{basePreview.alreadyAttemptedToday ?? '—'}</b></div>
                                                <div className="flex justify-between"><span>Restante hoje</span><b>{basePreview.remainingToday == null ? 'Sem teto interno' : basePreview.remainingToday}</b></div>
                                                <p className="text-xs">Até {basePreview.batchSizeLimit || 20} por lote, respeitando a cota diária e os limites da Meta para campanhas autorizadas. Limites de qualidade e envio da Meta continuam válidos.</p>
                                                <p className="text-blue-800 mt-2">Pedidos consultados: {basePreview.scannedOrders ?? '—'}; mensagens consultadas: {basePreview.scannedMessages ?? '—'}; autorizações consultadas: {basePreview.scannedConsents ?? '—'}.</p>
                                                {basePreview.truncated && <p className="text-amber-700 font-semibold">Leitura parcial: o histórico atingiu o limite de segurança. Números podem aumentar.</p>}
                                                <p className="text-xs text-blue-900">Conversa iniciada pelo cliente não é, por si só, autorização para campanha. Para responder às consultas recentes, use o chat de atendimento.</p>
                                                <p className="text-xs">Cada novo lote pula contatos já tentados hoje. Nenhum envio é feito se não houver autorização de marketing identificada.</p>
                                                <div className="border-t border-blue-100 pt-3 mt-3 space-y-2">
                                                    <p className="font-black">Leads WhatsApp visíveis no CRM — página {audienceContactsPage} de {audienceContactsTotalPages || 1}</p>
                                                    <p className="text-[11px]">Todos os contatos são listados, inclusive quem ainda não autorizou marketing.</p>
                                                    {audienceContacts.map(contact => (
                                                        <div key={contact.phone} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100">
                                                            <div className="min-w-0"><div className="font-semibold truncate">{getDisplayName(contact.phone)}</div><div>{contact.phone} · {contact.origin === 'whatsapp' ? 'Lead WhatsApp' : contact.origin === 'pedido_e_whatsapp' ? 'Pedido + WhatsApp' : 'Cliente com pedido'}</div></div>
                                                            <span className={`shrink-0 font-bold ${contact.status === 'marketing_authorized' ? 'text-green-700' : contact.status === 'blocked_or_opted_out' ? 'text-red-700' : 'text-amber-700'}`}>
                                                                {contact.status === 'marketing_authorized' ? 'Autorizado' : contact.status === 'blocked_or_opted_out' ? 'Bloqueado' : contact.status === 'adult_confirmation_missing' ? 'Maioridade pendente' : 'Autorização pendente'}
                                                            </span>
                                                        </div>
                                                    ))}
                                                    {isLoadingAudienceContacts && <p>Consultando a base...</p>}
                                                    {audienceContactsError && <p className="text-red-700">{audienceContactsError}</p>}
                                                    <div className="flex justify-between gap-2">
                                                        <button onClick={() => loadAudienceContacts(audienceContactsPage - 1)} disabled={isLoadingAudienceContacts || audienceContactsPage <= 1} className="rounded-lg border px-3 py-2 disabled:opacity-40">Anterior</button>
                                                        <button onClick={() => loadAudienceContacts(audienceContactsPage + 1)} disabled={isLoadingAudienceContacts || audienceContactsPage >= audienceContactsTotalPages} className="rounded-lg border px-3 py-2 disabled:opacity-40">Próxima</button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                                {broadcastAudienceMode === 'reactivation' && (
                                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col gap-3">
                                        <div>
                                            <p className="text-sm text-amber-900 font-bold mb-2">Tempo mínimo sem comprar:</p>
                                            <select
                                                value={reactivationDays}
                                                onChange={(e) => { setReactivationDays(Number(e.target.value)); setReactivationPreview(null); }}
                                                className="w-full p-3 bg-white border border-amber-200 rounded-xl font-bold text-amber-900 outline-none"
                                            >
                                                <option value={15}>15 dias</option>
                                                <option value={30}>30 dias</option>
                                                <option value={45}>45 dias</option>
                                                <option value={60}>60 dias</option>
                                                <option value={90}>90 dias</option>
                                                <option value={120}>120 dias</option>
                                            </select>
                                        </div>

                                        <div>
                                            <p className="text-sm text-amber-900 font-bold mb-2">Limite deste envio (teto 20 por loja/dia):</p>
                                            <select
                                                value={reactivationMaxRecipients}
                                                onChange={(e) => { setReactivationMaxRecipients(Number(e.target.value)); setReactivationPreview(null); }}
                                                className="w-full p-3 bg-white border border-amber-200 rounded-xl font-bold text-amber-900 outline-none"
                                            >
                                                <option value={20}>20 clientes — teste seguro</option>
                                                {/* Reativação usa lotes pequenos; a capacidade diária interna não limita campanhas autorizadas. */}
                                            </select>
                                        </div>

                                        <button
                                            onClick={handleReactivationPreview}
                                            disabled={isLoadingAudience}
                                            className="w-full bg-amber-600 hover:bg-amber-700 disabled:bg-amber-300 text-white py-3 rounded-xl font-black uppercase text-xs tracking-widest flex items-center justify-center gap-2"
                                        >
                                            {isLoadingAudience ? <Loader2 size={17} className="animate-spin" /> : <Search size={17} />}
                                            {isLoadingAudience ? 'Calculando público...' : 'Calcular público antes de enviar'}
                                        </button>

                                        {reactivationPreview && (
                                            <div className="bg-white border border-amber-200 rounded-xl p-4 text-sm text-slate-700">
                                                <div className="flex items-center justify-between gap-3">
                                                    <span className="font-bold">Clientes elegíveis com consentimento</span>
                                                    <span className="text-xl font-black text-amber-700">{reactivationPreview.eligibleCount}</span>
                                                </div>
                                                <div className="flex items-center justify-between gap-3 mt-1">
                                                    <span>Serão enviados neste lote</span>
                                                    <strong>{reactivationPreview.sendableNow}</strong>
                                                </div>
                                                <div className="flex items-center justify-between gap-3 mt-1">
                                                    <span>Clientes únicos analisados</span>
                                                    <strong>{reactivationPreview.uniqueCustomers}</strong>
                                                </div>
                                                {storeId === 'csi' && (
                                                    <div className="mt-2 rounded-lg bg-blue-50 p-3 text-[11px] text-blue-900">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span>Ex-compradores com aceite explícito pelo WhatsApp</span>
                                                            <strong>{reactivationPreview.explicitWhatsAppConsentsOnBuyers ?? '—'}</strong>
                                                        </div>
                                                        <p className="mt-1">O consentimento do chat é reconhecido mesmo sem aceite no último pedido. Leads sem pedido permanecem na Base geral; só entram na reativação após comprar.</p>
                                                    </div>
                                                )}
                                                <div className="flex items-center justify-between gap-3 mt-1">
                                                    <span>Contatos bloqueados excluídos</span>
                                                    <strong>{reactivationPreview.blockedCount}</strong>
                                                </div>
                                                <div className="flex items-center justify-between gap-3 mt-1">
                                                    <span>Já contatados em campanha recente</span>
                                                    <strong>{reactivationPreview.alreadyContactedCount || 0}</strong>
                                                </div>
                                                {reactivationPreview.truncated && (
                                                    <p className="mt-2 text-[11px] text-amber-700 font-bold">⚠️ O histórico ultrapassa o limite de segurança de {Number(reactivationPreview.scanLimit || 25000).toLocaleString('pt-BR')} pedidos analisados. A campanha usa apenas esse recorte.</p>
                                                )}
                                                {reactivationPreview.sample?.length > 0 && (
                                                    <div className="mt-3 pt-3 border-t border-amber-100">
                                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Amostra do público</p>
                                                        {reactivationPreview.sample.map((customer, index) => (
                                                            <div key={index} className="text-[11px] flex justify-between gap-3 py-1">
                                                                <span className="truncate">{customer.name} · {customer.phoneMasked}</span>
                                                                <strong className="whitespace-nowrap">{customer.daysInactive} dias</strong>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        <p className="text-[10px] text-amber-800 leading-relaxed">
                                            Use campanhas de marketing apenas com clientes que autorizaram comunicações pelo WhatsApp. O sistema exclui bloqueados e também quem já recebeu reativação nos últimos {reactivationPreview?.cooldownDays || 30} dias.
                                        </p>
                                    </div>
                                )}

                                <div className="mt-2">
                                    <WhatsAppCatalogStatus storeId={storeId} catalog={templateCatalog} showList />
                                    <p className="text-sm text-gray-700 font-bold my-2">Selecione um modelo de marketing da sua loja:</p>
                                    <select 
                                        value={broadcastTemplate}
                                        onChange={(e) => { setBroadcastTemplate(e.target.value); setMarketingVariables([]); setBroadcastSelectedProduct(''); setBasePreview(null); }}
                                        className="w-full p-4 bg-[#f0f2f5] rounded-xl outline-none focus:ring-2 ring-blue-600 text-gray-800 font-medium appearance-none cursor-pointer border border-gray-200 shadow-sm"
                                    >
                                        <option value="">Selecione um modelo aprovado...</option>
                                        {marketingTemplates.length===0 && !templateCatalog.loading && <option disabled value="__none">Nenhum modelo de marketing disponível</option>}
                                        {marketingTemplates.map(t => <option key={t.id} value={t.language === 'pt_BR' ? t.name : t.id} disabled={!canSendCatalogTemplate(t, 'MARKETING', storeId)}>{templateOptionLabel(t, 'MARKETING', storeId)}</option>)}
                                    </select>
                                </div>

                                <CatalogVariableFields template={selectedMarketing} values={useOccasion?[broadcastOccasion]:useProduct?(()=>{const prod=products.find(p=>p.id===broadcastSelectedProduct);return prod?[prod.name,Number(prod.promotionalPrice>0?prod.promotionalPrice:prod.price).toFixed(2).replace('.',',')]:[];})():marketingVariables} onChange={setMarketingVariables} disabled={isBroadcasting} special={useOccasion||useProduct}/>
                                {useOccasion && (
                                    <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 space-y-2">
                                        <label className="block font-bold text-xs text-sky-900">Ocasião do modelo aprovado</label>
                                        <select value={broadcastOccasion}
                                            onChange={e => setBroadcastOccasion(e.target.value)}
                                            className="w-full p-3 rounded-xl bg-white border border-sky-200 text-sm font-medium">
                                            <option value="Um bom jogo de futebol">Um bom jogo de futebol</option>
                                            <option value="O início do fim de semana">O início do fim de semana</option>
                                            <option value="Um encontro com os amigos">Um encontro com os amigos</option>
                                            <option value="Um churrasco de domingo">Um churrasco de domingo</option>
                                        </select>
                                        <p className="text-xs text-sky-900">O valor selecionado preenche a única variável do corpo. O botão Ver cardápio é fixo no modelo.</p>
                                    </div>
                                )}
                                {/* SELETOR DINÂMICO DE PRODUTO PARA LANÇAMENTO */}
                                {useProduct && (
                                    <div className="mt-2 animate-in fade-in slide-in-from-top-2">
                                        <p className="text-sm text-slate-700 font-bold mb-2 flex items-center gap-2"><Package size={16}/> Qual produto você está lançando?</p>
                                        <select 
                                            value={broadcastSelectedProduct}
                                            onChange={(e) => setBroadcastSelectedProduct(e.target.value)}
                                            className="w-full p-4 bg-blue-50 border border-blue-200 rounded-xl font-bold text-blue-800 outline-none focus:ring-2 ring-blue-400 cursor-pointer"
                                        >
                                            <option value="">Selecione um item do estoque...</option>
                                            {products.filter(p => p.isActive !== false).map(p => (
                                                <option key={p.id} value={p.id}>
                                                    {p.name} - R$ {Number(p.promotionalPrice > 0 ? p.promotionalPrice : p.price).toFixed(2)}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <button 
                                    disabled={isBroadcasting || !marketingValuesReady || (broadcastAudienceMode === 'reactivation' && !reactivationPreview) || (broadcastAudienceMode === 'all' && (!basePreview || basePreview.sendableNow === 0))}
                                    onClick={async () => {
                                        if (!marketingValuesReady) return alert('Selecione um modelo aprovado e preencha as variáveis.');
                                        const isReactivation = broadcastAudienceMode === 'reactivation';
                                        if (isReactivation && !reactivationPreview) {
                                            return alert("Calcule o público de reativação antes do envio.");
                                        }
                                        if (!isReactivation && (!basePreview || basePreview.sendableNow === 0)) {
                                            return alert('Calcule a base geral e confirme que existem destinatários elegíveis.');
                                        }

                                        const confirmText = isReactivation
                                            ? `ATENÇÃO: enviar o template ${broadcastTemplate} para até ${reactivationPreview.sendableNow} cliente(s) com ${reactivationDays}+ dias sem comprar?\n\nO envio será feito somente pela API Oficial da Meta.`
                                            : `ATENÇÃO: enviar o modelo ${broadcastTemplate} para até ${basePreview.sendableNow} cliente(s) elegível(is) neste lote?\n\nAté 20 por lote, respeitando a cota diária e os limites da Meta. Envio apenas aos destinatários autorizados. Confirmar?`;
                                        if (!window.confirm(confirmText)) return;
                                        
                                        setIsBroadcasting(true);
                                        try {
                                            let variablesToSend = marketingVariables;
                                            if (useOccasion) {
                                                variablesToSend = [broadcastOccasion];
                                            }
                                            
                                            if (useProduct) {
                                                if (!broadcastSelectedProduct) {
                                                    setIsBroadcasting(false);
                                                    return alert("Selecione qual produto será lançado!");
                                                }
                                                const prod = products.find(p => p.id === broadcastSelectedProduct);
                                                if (prod) {
                                                    const finalPrice = Number(prod.promotionalPrice > 0 ? prod.promotionalPrice : prod.price).toFixed(2).replace('.', ',');
                                                    variablesToSend = [prod.name, finalPrice];
                                                }
                                            }

                                            const res = await authenticatedFetch('/api/whatsapp-send', {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({
                                                    action: isReactivation ? 'broadcast_reactivation' : 'broadcast',
                                                    storeId: storeId,
                                                    templateName: broadcastTemplate,
                                                    variables: variablesToSend,
                                                    ...(isReactivation ? {
                                                        inactivityDays: Number(reactivationDays),
                                                        maxRecipients: Number(reactivationMaxRecipients)
                                                    } : { maxRecipients: Number(baseMaxRecipients) })
                                                })
                                            });
                                            
                                            const data = await res.json();
                                            if (res.ok) {
                                                alert(data.sent>0 ? `✅ ${data.message}` : `Nenhum envio confirmado. ${data.message||''}`);
                                                setShowBroadcastModal(false);
                                                setBroadcastTemplate('');
                                                setBroadcastSelectedProduct('');
                                                setReactivationPreview(null);
                                                setBasePreview(null);
                                            } else {
                                                alert('Erro ao disparar: ' + (data.error || 'Falha na API da Meta'));
                                            }
                                        } catch (error) {
                                            alert("Erro de conexão ao tentar realizar o disparo.");
                                        } finally {
                                            setIsBroadcasting(false);
                                        }
                                    }}
                                    className={`w-full text-white py-4 rounded-xl font-bold uppercase tracking-widest text-xs shadow-md transition-all flex items-center justify-center gap-2 mt-4 ${
                                        marketingReady && (broadcastAudienceMode === 'reactivation' ? reactivationPreview : basePreview?.sendableNow > 0)
                                            ? 'bg-blue-600 hover:bg-blue-700 active:scale-95'
                                            : 'bg-gray-300 cursor-not-allowed'
                                    }`}
                                >
                                    {isBroadcasting ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
                                    {isBroadcasting
                                        ? 'Enviando campanha...'
                                        : broadcastAudienceMode === 'reactivation'
                                            ? 'Enviar Reativação'
                                            : 'Iniciar Disparo em Massa'}
                                </button>
                                {broadcastAudienceMode === 'all' && (
                                    <div className="mt-3 space-y-2">
                                        <button type="button" onClick={handleBroadcastAllAuthorized}
                                            disabled={isBroadcasting || !marketingValuesReady || !basePreview?.sendableNow}
                                            className="w-full bg-emerald-700 text-white py-4 rounded-xl font-bold disabled:opacity-50">
                                            {isBroadcasting ? 'Processando campanha...' : 'Enviar para TODOS os autorizados'}
                                        </button>
                                        <p className="text-xs text-slate-600">O botão acima é para testes em grupos pequenos. Esta opção percorre automaticamente toda a base com autorização registrada, respeitando a cota diária e os limites da Meta. Limites da Meta continuam válidos.</p>
                                        {broadcastAllProgress && (
                                            <p role="status" className="text-xs rounded-xl p-3 border border-blue-200 bg-white">
                                                <b>{broadcastAllProgress.running ? 'Campanha em andamento' : broadcastAllProgress.error ? 'Campanha interrompida' : broadcastAllProgress.finished ? 'Campanha concluída' : 'Campanha pausada para continuar'}</b>
                                                <span className="block">Aceitas pela Meta: {broadcastAllProgress.sent} · Falhas: {broadcastAllProgress.failed} · Ignoradas: {broadcastAllProgress.skipped} · Grupos: {broadcastAllProgress.batches}</span>
                                                {broadcastAllProgress.error && <span className="block text-red-700">{broadcastAllProgress.error}</span>}
                                                <span className="block">Aceite da API não garante entrega.</span>
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </AnimatePresence>

                {/* MODAL DE RESULTADOS TESTE A/B */}
                <AnimatePresence>
                    {showABTestModal && (
                        <div className="absolute inset-0 bg-white z-40 flex flex-col animate-in slide-in-from-bottom-full">
                            <div className="h-16 bg-purple-600 text-white flex items-center px-4 shrink-0 shadow-md gap-4">
                                <button onClick={() => setShowABTestModal(false)} className="hover:bg-white/20 p-2 rounded-full transition-colors">
                                    <ArrowLeft size={20} />
                                </button>
                                <h2 className="text-lg font-bold">Laboratório de Retenção (IA)</h2>
                            </div>
                            
                            <div className="p-6 flex flex-col gap-4 overflow-y-auto custom-scrollbar bg-slate-50">
                                <div className="bg-purple-50 border border-purple-200 p-4 rounded-xl flex gap-3 items-start shadow-sm">
                                    <div className="text-purple-500 mt-0.5"><Trophy size={20} /></div>
                                    <p className="text-[12px] text-purple-800 leading-relaxed font-medium">
                                        O robô dispara mensagens automáticas para reter seus clientes. Nossa IA está testando <strong>3 abordagens diferentes</strong> ao mesmo tempo. Acompanhe abaixo qual texto converte mais recompras (Últimos 30 dias).
                                    </p>
                                </div>

                                {isLoadingMetrics ? (
                                    <div className="flex flex-col items-center justify-center p-10 text-purple-500">
                                        <Loader2 size={32} className="animate-spin mb-2" />
                                        <p className="text-xs font-bold uppercase tracking-widest">Calculando Algoritmo...</p>
                                    </div>
                                ) : (
                                    ['A', 'B', 'C'].map((variant) => {
                                        const focus = variant === 'A' ? 'Cashback Agressivo' : variant === 'B' ? 'Status VIP' : 'Indique e Ganhe';
                                        const sent = abMetrics[variant].sent;
                                        const converted = abMetrics[variant].converted;
                                        const conversionRate = sent > 0 ? ((converted / sent) * 100).toFixed(1) : 0;
                                        
                                        const maxConv = Math.max(...['A','B','C'].map(v => (abMetrics[v].sent > 0 ? (abMetrics[v].converted / abMetrics[v].sent) : 0)));
                                        const isWinner = maxConv > 0 && conversionRate == (maxConv * 100).toFixed(1);

                                        return (
                                            <div key={variant} className={`p-4 rounded-xl border ${isWinner ? 'bg-green-50 border-green-400 shadow-md relative' : 'bg-white border-slate-200'}`}>
                                                {isWinner && <span className="absolute -top-3 -right-2 bg-green-500 text-white text-[10px] font-black px-2 py-1 rounded-full flex items-center gap-1 shadow-sm"><Trophy size={12}/> VENCEDOR (IA)</span>}
                                                
                                                <h3 className="font-black text-slate-800 flex items-center gap-2">
                                                    Variante {variant} <span className="text-[10px] font-bold text-slate-400 uppercase">({focus})</span>
                                                </h3>
                                                
                                                <div className="flex items-end justify-between mt-4">
                                                    <div className="flex gap-4">
                                                        <div>
                                                            <p className="text-[10px] uppercase text-slate-500 font-bold">Enviados (30d)</p>
                                                            <p className="font-black text-xl text-slate-700">{sent}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-[10px] uppercase text-slate-500 font-bold">Compraram de Novo</p>
                                                            <p className="font-black text-xl text-slate-700">{converted}</p>
                                                        </div>
                                                    </div>
                                                    <div className="text-right">
                                                        <p className="text-[10px] uppercase text-slate-500 font-bold">Tx. de Conversão</p>
                                                        <p className={`font-black text-3xl ${isWinner ? 'text-green-600' : 'text-slate-700'}`}>{conversionRate}%</p>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>
                    )}
                </AnimatePresence>

                {/* Abas de Filtro de Lidos/Não Lidos */}
                <div className="flex bg-white border-b border-gray-200 shrink-0">
                    <button 
                        onClick={() => setFilterUnread(false)}
                        className={`flex-1 py-3 text-[10px] font-black uppercase tracking-widest transition-colors border-b-2 ${!filterUnread ? 'text-[#008069] border-[#008069]' : 'text-gray-500 border-transparent hover:bg-gray-50'}`}
                    >
                        Todas as Conversas
                    </button>
                    <button 
                        onClick={() => setFilterUnread(true)}
                        className={`flex-1 py-3 text-[10px] font-black uppercase tracking-widest transition-colors border-b-2 flex items-center justify-center gap-2 ${filterUnread ? 'text-[#008069] border-[#008069]' : 'text-gray-500 border-transparent hover:bg-gray-50'}`}
                    >
                        Não Lidos
                        {Object.values(chats).filter(c => c.unreadCount > 0).length > 0 && (
                            <span className="bg-[#25d366] text-white text-[9px] px-1.5 py-0.5 rounded-full shadow-sm animate-pulse">
                                {Object.values(chats).filter(c => c.unreadCount > 0).length}
                            </span>
                        )}
                    </button>
                </div>

                {/* Lista de Chats */}
                <div className="flex-1 overflow-y-auto bg-white custom-scrollbar">
                    {chatLoading ? <p role="status" className="p-6 text-center text-sm text-gray-500">Carregando conversas...</p> : chatLoadError ? <div role="alert" className="p-4 text-center text-sm text-red-700"><p>{chatLoadError}</p><button type="button" onClick={() => setChatRetry(n => n + 1)} className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-slate-800 font-bold">Tentar novamente</button></div> : chatList.length === 0 && <p className="p-6 text-center text-sm text-gray-500">Nenhuma mensagem ainda.</p>}
                    {chatList.map((chat) => {
                        const lastMsg = chat.msgs[chat.msgs.length - 1];
                        const dateObj = lastMsg?.receivedAt?.toDate ? lastMsg.receivedAt.toDate() : new Date(lastMsg?.receivedAt?.seconds * 1000 || Date.now());
                        const timeString = formatMessageTime(dateObj); 
                        
                        // NOVO: Detecta se é um pedido de transbordo não lido
                        const handoffTriggerText = store?.settings?.integrations?.whatsapp?.botOption2 || "Falar com Humano";
                        const isHandoffAlert = chatSessions[chat.phone]?.handoffPending === true ||
                            (chat.unreadCount > 0 && lastMsg?.text && String(lastMsg.text).toLowerCase().includes(handoffTriggerText.toLowerCase()));
                        
                        return (
                            <div 
                                key={chat.phone} 
                                onClick={() => handleOpenChat(chat.phone)}
                                className={`flex items-center gap-3 px-3 py-3 border-b border-gray-100 cursor-pointer hover:bg-[#f5f6f6] transition-colors ${activeChat === chat.phone ? 'bg-[#f0f2f5]' : ''} ${isHandoffAlert ? 'bg-red-50 hover:bg-red-100' : ''}`}
                            >
                                <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 overflow-hidden shadow-sm border border-slate-200 ${isHandoffAlert ? 'ring-2 ring-red-500 animate-pulse' : ''}`}>
                                    <img src={getAvatar(chat.phone, chat.pushName)} alt="Avatar" className="w-full h-full object-cover" />
                                </div>
                                <div className="flex-1 min-w-0 flex flex-col justify-center">
                                    <div className="flex justify-between items-center mb-1">
                                        <span className={`font-semibold text-sm truncate ${isHandoffAlert ? 'text-red-700' : 'text-gray-800'}`}>
                                            {getDisplayName(chat.phone)}
                                        </span>
                                        <span className={`text-[11px] ${isHandoffAlert ? 'text-red-600 font-black animate-pulse' : chat.unreadCount > 0 ? 'text-[#25d366] font-bold' : 'text-gray-400'}`}>
                                            {timeString}
                                        </span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className={`text-sm truncate pr-2 ${isHandoffAlert ? 'text-red-600 font-bold' : 'text-gray-500'}`}>
                                            {lastMsg?.direction === 'outbound'
                                                ? ((lastMsg?.respondedAt || lastMsg?.responseStatus === 'responded')
                                                    ? '↩ '
                                                    : ['delivered', 'read'].includes(lastMsg?.deliveryStatus) ? '✓✓ ' : '✓ ')
                                                : ''}
                                            {lastMsg?.text 
                                                ? (isHandoffAlert ? `🚨 ${lastMsg.text}` : lastMsg.text.replace(/(https?:\/\/[^\s]+cloudinary\.com[^\s]*)/i, '📷 Imagem'))
                                                : (lastMsg?.mediaType === 'image' || lastMsg?.mediaUrl?.includes('cloudinary') ? '📷 Imagem' : lastMsg?.mediaType === 'audio' ? '🎤 Áudio' : '')}
                                        </span>
                                        {chat.unreadCount > 0 && (
                                            <span className={`${isHandoffAlert ? 'bg-red-500 animate-bounce' : 'bg-[#25d366]'} text-white text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0`}>
                                                {chat.unreadCount}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

           {/* Main: Área de Mensagens */}
            <div className="flex-1 flex flex-col relative bg-[#efeae2]">
                {/* Background Pattern WhatsApp (SVG Nativo para não dar erro 404) */}
                <div className="absolute inset-0 z-0 opacity-[0.06] pointer-events-none" style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%23000000\' fill-opacity=\'1\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")', backgroundSize: '120px' }}></div>

                {activeChat ? (
                    <div className="flex flex-1 overflow-hidden w-full h-full z-10 relative">
                        {/* COLUNA DO CHAT */}
                        <div className="flex-1 min-w-0 flex flex-col relative bg-[#efeae2]">
                           {/* Header do Chat */}
                            <div className="h-16 px-4 bg-[#f0f2f5] border-b border-gray-200 flex justify-between items-center z-10 shrink-0 w-full overflow-hidden">
                                <div 
                                    className="flex items-center gap-3 cursor-pointer hover:bg-gray-200 p-2 rounded-xl transition-colors truncate"
                                    onClick={() => {
                                        setContactForm({
                                            name: getDisplayName(activeChat) !== `+${activeChat}` ? getDisplayName(activeChat) : '',
                                            email: customersData[activeChat]?.email || '',
                                            notes: customersData[activeChat]?.notes || ''
                                        });
                                        setShowMiniPdv(false); // Fecha o PDV se abrir o CRM
                                        setShowContactInfo(!showContactInfo);
                                    }}
                                    title="Ver dados do contato"
                                >
                                    <div className="w-10 h-10 rounded-full bg-gray-300 flex items-center justify-center text-white shadow-sm shrink-0 overflow-hidden border border-slate-300">
                                        <img src={getAvatar(activeChat, chats[activeChat]?.pushName)} alt="Avatar" className="w-full h-full object-cover" />
                                    </div>
                                    <div className="flex flex-col truncate">
                                        <span className="font-semibold text-gray-800 text-sm truncate">
                                            {getDisplayName(activeChat)}
                                        </span>
                                        <span className="text-xs text-gray-500 cursor-pointer flex items-center gap-1 hover:text-blue-500">
                                            {`+${activeChat}`} <Info size={12} className="shrink-0"/>
                                        </span>
                                    </div>
                                </div>
                            
                          <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
                                {/* LÓGICA DE ASSUMIR ATENDIMENTO */}
                                {(() => {
                                    const session = chatSessions[activeChat] || {};
                                    const isAssigned = !!session.assignedTo;
                                    const isAssignedToMe = session.assignedTo === auth.currentUser?.email;

                                    if (isAssigned && !isAssignedToMe) {
                                        return (
                                            <button
                                                onClick={handleTakeOverChat}
                                                className="bg-orange-100 hover:bg-orange-200 text-orange-700 border border-orange-200 px-2 py-1.5 md:px-3 md:py-2 rounded-lg text-[10px] font-black uppercase tracking-wide flex items-center gap-1 transition-all"
                                                title={`Em atendimento por ${session.assignedName || 'outro atendente'}. Clique para assumir.`}
                                            >
                                                🔒 <span className="hidden sm:inline">{session.assignedName || 'Ocupado'}</span>
                                            </button>
                                        );
                                    }

                                    if (isAssignedToMe) {
                                        return (
                                            <button 
                                                onClick={async () => {
                                                    await setDoc(doc(db, 'whatsapp_sessions', `${storeId}_${activeChat}`), { assignedTo: null, assignedName: null }, { merge: true });
                                                }}
                                                className="bg-emerald-100 hover:bg-emerald-200 text-emerald-700 border border-emerald-200 px-2 py-1.5 md:px-3 md:py-2 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all shadow-sm flex items-center gap-1"
                                                title="Liberar para outros atendentes"
                                            >
                                                ✅ <span className="hidden xl:inline">Meu Chat (Sair)</span>
                                            </button>
                                        );
                                    }

                                    return (
                                        <button 
                                            onClick={handleTakeOverChat}
                                            className="bg-blue-600 hover:bg-blue-700 text-white px-2 py-1.5 md:px-3 md:py-2 rounded-lg text-[10px] font-black uppercase tracking-wide transition-all shadow-sm flex items-center gap-1 active:scale-95"
                                        >
                                            🙋‍♂️ <span className="hidden xl:inline">Assumir Chat</span>
                                        </button>
                                    );
                                })()}

                                {/* BOTÃO DE BACKUP DA CONVERSA */}
                                <button 
                                    onClick={handleExportChat}
                                    className="border p-1.5 md:px-3 md:py-2 rounded-lg text-[10px] md:text-xs font-bold uppercase tracking-wide transition-all shadow-sm flex items-center gap-1 bg-white text-slate-600 border-gray-200 hover:bg-slate-100 hover:text-slate-800"
                                    title="Baixar Histórico da Conversa (.txt)"
                                >
                                    <DownloadCloud size={16} /> <span className="hidden xl:inline">Backup</span>
                                </button>

                                {/* Compartilhamento rápido de itens do catálogo oficial da loja */}
                                <button
                                    type="button"
                                    onClick={openProductPicker}
                                    disabled={sendingProducts || blockedContacts.includes(activeChat) ||
                                        (chatSessions[activeChat]?.assignedTo && chatSessions[activeChat]?.assignedTo !== auth.currentUser?.email)}
                                    className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-[10px] font-black uppercase tracking-wide text-[#008069] shadow-sm hover:bg-emerald-100 disabled:opacity-50 md:px-3 md:py-2"
                                    title="Buscar produto e enviar foto, preço e link ao cliente"
                                >
                                    <Package size={16} /> <span className="hidden 2xl:inline">Buscar Produto</span>
                                </button>

                                {/* GATILHO DO MINI PDV (IMPORTANTE - MANTÉM TEXTO) */}
                                <button 
                                    onClick={() => {
                                        setShowContactInfo(false); 
                                        setShowMiniPdv(!showMiniPdv);
                                    }}
                                    className={`border p-1.5 md:px-3 md:py-2 rounded-lg text-[10px] md:text-xs font-black uppercase tracking-wide transition-all shadow-sm flex items-center gap-2 ${showMiniPdv ? 'bg-blue-700 text-white border-blue-700' : 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600'}`}
                                    title="Lançar Pedido Rápido"
                                >
                                    <ShoppingCart size={16} /> <span className="hidden md:inline">Lançar Pedido</span>
                                </button>
                                
                                {/* BOTÃO DE BLOQUEIO DE CONTATO */}
                                <button 
                                    onClick={handleToggleBlockContact}
                                    className={`border p-1.5 md:px-3 md:py-2 rounded-lg text-[10px] md:text-xs font-bold uppercase tracking-wide transition-all shadow-sm flex items-center gap-1 ${blockedContacts.includes(activeChat) ? 'bg-slate-800 text-white border-slate-900 hover:bg-slate-700' : 'bg-white text-slate-500 border-gray-200 hover:bg-slate-100 hover:text-slate-800'}`}
                                    title={blockedContacts.includes(activeChat) ? "Desbloquear Contato" : "Bloquear Contato"}
                                >
                                    <Ban size={16} /> <span className="hidden 2xl:inline">{blockedContacts.includes(activeChat) ? 'Desbloquear' : 'Bloquear'}</span>
                                </button>

                                {/* BOTÃO DE APAGAR CONVERSA */}
                                <button 
                                    onClick={handleDeleteEntireChat}
                                    className="bg-white hover:bg-red-50 text-red-500 border border-gray-200 hover:border-red-500 p-1.5 md:px-3 md:py-2 rounded-lg text-[10px] md:text-xs font-bold uppercase tracking-wide transition-all shadow-sm flex items-center gap-1"
                                    title="Apagar Conversa Inteira"
                                >
                                    <Trash2 size={16} /> <span className="hidden 2xl:inline">Apagar</span>
                                </button>

                                {/* BOTÃO DE REATIVAR BOT */}
                                <button 
                                    onClick={handleEndSession}
                                    className="bg-white hover:bg-green-50 text-[#008069] border border-gray-200 hover:border-[#008069] p-1.5 md:px-3 md:py-2 rounded-lg text-[10px] md:text-xs font-bold uppercase tracking-wide transition-all shadow-sm flex items-center gap-1"
                                    title="Reativar Atendimento Automático (Robô)"
                                >
                                    🤖 <span className="hidden xl:inline">Reativar Bot</span>
                                </button>
                            </div>
                        </div>
                        
                        {/* Histórico */}
                        <div className="flex-1 overflow-y-auto p-6 space-y-2 flex flex-col z-10 custom-scrollbar">
                            {/* Mensagem de Criptografia padrão WA */}
                            <div className="mx-auto bg-[#ffeecd] text-gray-600 text-[11px] px-4 py-1.5 rounded-lg shadow-sm mb-4">
                                🔒 As mensagens são protegidas com a criptografia de ponta a ponta da Velo.
                            </div>

                           {activeMessages.map((msg) => {
                                const isOutbound = msg.direction === 'outbound';
                                const msgDate = msg.receivedAt?.toDate ? msg.receivedAt.toDate() : new Date(msg.receivedAt?.seconds * 1000 || Date.now());
                                const timeStr = formatMessageTime(msgDate);
                                const deliveryState = msg.respondedAt || msg.responseStatus === 'responded'
                                    ? 'responded'
                                    : (msg.deliveryStatus || (msg.status === 'sent' ? 'sent' : null));
                                const deliveryLabel = {
                                    sent: 'Enviado',
                                    delivered: 'Entregue',
                                    read: 'Lido',
                                    failed: 'Falhou',
                                    responded: 'Respondido'
                                }[deliveryState] || '';
                                const deliveryTitle = msg.failureReason
                                    ? `${deliveryLabel}: ${msg.failureReason}`
                                    : deliveryLabel;

                                // --- DETECTOR INTELIGENTE DE IMAGENS ---
                                let displayMediaUrl = msg.mediaUrl;
                                let displayMediaType = msg.mediaType;
                                let displayText = msg.text || '';

                                // O WhatsApp usa *, _ e ~ para formatação. No painel interno
                                // mostramos o texto limpo para não exibir marcações literais.
                                if (displayText && isOutbound) {
                                    displayText = displayText
                                        .replace(/\*\((Opções enviadas ao cliente)\)\*/g, '$1:')
                                        .replace(/\*([^*\n]+)\*/g, '$1')
                                        .replace(/_([^_\n]+)_/g, '$1')
                                        .replace(/~([^~\n]+)~/g, '$1');
                                }

                                // Se não foi salvo como mídia oficial, mas tem um link do Cloudinary/Imagem no texto
                                if (!displayMediaUrl && displayText) {
                                    const urlRegex = /(https?:\/\/[^\s]+(?:jpg|jpeg|png|webp|gif|cloudinary\.com[^\s]*))/i;
                                    const match = displayText.match(urlRegex);
                                    if (match) {
                                        displayMediaUrl = match[0];
                                        displayMediaType = 'image';
                                        // Remove o link e marcações do texto para virar apenas a legenda
                                        displayText = displayText.replace(displayMediaUrl, '').replace('Imagem:', '').replace('📷', '').trim();
                                    }
                                }

                                // 🟢 NOVA OTIMIZAÇÃO: Comprime as imagens pesadas antes de mostrar na tela
                                if (displayMediaUrl && displayMediaUrl.includes('cloudinary.com') && displayMediaType === 'image') {
                                    displayMediaUrl = displayMediaUrl.replace('/upload/', '/upload/c_limit,w_400,q_auto:eco/');
                                }
                                
                                // NOVO: Flag para destacar a bolha específica
                                const handoffTriggerTextBubble = store?.settings?.integrations?.whatsapp?.botOption2 || "Falar com Humano";
                                const isThisHandoff = !isOutbound && displayText && String(displayText).toLowerCase().includes(handoffTriggerTextBubble.toLowerCase());
                                const isProductChoice = !isOutbound && msg.source === 'chat_product_selection';
                                // ---------------------------------------

                                return (
                                    <div key={msg.id} className={`group relative max-w-[75%] md:max-w-[65%] px-3 py-1.5 rounded-lg shadow-sm text-[14px] leading-relaxed flex flex-col ${isOutbound ? 'bg-[#d9fdd3] text-[#111b21] self-end rounded-tr-none' : isProductChoice ? 'bg-emerald-50 text-emerald-950 border-2 border-emerald-500 self-start rounded-tl-none shadow-md' : isThisHandoff ? 'bg-red-50 text-red-900 border-2 border-red-500 self-start rounded-tl-none shadow-md animate-pulse' : 'bg-white text-[#111b21] self-start rounded-tl-none'}`}>
                                        
                                        {/* Ações da Mensagem (Aparecem no Hover) */}
                                        <div className={`absolute top-1 ${isOutbound ? '-left-20' : '-right-20'} opacity-0 group-hover:opacity-100 flex items-center gap-1 z-20 transition-all`}>
                                            <button 
                                                onClick={() => handleDeleteMessage(msg.id)}
                                                className="p-1.5 bg-white rounded-full shadow-md text-gray-400 hover:text-red-500 transition-colors"
                                                title="Apagar Mensagem"
                                            >
                                                <Trash2 size={16}/>
                                            </button>
                                            <button 
                                                onClick={() => setReplyingTo(msg)}
                                                className="p-1.5 bg-white rounded-full shadow-md text-gray-400 hover:text-blue-500 transition-colors"
                                                title="Responder Mensagem"
                                            >
                                                <Reply size={16}/>
                                            </button>
                                        </div>

                                        {/* Renderizador de Mídia INTELIGENTE */}
                                        {displayMediaType === 'image' && displayMediaUrl && (
                                            <div className="mb-1 mt-1 rounded-lg overflow-hidden cursor-pointer bg-black/5" onClick={() => window.open(displayMediaUrl, '_blank')}>
                                                <img src={displayMediaUrl} className="max-w-62.5 max-h-62.5 w-auto h-auto object-cover rounded-md" alt="Anexo" />
                                            </div>
                                        )}
                                        
                                        {displayMediaType === 'audio' && displayMediaUrl && (
                                            <div className="mb-1 w-62.5 mt-1">
                                                <audio controls className="h-10 w-full">
                                                    <source src={displayMediaUrl} type="audio/mp3" />
                                                    <source src={displayMediaUrl} type="audio/ogg" />
                                                </audio>
                                            </div>
                                        )}

                                        {/* Renderizador de Documentos (PDF, Word, etc) */}
                                        {displayMediaType === 'document' && displayMediaUrl && (
                                            <div 
                                                className="mb-2 mt-1 p-3 rounded-xl cursor-pointer bg-white border border-slate-200 shadow-sm hover:bg-blue-50 hover:border-blue-300 transition-all flex items-center gap-3 w-55" 
                                                onClick={() => window.open(displayMediaUrl, '_blank')}
                                                title="Clique para abrir ou baixar o documento"
                                            >
                                                <div className="bg-blue-100 text-blue-600 p-2 rounded-full shrink-0">
                                                    <Paperclip size={20} />
                                                </div>
                                                <div className="flex flex-col overflow-hidden">
                                                    <span className="text-sm font-black text-slate-700 truncate">Documento Anexo</span>
                                                    <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-0.5">Toque para abrir</span>
                                                </div>
                                            </div>
                                        )}

                                        {/* Destaque de uma opção escolhida pelo cliente. */}
                                        {isProductChoice && <span className="text-[10px] font-black uppercase tracking-wide text-emerald-800">Escolha do cliente · {msg.selectedProduct?.quantity ? `${msg.selectedProduct.quantity} un.` : 'quantidade pendente'} · atendimento pendente</span>}
                                        {/* Texto / Legenda */}
                                        {displayText && <span className="pr-12 whitespace-pre-wrap wrap-break-word break-all">{displayText}</span>}
                                        
                                        <div className={`text-[10px] text-gray-500 self-end ml-4 flex items-center gap-1 float-right ${(!displayText && displayMediaUrl) ? 'mt-1' : '-mt-1'}`}>
                                            {timeStr}
                                            {isOutbound && (
                                                <span
                                                    className={`flex items-center gap-0.5 ${deliveryState === 'failed' ? 'text-red-500' : deliveryState === 'read' || deliveryState === 'responded' ? 'text-[#53bdeb]' : 'text-gray-500'}`}
                                                    title={deliveryTitle || 'Enviado'}
                                                >
                                                    <CheckCheck size={14} className="ml-0.5" />
                                                    {deliveryLabel && <span className="hidden sm:inline">{deliveryLabel}</span>}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Bloco de Visualização da Resposta (Fica grudado em cima do input) */}
                        {replyingTo && (
                            <div className="bg-[#f0f2f5] px-4 pt-3 -mb-1 z-10 flex flex-col relative shrink-0">
                                <div className="bg-white border-l-4 border-[#00a884] p-3 rounded-t-xl flex justify-between items-start shadow-sm">
                                    <div className="flex flex-col flex-1 overflow-hidden pr-4">
                                        <span className="font-bold text-[#00a884] text-xs mb-0.5">Respondendo a {replyingTo.direction === 'outbound' ? 'você mesmo' : (chats[activeChat]?.pushName || 'Cliente')}</span>
                                        <span className="text-gray-600 text-sm line-clamp-1">{replyingTo.text}</span>
                                    </div>
                                    <button onClick={() => setReplyingTo(null)} className="text-gray-400 hover:text-red-500 transition-colors p-1">
                                        <X size={18} />
                                    </button>
                                </div>
                            </div>
                        )}

                       {/* Input de Resposta / Aviso de Bloqueio */}
                       {blockedContacts.includes(activeChat) ? (
                            <div className="px-4 py-4 bg-red-50 flex items-center justify-center gap-2 z-10 shrink-0 border-t border-red-100">
                                <Ban size={18} className="text-red-500" />
                                <span className="text-sm font-bold text-red-600 uppercase tracking-widest">
                                    Este contato está bloqueado.
                                </span>
                                <button onClick={handleToggleBlockContact} className="ml-2 text-xs font-black text-red-500 underline hover:text-red-700">
                                    Desbloquear
                                </button>
                            </div>
                        ) : chatSessions[activeChat]?.assignedTo && chatSessions[activeChat]?.assignedTo !== auth.currentUser?.email ? (
                            <div className="px-4 py-3 bg-orange-50 flex flex-col sm:flex-row items-center justify-center gap-2 z-10 shrink-0 border-t border-orange-100">
                                <span className="text-sm font-black text-orange-700 uppercase tracking-widest">
                                    🔒 Em atendimento por {chatSessions[activeChat].assignedName || 'outro atendente'}
                                </span>
                                <button
                                    onClick={handleTakeOverChat}
                                    className="bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wide shadow-sm transition-all"
                                >
                                    Assumir atendimento
                                </button>
                            </div>
                        ) : (
                            <div className={`px-4 py-3 bg-[#f0f2f5] flex items-center gap-3 z-10 shrink-0 ${replyingTo ? 'pt-0' : ''}`}>
                                
                                {/* Input Escondido para upload de arquivo */}
                                <input 
                                    type="file" 
                                    accept="image/*" 
                                    ref={fileInputRef} 
                                    onChange={handleFileSelect} 
                                    className="hidden" 
                                />  

                            {isRecording ? (
                                /* --- UI DE GRAVAÇÃO DE ÁUDIO --- */
                                <div className="flex-1 bg-white rounded-xl px-4 py-2 shadow-sm flex items-center justify-between">
                                    <div className="flex items-center gap-3 text-red-500">
                                        <div className="w-3 h-3 rounded-full bg-red-500 animate-pulse"></div>
                                        <span className="font-medium">
                                            Gravando... {Math.floor(recordingTime / 60)}:{(recordingTime % 60).toString().padStart(2, '0')}
                                        </span>
                                    </div>
                                    <button onClick={cancelRecording} className="text-gray-400 hover:text-red-500 font-bold text-sm uppercase">
                                        Cancelar
                                    </button>
                                </div>
                            ) : (
                                /* --- UI PADRÃO DE TEXTO --- */
                                <>
                                    <button
                                        onClick={() => fileInputRef.current.click()}
                                        className="text-gray-500 hover:text-gray-700 p-2 rounded-full transition-colors"
                                        title="Anexar imagem"
                                        disabled={loadingSend}
                                    >
                                        <Paperclip size={24} />
                                    </button>
                                    <button type="button" onClick={()=>openUtilityModel(activeChat)} disabled={loadingSend || !resolveWhatsAppChatRecipient(chats[activeChat]?.msgs)} className="shrink-0 rounded-full bg-blue-50 text-blue-700 px-2.5 py-2 text-xs font-bold disabled:opacity-50" title="Enviar modelo oficial de utilidade">Modelos</button>
                                    <button
                                        type="button"
                                        onClick={openProductPicker}
                                        disabled={loadingSend}
                                        className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#dcf8e9] text-[#087d62] px-2.5 py-2 font-bold text-xs hover:bg-[#c5efd8] disabled:opacity-50"
                                        title="Buscar produtos no catálogo e enviar ao cliente"
                                    >
                                        <Package size={20} />
                                        <span className="hidden xl:inline">Produtos</span>
                                    </button>
                                    
                                    <div className="flex-1 bg-white rounded-xl px-4 py-2 shadow-sm flex items-center">
                                        <input 
                                            type="text"
                                            value={replyText}
                                            onChange={(e) => setReplyText(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && handleSendReply()}
                                            placeholder="Mensagem"
                                            className="w-full bg-transparent border-none outline-none text-sm text-gray-800"
                                            disabled={loadingSend}
                                        />
                                    </div>
                                </>
                            )}

                            {/* Alterna entre Botões: Enviar Texto, Enviar Áudio ou Iniciar Áudio */}
                            {loadingSend ? (
                                <div className="p-2.5 text-gray-400 animate-pulse"><Send size={20}/></div>
                            ) : replyText.trim() ? (
                                <button 
                                    onClick={handleSendReply}
                                    className="text-white bg-[#00a884] p-2.5 rounded-full hover:bg-[#008f6f] transition-colors shadow-sm"
                                >
                                    <Send size={20} className="ml-1" />
                                </button>
                            ) : isRecording ? (
                                <button 
                                    onClick={stopRecordingAndSend}
                                    className="text-white bg-green-500 p-2.5 rounded-full hover:bg-green-600 transition-colors shadow-sm"
                                    title="Enviar Áudio"
                                >
                                    <Send size={20} className="ml-1" />
                                </button>
                            ) : (
                                <button 
                                    onClick={startRecording}
                                    className="text-gray-500 hover:text-gray-700 p-2 rounded-full transition-colors"
                                    title="Gravar Áudio"
                                >
                                    <Mic size={24} />
                               </button>
                            )}
                        </div>
                        )}
                        </div>

                        {/* --- COLUNA DE INFORMAÇÕES DO CONTATO (SIDEBAR DIREITA CRM) --- */}
                        {showContactInfo && (
                            <div className="absolute right-0 top-0 h-full z-40 w-full sm:w-[320px] bg-white border-l border-gray-200 flex flex-col shadow-[-15px_0_30px_-5px_rgba(0,0,0,0.1)] animate-in slide-in-from-right-8">
                                <div className="h-16 px-4 bg-[#f0f2f5] flex items-center gap-4 border-b border-gray-200 shrink-0">
                                    <button onClick={() => setShowContactInfo(false)} className="text-gray-500 hover:text-red-500 transition-colors bg-white p-1.5 rounded-full shadow-sm border border-gray-200">
                                        <X size={18} />
                                    </button>
                                    <span className="font-bold text-gray-700">Dados do Contato</span>
                                </div>
                                <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar bg-slate-50">
                                    <div className="flex flex-col items-center text-center">
                                        <div className="w-24 h-24 rounded-full bg-blue-100 flex items-center justify-center text-blue-500 mb-4 shadow-inner">
                                            <User size={48} />
                                        </div>
                                        <h3 className="font-black text-xl text-slate-800 leading-tight">{getDisplayName(activeChat)}</h3>
                                        <p className="text-sm font-bold text-slate-400 mt-1 flex items-center gap-1 justify-center">
                                            <Phone size={14}/> +{activeChat}
                                        </p>
                                    </div>

                                    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                                        <h4 className="text-xs font-black uppercase text-slate-400 tracking-widest flex items-center gap-2">
                                            <Edit3 size={14}/> Editar Perfil
                                        </h4>
                                        <div className="space-y-3">
                                            <div>
                                                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Nome / Apelido</label>
                                                <input 
                                                    type="text" 
                                                    placeholder="Nome do Cliente"
                                                    value={contactForm.name}
                                                    onChange={e => setContactForm({...contactForm, name: e.target.value})}
                                                    className="w-full p-3 bg-slate-50 rounded-xl border-none outline-none font-bold text-sm focus:ring-2 ring-blue-500"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">E-mail</label>
                                                <input 
                                                    type="email" 
                                                    placeholder="cliente@email.com"
                                                    value={contactForm.email}
                                                    onChange={e => setContactForm({...contactForm, email: e.target.value})}
                                                    className="w-full p-3 bg-slate-50 rounded-xl border-none outline-none font-bold text-sm focus:ring-2 ring-blue-500"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-bold text-slate-500 uppercase ml-1">Anotações Internas (Ex: Chato, Endereço)</label>
                                                <textarea 
                                                    rows="3"
                                                    placeholder="Preferências, endereço, observações..."
                                                    value={contactForm.notes}
                                                    onChange={e => setContactForm({...contactForm, notes: e.target.value})}
                                                    className="w-full p-3 bg-slate-50 rounded-xl border-none outline-none font-medium text-sm focus:ring-2 ring-blue-500"
                                                />
                                            </div>
                                        </div>
                                        <button 
                                            onClick={handleSaveCustomer}
                                            className="w-full bg-blue-600 text-white py-3 rounded-xl font-black uppercase tracking-widest text-xs shadow-md hover:bg-blue-700 transition-all active:scale-95 flex justify-center items-center gap-2 mt-2"
                                        >
                                            <Save size={16}/> Salvar Contato
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Catálogo rápido: envio manual de produtos ao WhatsApp oficial. */}
                        {showProductPicker && (
                            <div className="absolute inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-2 sm:p-4">
                                <div role="dialog" aria-modal="true" aria-label="Buscar produtos para compartilhar" className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
                                    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-[#f0f2f5] px-4 py-3">
                                        <div className="flex min-w-0 items-center gap-2">
                                            <Package size={21} className="shrink-0 text-[#008069]" />
                                            <div>
                                                <h3 className="text-sm font-black text-slate-800">Buscar produtos</h3>
                                                <p className="text-[11px] text-slate-500">Envie foto, nome, preço e link de compra para este cliente</p>
                                            </div>
                                        </div>
                                        <button type="button" onClick={closeProductPicker} disabled={sendingProducts} className="rounded-full p-2 hover:bg-slate-200 disabled:opacity-50" aria-label="Fechar catálogo">
                                            <X size={20} />
                                        </button>
                                    </div>
                                    <div className="shrink-0 space-y-2 px-4 py-3">
                                        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-[#00a884]">
                                            <Search size={18} className="text-slate-400" />
                                            <input
                                                type="search"
                                                autoFocus
                                                value={productSearchTerm}
                                                onChange={event => setProductSearchTerm(event.target.value)}
                                                disabled={sendingProducts}
                                                placeholder="Nome do produto ou categoria..."
                                                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                                                aria-label="Pesquisar produtos"
                                            />
                                        </div>
                                        <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                                            <span>{selectedProductIds.length} de {MAX_CHAT_PRODUCTS} selecionados</span>
                                            <button type="button" onClick={() => setSelectedProductIds([])} disabled={sendingProducts || selectedProductIds.length === 0} className="font-semibold text-[#008069] disabled:opacity-40">Limpar seleção</button>
                                        </div>
                                    </div>
                                    {catalogError && <p role="alert" className="px-3 py-2 text-xs text-red-700 bg-red-50">{catalogError}</p>}
                                        <div className="min-h-0 flex-1 overflow-y-auto border-y border-slate-100 bg-slate-50 px-3 py-2">
                                        {(() => {
                                            const available = products
                                                .filter(product => isChatCatalogProductVisible(product) && matchesChatProductSearch(product, productSearchTerm))
                                                .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'))
                                                .slice(0, 100);
                                            if (!available.length) return <p className="py-10 text-center text-sm text-slate-500">Nenhum produto encontrado no catálogo ativo.</p>;
                                            return (
                                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                    {available.map(product => {
                                                        const selected = selectedProductIds.includes(product.id);
                                                        const imageUrl = chatProductImageUrl(product);
                                                        const outOfStock = product.stock !== undefined && product.stock !== '' && Number(product.stock) <= 0;
                                                        const formattedPrice = formatChatProductPrice(product);
                                                        return (
                                                            <button
                                                                key={product.id}
                                                                type="button"
                                                                disabled={sendingProducts || (outOfStock && !selected) || (!selected && selectedProductIds.length >= MAX_CHAT_PRODUCTS)}
                                                                onClick={() => toggleProductSelection(product.id)}
                                                                aria-pressed={selected}
                                                                className={`flex items-center gap-3 rounded-xl border p-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-[#00a884] bg-emerald-50 ring-1 ring-[#00a884]' : 'border-slate-200 bg-white hover:border-emerald-300'}`}
                                                            >
                                                                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                                                                    {imageUrl ? <img src={imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon size={24} className="text-slate-300" />}
                                                                </div>
                                                                <div className="min-w-0 flex-1">
                                                                    <p className="line-clamp-2 text-xs font-bold text-slate-800">{product.name}</p>
                                                                    <p className="mt-1 text-xs font-black text-[#008069]">{formattedPrice}</p>
                                                                    {outOfStock && <p className="text-[10px] text-red-600">Sem estoque</p>}
                                                                    {!imageUrl && <p className="text-[10px] text-amber-700">Sem foto: enviaremos texto</p>}
                                                                </div>
                                                                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs font-black ${selected ? 'border-[#00a884] bg-[#00a884] text-white' : 'border-slate-300 text-transparent'}`}>
                                                                    {selected ? '✓' : '·'}
                                                                </span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            );
                                        })()}
                                    </div>
                                    <div className="shrink-0 space-y-2 bg-white px-4 py-3">
                                        {productShareError && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700">{productShareError}</p>}
                                        <p className="text-[11px] text-slate-500">Cada produto vai com foto ou texto e link de compra. O cliente toca em "Escolher produto", informa quantas unidades deseja e o vendedor vê produto, quantidade e subtotal neste chat. Nenhum pedido é criado automaticamente.</p>
                                        <button
                                            type="button"
                                            onClick={handleSendCatalogProducts}
                                            disabled={sendingProducts || selectedProductIds.length === 0}
                                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#008069] px-4 py-3 text-sm font-black text-white transition-colors hover:bg-[#006c59] disabled:cursor-not-allowed disabled:opacity-40"
                                        >
                                            {sendingProducts ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                                            {sendingProducts ? `Enviando ${productShareProgress} de ${selectedProductIds.length}...` : `Enviar ${selectedProductIds.length} produto(s) + botão de escolha`}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* --- NOVA COLUNA: MINI PDV (SIDEBAR DIREITA) --- */}
                        {showMiniPdv && (
                            <div className="absolute right-0 top-0 h-full z-40 w-full sm:w-95 md:w-105 bg-white border-l border-gray-200 flex flex-col shadow-[-15px_0_30px_-5px_rgba(0,0,0,0.1)] animate-in slide-in-from-right-8">
                                <div className="h-16 px-4 bg-[#f0f2f5] flex items-center justify-between border-b border-gray-200 shrink-0">
                                    <div className="flex items-center gap-2">
                                        <ShoppingCart size={20} className="text-blue-600" />
                                        <span className="font-black italic uppercase text-slate-800">Lançamento Rápido</span>
                                    </div>
                                    <button onClick={() => setShowMiniPdv(false)} className="text-gray-500 hover:text-red-500 transition-colors bg-white p-1.5 rounded-full shadow-sm border border-gray-200">
                                        <X size={18} />
                                    </button>
                                </div>
                                
                                {/* BUSCA RÁPIDA DE PRODUTOS */}
                                <div className="p-3 border-b border-slate-100 bg-white shrink-0">
                                    <div className="relative">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                                        <input 
                                            type="text" 
                                            value={miniPdvSearch}
                                            onChange={(e) => setMiniPdvSearch(e.target.value)}
                                            placeholder="Buscar produto por nome..." 
                                            className="w-full pl-9 pr-4 py-2 bg-[#f0f2f5] border-none rounded-xl text-sm font-bold outline-none focus:ring-2 ring-[#008069] transition-all text-slate-700"
                                        />
                                        {miniPdvSearch && (
                                            <button onClick={() => setMiniPdvSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"><X size={16}/></button>
                                        )}
                                    </div>
                                    
                                    {catalogError && <p role="alert" className="mt-2 text-xs text-red-700 font-semibold">{catalogError}</p>}
                                    {/* RESULTADO DA BUSCA (Aparece ao digitar) */}
                                    {miniPdvSearch && (
                                        <div className="mt-2 max-h-48 overflow-y-auto custom-scrollbar border border-slate-200 rounded-xl bg-slate-50 shadow-inner flex flex-col gap-1 p-1">
                                            {products.filter(p => isChatCatalogProductVisible(p) && matchesChatProductSearch(p, miniPdvSearch)).map(p => {
                                                const price = p.promotionalPrice > 0 ? p.promotionalPrice : p.price;
                                                const isOutOfStock = p.stock !== undefined && p.stock !== '' && Number(p.stock) <= 0;
                                                return (
                                                    <div 
                                                        key={p.id}
                                                        onClick={() => {
                                                            if (isOutOfStock) return;
                                                            const ex = miniPdvCart.find(it => it.id === p.id);
                                                            if (ex) {
                                                                setMiniPdvCart(miniPdvCart.map(it => it.id === p.id ? { ...it, quantity: it.quantity + 1 } : it));
                                                            } else {
                                                                setMiniPdvCart([...miniPdvCart, { ...p, quantity: 1, price: price }]);
                                                            }
                                                            setMiniPdvSearch(''); // Limpa busca após adicionar
                                                        }}
                                                        className={`flex justify-between items-center p-2 rounded-lg transition-all ${isOutOfStock ? 'opacity-50 cursor-not-allowed bg-slate-100' : 'cursor-pointer bg-white hover:bg-blue-50 border border-transparent hover:border-blue-200'}`}
                                                    >
                                                        <div className="flex flex-col truncate pr-2">
                                                            <span className="font-bold text-xs text-slate-700 truncate">{p.name}</span>
                                                            <span className="text-[10px] text-slate-400 font-bold">{isOutOfStock ? 'Esgotado' : `Estoque: ${p.stock || '∞'}`}</span>
                                                        </div>
                                                        <span className="font-black text-blue-600 text-sm whitespace-nowrap">R$ {Number(price).toFixed(2)}</span>
                                                    </div>
                                                );
                                            })}
                                            {products.filter(p => isChatCatalogProductVisible(p) && matchesChatProductSearch(p, miniPdvSearch)).length === 0 && (
                                                <p className="text-xs text-center text-slate-400 font-bold p-2">Nenhum produto encontrado.</p>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* CARRINHO DE COMPRAS */}
                                <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-50 p-3">
                                    <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-2 flex items-center justify-between">
                                        Itens Adicionados
                                        <span className="bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded-md">{miniPdvCart.reduce((a,b)=>a+b.quantity,0)}</span>
                                    </h4>

                                    {miniPdvCart.length === 0 ? (
                                        <div className="flex flex-col items-center justify-center h-full text-slate-300 gap-2 opacity-60">
                                            <Package size={48} />
                                            <p className="text-xs font-bold uppercase tracking-widest text-center">Carrinho Vazio<br/>Busque acima.</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            {miniPdvCart.map(item => (
                                                <div key={item.id} className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm flex flex-col gap-2">
                                                    <div className="flex justify-between items-start">
                                                        <span className="font-bold text-slate-700 text-xs leading-tight pr-2">{item.name}</span>
                                                        <span className="font-black text-blue-600 text-sm whitespace-nowrap">R$ {(item.price * item.quantity).toFixed(2)}</span>
                                                    </div>
                                                    <div className="flex justify-between items-center mt-1">
                                                        <div className="flex items-center gap-3 bg-[#f0f2f5] p-1 rounded-lg">
                                                            <button onClick={() => {
                                                                if (item.quantity <= 1) setMiniPdvCart(miniPdvCart.filter(i => i.id !== item.id));
                                                                else setMiniPdvCart(miniPdvCart.map(i => i.id === item.id ? { ...i, quantity: i.quantity - 1 } : i));
                                                            }} className="w-5 h-5 flex items-center justify-center bg-white rounded text-slate-600 hover:text-red-500 font-black text-xs shadow-sm">-</button>
                                                            
                                                            <span className="font-black text-slate-800 text-xs w-3 text-center">{item.quantity}</span>
                                                            
                                                            <button onClick={() => {
                                                                if (item.stock && item.quantity >= Number(item.stock)) return alert('Estoque máximo!');
                                                                setMiniPdvCart(miniPdvCart.map(i => i.id === item.id ? { ...i, quantity: i.quantity + 1 } : i));
                                                            }} className="w-5 h-5 flex items-center justify-center bg-white rounded text-slate-600 hover:text-blue-600 font-black text-xs shadow-sm">+</button>
                                                        </div>
                                                        <button onClick={() => setMiniPdvCart(miniPdvCart.filter(i => i.id !== item.id))} className="text-red-400 hover:text-red-600 p-1 bg-red-50 rounded-md transition-colors">
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {/* ÁREA DE PAGAMENTO E CHECKOUT */}
                                <div className="p-4 bg-white border-t border-slate-200 shrink-0 shadow-[0_-10px_15px_-3px_rgba(0,0,0,0.05)] flex flex-col gap-3">
                                    
                                    {/* CONTROLE DE ENTREGA / RETIRADA */}
                                    <div className="flex bg-slate-100 rounded-xl p-1">
                                        <button 
                                            onClick={() => setMiniPdvCustomer({ ...miniPdvCustomer, deliveryMethod: 'delivery' })}
                                            className={`flex-1 py-2 rounded-lg font-black text-[10px] uppercase tracking-widest transition-all ${miniPdvCustomer.deliveryMethod === 'delivery' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                                        >
                                            🛵 Delivery
                                        </button>
                                        <button 
                                            onClick={() => { setMiniPdvCustomer({ ...miniPdvCustomer, deliveryMethod: 'pickup', address: '' }); setMiniPdvShippingFee(0); }}
                                            className={`flex-1 py-2 rounded-lg font-black text-[10px] uppercase tracking-widest transition-all ${miniPdvCustomer.deliveryMethod === 'pickup' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                                        >
                                            🏪 Balcão
                                        </button>
                                    </div>

                                    {/* ENDEREÇO E CÁLCULO DE FRETE (SÓ MOSTRA NO DELIVERY) */}
                                    {miniPdvCustomer.deliveryMethod === 'delivery' && (
                                        <div className="flex gap-2">
                                            <div className="relative flex-1">
                                                <input 
                                                    type="text" 
                                                    placeholder="Endereço ou CEP" 
                                                    className="w-full p-3 pr-10 bg-slate-50 rounded-xl font-bold text-xs outline-none focus:ring-2 ring-blue-500 border border-slate-100" 
                                                    value={miniPdvCustomer.address || ''} 
                                                    onChange={e => setMiniPdvCustomer({ ...miniPdvCustomer, address: e.target.value })} 
                                                    onKeyDown={(e) => e.key === 'Enter' && handleMiniPdvCepSearch()}
                                                />
                                                <button 
                                                    onClick={handleMiniPdvCepSearch}
                                                    disabled={isCalculatingFreight}
                                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-blue-100 text-blue-600 rounded-lg hover:bg-blue-200 transition-colors disabled:opacity-50"
                                                    title="Calcular Distância"
                                                >
                                                    {isCalculatingFreight ? <Loader2 size={14} className="animate-spin" /> : <MapPin size={14} />}
                                                </button>
                                            </div>
                                            <input 
                                                type="number" 
                                                placeholder="Frete R$" 
                                                className="w-20 p-3 bg-green-50 rounded-xl font-black text-xs text-green-700 outline-none focus:ring-2 ring-green-500 text-center border border-green-100" 
                                                value={miniPdvShippingFee || ''} 
                                                onChange={e => setMiniPdvShippingFee(Number(e.target.value))} 
                                            />
                                        </div>
                                    )}

                                    {/* FORMAS DE PAGAMENTO */}
                                    <div className="flex gap-2">
                                        <select 
                                            className="flex-1 p-3 bg-blue-50 text-blue-800 rounded-xl font-black text-xs uppercase outline-none focus:ring-2 ring-blue-500 cursor-pointer border border-blue-100" 
                                            value={miniPdvCustomer.payment} 
                                            onChange={e => setMiniPdvCustomer({ ...miniPdvCustomer, payment: e.target.value, changeFor: e.target.value === 'dinheiro' ? miniPdvCustomer.changeFor : '' })}
                                        >
                                            <option value="pix">💠 PIX</option>
                                            <option value="cartao">💳 Cartão</option>
                                            <option value="dinheiro">💵 Dinheiro</option>
                                        </select>

                                        {miniPdvCustomer.payment === 'dinheiro' && (
                                            <input 
                                                type="number" 
                                                placeholder="Troco para?" 
                                                className="w-24 p-3 bg-green-50 text-green-800 rounded-xl font-black text-xs outline-none focus:ring-2 ring-green-500 text-center border border-green-100 placeholder:text-green-300" 
                                                value={miniPdvCustomer.changeFor || ''} 
                                                onChange={e => setMiniPdvCustomer({ ...miniPdvCustomer, changeFor: e.target.value })} 
                                            />
                                        )}
                                    </div>

                                    <div className="flex justify-between items-end border-t border-dashed border-slate-200 pt-3">
                                        <span className="text-xs font-black uppercase text-slate-500 tracking-widest">Total</span>
                                        <span className="text-3xl font-black italic text-slate-900 leading-none">
                                            R$ {(miniPdvCart.reduce((acc, i) => acc + (i.price * i.quantity), 0) + (miniPdvCustomer.deliveryMethod === 'delivery' ? Number(miniPdvShippingFee || 0) : 0)).toFixed(2)}
                                        </span>
                                    </div>

                                    <button 
                                        disabled={miniPdvCart.length === 0 || isSubmittingMiniPdv}
                                        onClick={handleLaunchMiniPdvOrder}
                                        className="w-full mt-2 bg-green-500 text-white py-4 rounded-xl font-black uppercase tracking-widest text-sm shadow-lg hover:bg-green-600 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-95"
                                    >
                                        {isSubmittingMiniPdv ? <Loader2 className="animate-spin" size={18} /> : <CheckCheck size={18} />}
                                        {isSubmittingMiniPdv ? 'Lançando...' : 'Finalizar e Enviar'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-center z-10 p-8">
                        <div className="w-64 mb-6 opacity-30">
                            <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="2" className="w-full h-full text-gray-500">
                                <circle cx="50" cy="50" r="40" strokeDasharray="5,5"/>
                                <path d="M30 50 l15 15 l30 -30"/>
                            </svg>
                        </div>
                        <h2 className="text-3xl font-light text-[#41525d] mb-4">Velo Web</h2>
                        <p className="text-sm text-[#8696a0] max-w-md leading-relaxed">
                            Envie e receba mensagens mais rápido diretamente do painel da sua loja.<br/>
                            O assistente virtual (Bot) intercepta mensagens novas, mas você pode assumir o controle clicando em qualquer cliente ao lado.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}