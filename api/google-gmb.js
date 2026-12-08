import admin from 'firebase-admin';
import {gmbRole,requireGmbSuperadmin,getGmbRecord,saveGmbRecord,gmbToken,listGmbLocations,beginGmbOAuth,normalizeGmbLocation} from '../server/gmbIsolation.js';
import { GoogleAuth } from 'google-auth-library';
import { fetchGeminiWithRetry } from '../lib/gemini.js';

// Inicializa o Firebase Admin (Singleton para evitar erros de múltiplas conexões)
if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').replace(/"/g, ''),
        }),
    });
}
const db = admin.firestore();

// All Google credentials and the authoritative binding are server-only.

// Handler Principal (Roteador da API)
export default async function handler(req, res) {
    // Configurações de CORS
    res.setHeader('Access-Control-Allow-Credentials', true);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') return res.status(200).end();

    // ========================================================================
    // 🛡️ BLINDAGEM A2: MINI-CATRACA DE AUTENTICAÇÃO (PROTEÇÃO GMB)
    // ========================================================================
    const authHeader = req.headers.authorization || req.headers.Authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        console.warn(`🚨 [SECURITY A2] Tentativa de usar Google GMB sem Token detectada.`);
        return res.status(401).json({ success: false, error: 'Acesso negado: Token ausente.' });
    }

    let user;
    try {
        const idToken = authHeader.split('Bearer ')[1];
        user = await admin.auth().verifyIdToken(idToken);
    } catch (err) {
        console.error(`🚨 [SECURITY A2] Token Inválido na Rota GMB:`, err.message);
        return res.status(401).json({ success: false, error: 'Acesso negado: Token inválido ou expirado.' });
    }
    // ========================================================================

    try {
        // Agrupa os parâmetros independentemente de ser GET ou POST
        const params = { ...req.query, ...req.body };
        const { action, storeId } = params;

        if (!storeId) {
            return res.status(400).json({ success: false, error: 'O parâmetro storeId é obrigatório.' });
        }

        const role = await gmbRole(db,user,storeId);
        res.setHeader('Cache-Control','private, no-store');

        if (['listLocations','selectLocation','disconnect'].includes(action)) requireGmbSuperadmin(role);
        if (action === 'beginOAuth') {
            if(req.method!=='POST')return res.status(405).end();
            return res.status(200).json({success:true,url:await beginGmbOAuth(db,user,storeId)});
        }
        const record=await getGmbRecord(db,storeId,role);
        const active=record.active;
        if(action==='checkStatus')return res.status(200).json({authorized:Boolean(active||record.pending),connected:Boolean(active?.locationId),locationTitle:active?.locationTitle||null,canManageLocations:role==='superadmin',pendingApproval:Boolean(record.pending||record.legacy)});
        if(action==='disconnect'){
            if(req.method!=='POST')return res.status(405).end();
            await saveGmbRecord(db,storeId,{active:null,pending:null});
            return res.status(200).json({success:true});
        }
        if(action==='listLocations'||action==='selectLocation'){
            const source=record.pending||active;
            const locations=await listGmbLocations(await gmbToken(source));
            if(action==='listLocations'){
                if(req.method!=='GET')return res.status(405).end();
                return res.status(200).json({success:true,locations});
            }
            if(req.method!=='POST')return res.status(405).end();
            const selected=locations.find(x=>x.accountId===String(params.accountId)&&x.locationId===String(params.locationId));
            if(!selected)return res.status(400).json({success:false,error:'Estabelecimento indisponível.'});
            await saveGmbRecord(db,storeId,{active:{...source,accountId:selected.accountId,locationId:selected.locationId,locationTitle:selected.title},pending:null});
            return res.status(200).json({success:true,location:selected});
        }
        const cleanLocationId=normalizeGmbLocation(active?.locationId);
        if(!cleanLocationId||!/^\d+$/.test(String(active?.accountId||'')))return res.status(409).json({success:false,error:'Vínculo Google pendente de validação pela Velo.'});
        const accessToken=await gmbToken(active);
        const locationName='locations/'+cleanLocationId;
        const accountLocationName='accounts/'+active.accountId+'/locations/'+cleanLocationId;

        // ==========================================
        // ESCOPOS DA INTEGRAÇÃO
        // ==========================================

        // 2. PERFIL: Buscar Dados do Local
        if (action === 'getProfile') {
            // 🚀 CORREÇÃO API V1: Troca de 'primaryPhone' por 'phoneNumbers' no readMask
            const apiRes = await fetch(`https://mybusinessbusinessinformation.googleapis.com/v1/${locationName}?readMask=title,profile,phoneNumbers`, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
            });
            const data = await apiRes.json();
            if (!apiRes.ok) throw new Error(data.error?.message || "Erro na API GMB.");
            
            // 🚀 MÁGICA: Mapeia o resultado para o frontend continuar lendo igualzinho sem quebrar
            const formattedProfile = {
                title: data.title || '',
                profile: { description: data.profile?.description || '' },
                primaryPhone: data.phoneNumbers?.primaryPhone || ''
            };

            return res.status(200).json({ success: true, profile: formattedProfile });
        }

        // 3. PERFIL: Atualizar Dados (PATCH)
        if (action === 'updateBusinessInfo') {
            const { title, description, phone } = params;
            const updatePayload = {};
            const updateMask = [];

            if (title) { updatePayload.title = title; updateMask.push('title'); }
            if (description) { updatePayload.profile = { description }; updateMask.push('profile.description'); }
            if (phone) { 
                // 🚀 CORREÇÃO API V1: Formato novo de telefone exigido pelo Google
                updatePayload.phoneNumbers = { primaryPhone: phone }; 
                updateMask.push('phoneNumbers'); 
            }

            const apiRes = await fetch(`https://mybusinessbusinessinformation.googleapis.com/v1/${locationName}?updateMask=${updateMask.join(',')}`, {
                method: 'PATCH',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(updatePayload)
            });
            const data = await apiRes.json();
            if (!apiRes.ok) throw new Error(data.error?.message || "Falha ao atualizar perfil no Google.");
            return res.status(200).json({ success: true, profile: data });
        }

        // 4. FEED: Criar Postagem no Google
        if (action === 'createGooglePost') {
            const { summary, imageUrl, topicType, startDate, endDate, productUrl } = params;
            if (!summary) throw new Error("O texto da postagem é obrigatório.");

            const postPayload = { 
                languageCode: "pt-BR", 
                topicType: topicType || "STANDARD", 
                summary: summary 
            };
            
            if (imageUrl) {
                // encodeURI resolve o DeprecationWarning url.parse do Node para URLs do Cloudinary contendo espaços
                postPayload.media = [{ mediaFormat: "PHOTO", sourceUrl: encodeURI(imageUrl) }];
            }

            // Se o produto estiver vinculado, cria um Botão (Call To Action) na postagem
            if (productUrl) {
                postPayload.callToAction = {
                    actionType: "ORDER", // No Google em PT-BR isso vira "Fazer pedido"
                    url: productUrl
                };
            }

            // O Google exige objeto 'event' e 'schedule' se o post for uma oferta ou evento
            if (topicType === 'OFFER' || topicType === 'EVENT') {
                if (!startDate || !endDate) {
                    throw new Error("Data de Início e Término são obrigatórias para Ofertas e Eventos.");
                }
                
                // Quebra a string "YYYY-MM-DD" localmente para evitar shift de Fuso Horário do objeto Date nativo
                const startYear = parseInt(startDate.split('-')[0]);
                const startMonth = parseInt(startDate.split('-')[1]);
                const startDay = parseInt(startDate.split('-')[2]);
                
                const endYear = parseInt(endDate.split('-')[0]);
                const endMonth = parseInt(endDate.split('-')[1]);
                const endDay = parseInt(endDate.split('-')[2]);

                postPayload.event = {
                    title: topicType === 'EVENT' ? 'Evento Especial' : 'Oferta Especial',
                    schedule: {
                        startDate: { year: startYear, month: startMonth, day: startDay },
                        endDate: { year: endYear, month: endMonth, day: endDay }
                    }
                };
            }

            const apiRes = await fetch(`https://mybusiness.googleapis.com/v4/${accountLocationName}/localPosts`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(postPayload)
            });
            const data = await apiRes.json();
            if (!apiRes.ok) throw new Error(data.error?.message || "Falha ao publicar postagem no Google.");
            return res.status(200).json({ success: true, post: data });
        }

        // 5. AVALIAÇÕES: Buscar (GET)
        if (action === 'getReviews') {
            const apiRes = await fetch(`https://mybusiness.googleapis.com/v4/${accountLocationName}/reviews`, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
            });
            const data = await apiRes.json();
            if (!apiRes.ok) throw new Error(data.error?.message || "Falha ao listar avaliações do Google.");
            return res.status(200).json({ success: true, reviews: data });
        }

        // 6. AVALIAÇÕES: Responder (PUT)
        if (action === 'handleReviews') {
            const { reviewId, replyText } = params;
            if(typeof reviewId!=='string'||!/^[A-Za-z0-9_-]+$/.test(reviewId))return res.status(400).json({success:false,error:'Avaliação inválida.'});
            const apiRes = await fetch(`https://mybusiness.googleapis.com/v4/${accountLocationName}/reviews/${reviewId}/reply`, {
                method: 'PUT',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ comment: replyText })
            });
            const data = await apiRes.json();
            if (!apiRes.ok) throw new Error(data.error?.message || "Falha ao enviar resposta para o Google.");
            return res.status(200).json({ success: true, reply: data });
        }

        // 7. MÍDIAS: Buscar Fotos (GET)
        if (action === 'getMedia') {
            const apiRes = await fetch(`https://mybusiness.googleapis.com/v4/${accountLocationName}/media`, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
            });
            const data = await apiRes.json();
            if (!apiRes.ok) throw new Error(data.error?.message || "Falha ao buscar mídias do Google.");
            return res.status(200).json({ success: true, media: data });
        }

        // 8. MÍDIAS: Fazer Upload (POST)
        if (action === 'uploadGoogleMedia') {
            const { mediaUrl, category } = params; 
            const apiRes = await fetch(`https://mybusiness.googleapis.com/v4/${accountLocationName}/media`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    mediaFormat: "PHOTO", 
                    locationAssociation: { category: category }, 
                    sourceUrl: encodeURI(mediaUrl) 
                })
            });
            const data = await apiRes.json();
            if (!apiRes.ok) throw new Error(data.error?.message || "Falha ao enviar imagem para o Google.");
            return res.status(200).json({ success: true, media: data });
        }

        // 9. CARDÁPIO: Sincronização NATIVA (PriceLists / Menu) e Posts
        if (action === 'syncVeloProducts') {
            const productsSnap = await db.collection('products')
                .where('storeId', '==', storeId)
                .where('isActive', '==', true)
                .get();
                
            if (productsSnap.empty) throw new Error("Nenhum produto ativo encontrado para sincronizar.");

            // Pegamos o ID do doc para compor o ID do produto no Google
            const products = productsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            let menuInjected = false;
            let menuError = null;
            
            // --- PARTE A: CARDÁPIO NATIVO DO GOOGLE BUSINESS PROFILE (FoodMenus) ---
            // A API oficial exige FoodMenus; priceLists no Location não é o endpoint correto para cardápio.
            try {
                const categoriesMap = {};
                products.forEach(p => {
                    const catName = p.category || 'Destaques';
                    if (!categoriesMap[catName]) categoriesMap[catName] = [];
                    categoriesMap[catName].push(p);
                });

                const sections = Object.entries(categoriesMap)
                    .map(([catName, categoryProducts]) => ({
                        labels: [{
                            displayName: catName.substring(0, 140),
                            languageCode: "pt-BR"
                        }],
                        items: categoryProducts.slice(0, 100).map((p) => {
                            const finalPrice = Number(p.promotionalPrice > 0 ? p.promotionalPrice : (p.price || 0));
                            const units = Math.floor(finalPrice);
                            const nanos = Math.round((finalPrice - units) * 1000000000);

                            return {
                                labels: [{
                                    displayName: (p.name || 'Item').substring(0, 140),
                                    description: (p.description || 'Item do cardápio').substring(0, 1000),
                                    languageCode: "pt-BR"
                                }],
                                attributes: {
                                    price: {
                                        currencyCode: "BRL",
                                        units: String(units),
                                        nanos
                                    }
                                }
                            };
                        })
                    }))
                    .filter(section => section.items.length > 0);

                const foodMenusPayload = {
                    name: `${accountLocationName}/foodMenus`,
                    menus: [{
                        labels: [{
                            displayName: "Cardápio Principal",
                            description: "Cardápio atualizado pelo Velo Delivery.",
                            languageCode: "pt-BR"
                        }],
                        sourceUrl: params.menuUrl || params.storeUrl || undefined,
                        sections
                    }]
                };

                // Remove undefined para não enviar campos inválidos.
                if (!foodMenusPayload.menus[0].sourceUrl) delete foodMenusPayload.menus[0].sourceUrl;

                if (params.dryRun === 'true') {
                    console.log("DRY RUN FOOD MENUS PAYLOAD:", JSON.stringify(foodMenusPayload, null, 2));
                    menuInjected = sections.length > 0;
                } else {
                    const menuRes = await fetch(`https://mybusiness.googleapis.com/v4/${accountLocationName}/foodMenus`, {
                        method: 'PATCH',
                        headers: {
                            'Authorization': `Bearer ${accessToken}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify(foodMenusPayload)
                    });

                    const menuData = await menuRes.json();
                    if (!menuRes.ok) {
                        const apiMessage = menuData.error?.message || "Falha desconhecida";
                        menuError = apiMessage;
                        console.error("Google Business Profile FoodMenus retornou erro:", menuData);
                    } else {
                        menuInjected = true;
                    }
                }
            } catch (err) {
                console.error("Erro interno ao montar/enviar FoodMenus:", err);
                menuError = err.message;
            }

            // --- PARTE B: MANUTENÇÃO DOS POSTS ---
            let syncedCount = 0;
            const batchPromises = products.map(async (p) => {
                if (!p.imageUrl) return; 
                
                const postPayload = {
                    languageCode: "pt-BR", 
                    topicType: "STANDARD",
                    summary: `${p.name} - R$ ${p.price}\n\n${p.description || 'Faça seu pedido online agora mesmo.'}`,
                    media: [{ mediaFormat: "PHOTO", sourceUrl: encodeURI(p.imageUrl) }]
                };
                
                // Se for dryRun, também não publica o post de verdade
                if (params.dryRun === 'true') {
                    syncedCount++;
                    return;
                }

                const gRes = await fetch(`https://mybusiness.googleapis.com/v4/${accountLocationName}/localPosts`, {
                    method: 'POST', 
                    headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, 
                    body: JSON.stringify(postPayload)
                });
                
                if (gRes.ok) syncedCount++;
            });

            await Promise.all(batchPromises);
            
            if (params.dryRun !== 'true') {
                await db.collection('stores').doc(storeId).update({
                    lastCatalogSync: admin.firestore.FieldValue.serverTimestamp()
                });
            }

            return res.status(200).json({ 
                success: true, 
                syncedCount, 
                menuInjected, 
                menuError,
                isDryRun: params.dryRun === 'true' 
            });
        }

        // 10. ASSISTENTE DE OTIMIZAÇÃO GMB (GEMINI API DIRETA)
        if (action === 'askGmbAgent') {
            const { promptUser, storeName, storeNiche, currentBio } = params;
            
            const GEMINI_KEY = process.env.GEMINI_API_KEY;
            if (!GEMINI_KEY) {
                return res.status(400).json({ success: false, error: "Chave do Gemini ausente na Vercel." });
            }

            const systemPrompt = `Você é o "Velo GMB Specialist", um agente de Inteligência Artificial Especialista em SEO Local e Google Meu Negócio focado estritamente em Deliveries e Restaurantes.
Sua missão é ajudar o lojista a dominar a primeira página do Google Maps na cidade dele.

Dados do Lojista:
- Nome da Loja: ${storeName || 'Loja de Delivery'}
- Nicho de Mercado: ${storeNiche || 'Geral'}
- Bio Atual: ${currentBio || 'Não preenchida ainda'}

Regras Absolutas:
1. Responda à solicitação de forma direta e altamente aplicável.
2. Não use marcadores de código (como \`\`\`) na resposta final.
3. Foque sempre em táticas de conversão e atração de clientes orgânicos.`;

            const fullPrompt = `${systemPrompt}\n\nSolicitação do Lojista: "${promptUser}"`;

            const aiRes = await fetchGeminiWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=${GEMINI_KEY}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: fullPrompt }] }],
                    generationConfig: { temperature: 0.7, maxOutputTokens: 1000 }
                })
            });

            const responseText = await aiRes.text();
            let aiData;
            try {
                aiData = JSON.parse(responseText);
            } catch (e) {
                console.error("❌ O Google retornou um formato inválido (HTML):", responseText);
                return res.status(400).json({ success: false, error: "O servidor da IA falhou em responder. Tente novamente." });
            }

            if (!aiRes.ok) {
                console.error("❌ Erro da API Gemini:", aiData);
                return res.status(400).json({ success: false, error: aiData.error?.message || "A IA está indisponível no momento." });
            }

            const answerText = aiData.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!answerText) return res.status(400).json({ success: false, error: "Sem resposta válida da IA." });

            return res.status(200).json({ success: true, answer: answerText });
        }

        // Fallback para Ação Desconhecida
        return res.status(400).json({ success: false, error: 'Ação não reconhecida pelo servidor.' });

    } catch (error) {
        console.error("Erro na API do Google Meu Negócio:", error.message);
        return res.status(error.statusCode||500).json({ success: false, error: error.statusCode ? error.message : 'Falha ao consultar Google Meu Negócio.' });
    }
}