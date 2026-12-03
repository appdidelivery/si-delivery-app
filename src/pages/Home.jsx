import { initMetaPixel, trackMetaEvent, trackMetaPurchase, getMetaContext } from '../utils/metaPixel.js';
import { getGoogleTrackingConfig, trackGooglePurchase } from '../utils/googlePurchase.js';
import { buildBeginCheckoutPayload, buildAddToCartPayload } from '../utils/checkoutTracking.js';
import { buildCsiCheckoutConsent, buildCsiOptInWhatsAppUrl } from '../utils/csiMarketingOptIn.js';
import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { db } from '../services/firebase';
import { collection, onSnapshot, limit, startAfter, addDoc, serverTimestamp, doc, query, orderBy, where, getDocs, updateDoc, getDoc, setDoc, increment, deleteDoc } from 'firebase/firestore';
import { Store, ShoppingCart, Search, Flame, X, Utensils, Beer, Wine, Refrigerator, Navigation, Clock, Star, Crown, MapPin, ExternalLink, QrCode, CreditCard, Banknote, Minus, Link, ImageIcon, Plus, Trash2, XCircle, Loader2, Truck, List, Package, Share, Gift, Zap, CupSoda, Martini, Candy, Snowflake, Pizza, Coffee, IceCream, UploadCloud, Sandwich, Wallet, Medal, Award, Share2, Copy, CheckCircle, MessageSquare, Maximize, Sparkles, Camera, Bitcoin, FileText } from 'lucide-react';
import { motion, AnimatePresence, useInView } from 'framer-motion';
import useProducts from '../hooks/useProducts';
import SEO from '../components/SEO';
import { effectivePromoPrice, promotionStatus } from '../lib/promotions';
import { isWeightedProduct, getWeightStepGrams, getMinWeightGrams, gramsFromInput, validateWeight, quantityKgFromGrams, formatWeight, formatCartQuantity } from '../lib/weightProducts';
import VeloProductVideo from '../components/VeloProductVideo';
import { Carousel } from 'react-responsive-carousel';
import useSmartRetention from '../hooks/useSmartRetention';
import "react-responsive-carousel/lib/styles/carousel.min.css";
import { getStoreIdFromHostname } from '../utils/domainHelper';
import { ADDITIONAL_CATEGORY_ICONS, getSuggestedCategoryIconId } from '../lib/categoryIconCatalog';
import { orderStoreCategories } from '../lib/storefrontCategoryOrder.js';
import StorefrontFeatured from '../components/StorefrontFeatured.jsx';

// =========================================================================
// 🧠 MOTOR DE IA (E-E-A-T) - HUMANIZAÇÃO DE REVIEWS (INJETADO AQUI)
// =========================================================================
const generateSmartReviewText = (review, storeName) => {
    const originalText = review.comment || review.text || "";
    const isGeneric = originalText.toLowerCase().includes("clube vip") || originalText.trim() === "";

    if (!isGeneric && originalText.length > 5) return originalText;

    const replyText = review.reply || review.storeReply || review.adminReply || "";
    let productName = "";

    if (replyText) {
        const match = replyText.match(/famoso (.*?) aqui/i);
        if (match && match[1]) productName = match[1].trim(); 
    }

    const seed = (review.customerName || review.userName || "A").length + (review.rating || 5);

    if (productName) {
        const templates = [
            `Muito prático pedir por aqui. O ${productName} foi entregue sem atrasos. A ${storeName} nunca decepciona.`,
            `Excelente! O pedido de ${productName} chegou super rápido e com muita qualidade. Recomendo.`,
            `Sempre peço na ${storeName}. O ${productName} veio perfeito, do jeito que eu gosto. Atendimento nota 10!`,
            `Tudo certo com a minha compra. O ${productName} chegou impecável e o serviço foi muito ágil.`
        ];
        return templates[seed % templates.length];
    } else {
        const templates = [
            `Muito prático pedir por aqui. Meu pedido foi entregue sem atrasos. A ${storeName} nunca decepciona.`,
            `Excelente! A encomenda chegou super rápido e com muita qualidade. Recomendo muito.`,
            `Sempre peço na ${storeName}. Tudo veio perfeito e muito bem embalado. Atendimento nota 10!`,
            `Tudo certo com a minha compra. A ${storeName} tem um serviço ágil e o pedido chegou impecável.`
        ];
        return templates[seed % templates.length];
    }
};


const STRIPE_ENABLED = false;

// --- NOVOS ÍCONES GIGANTES (REACT-ICONS) ---
import { 
    GiHamburger, GiFrenchFries, GiShrimp, GiOyster, GiSushis, 
    GiSodaCan, GiPizzaSlice, GiTacos, GiHotDog, GiMeat, 
    GiCoffeeCup, GiIceCreamCone, GiNoodles, GiBeerBottle, GiMartini,
    GiCupcake, GiCroissant, GiSteak, GiChickenOven, GiBowlOfRice, 
    GiAvocado, GiCigarette, GiChocolateBar, GiWatermelon, GiFruitBowl, GiStrawberry,
    GiRose, GiFlowerPot
} from 'react-icons/gi';
import { 
    FaBoxOpen, FaBoltLightning, FaBottleWater, FaFishFins, 
    FaWineGlass, FaWineBottle, FaChampagneGlasses, FaMugHot, 
    FaBowlFood, FaCarrot, FaLeaf, FaAppleWhole, FaBasketShopping, 
    FaStore, FaCheese, FaPills, FaPrescriptionBottleMedical, 
    FaPaw, FaDog, FaBone, FaSnowflake, FaFireFlameSimple, 
    FaDroplet, FaDrumstickBite, FaIceCream, FaBreadSlice, FaStar, FaHeart, FaGoogle
} from 'react-icons/fa6';

const Reviews = React.lazy(() => import('../components/Reviews'));
const AgeGate = React.lazy(() => import('../components/AgeGate'));

// --- OTIMIZADOR DE IMAGENS CLOUDINARY (Corta o peso de Megabytes para Kilobytes) ---
const optimizeCloudinary = (url, width = 200) => {
    if (!url || typeof url !== 'string') return url;
    if (!url.includes('cloudinary.com')) return url;
    
    // 1. Remove extensões (.jpg, .png) do final da URL para obrigar o Cloudinary a entregar formato de nova geração (WebP/AVIF)
    let cleanUrl = url.replace(/\.(jpg|jpeg|png)$/i, '');

    // 2. Aplica qualidade inteligente e largura exata (f_auto entrega AVIF se o chrome suportar)
    return cleanUrl.replace(/\/upload\/([a-zA-Z0-9_,]+\/)?v/, `/upload/f_auto,q_auto:good,w_${width},c_limit/v`);
};

const renderCategoryIcon = (iconName, categoryName) => {
    // Mantém a escolha manual; só sugere ícone pela categoria quando não há ícone gravado.
    const selectedIcon = iconName || getSuggestedCategoryIconId(categoryName);
    const ExtraIcon = ADDITIONAL_CATEGORY_ICONS.find(item => item.id === selectedIcon)?.Icon;
    if (ExtraIcon) return <ExtraIcon size={18} />;
    if (selectedIcon) {
        switch (selectedIcon) {
            case 'Combo': return <FaBoxOpen size={18} />;
            case 'Star': return <FaStar size={18} />;
            case 'Watermelon': return <GiWatermelon size={18} />;
            case 'FruitBowl': return <GiFruitBowl size={18} />;
            case 'Strawberry': return <GiStrawberry size={18} />;
            case 'Apple': return <FaAppleWhole size={18} />;
            case 'Hamburger': return <GiHamburger size={18} />;
            case 'Fries': return <GiFrenchFries size={18} />;
            case 'Pizza': return <GiPizzaSlice size={18} />;
            case 'HotDog': return <GiHotDog size={18} />;
            case 'Tacos': return <GiTacos size={18} />;
            case 'BowlFood': return <FaBowlFood size={18} />;
            case 'Steak': return <GiSteak size={18} />;
            case 'Meat': return <GiMeat size={18} />;
            case 'Chicken': return <GiChickenOven size={18} />;
            case 'Noodles': return <GiNoodles size={18} />;
            case 'Sushi': return <GiSushis size={18} />;
            case 'Fish': return <FaFishFins size={18} />;
            case 'Shrimp': return <GiShrimp size={18} />;
            case 'Beer': return <GiBeerBottle size={18} />;
            case 'Drink': return <GiMartini size={18} />;
            case 'WineGlass': return <FaWineGlass size={18} />;
            case 'Champagne': return <FaChampagneGlasses size={18} />;
            case 'Soda': return <GiSodaCan size={18} />;
            case 'Energy': return <FaBoltLightning size={18} />;
            case 'Water': return <FaBottleWater size={18} />;
            case 'Coffee': return <GiCoffeeCup size={18} />;
            case 'Acai': return <FaIceCream size={18} />;
            case 'IceCream': return <GiIceCreamCone size={18} />;
            case 'Cupcake': return <GiCupcake size={18} />;
            case 'Chocolate': return <GiChocolateBar size={18} />;
            case 'Bread': return <FaBreadSlice size={18} />;
            case 'Croissant': return <GiCroissant size={18} />;
            case 'Leaf': return <FaLeaf size={18} />;
            case 'Carrot': return <FaCarrot size={18} />;
            case 'Cheese': return <FaCheese size={18} />;
            case 'Basket': return <FaBasketShopping size={18} />;
            case 'Store': return <FaStore size={18} />;
            case 'Pills': return <FaPills size={18} />;
            case 'Paw': return <FaPaw size={18} />;
            case 'Bone': return <FaBone size={18} />;
            case 'Snowflake': return <FaSnowflake size={18} />;
            case 'Fire': return <FaFireFlameSimple size={18} />;
            case 'Cigarette': return <GiCigarette size={18} />;
            case 'Rose': return <GiRose size={18} />;
            case 'FlowerPot': return <GiFlowerPot size={18} />;
            case 'Gift': return <Gift size={18} />;
            case 'Heart': return <FaHeart size={18} />;
            case 'List': return <List size={18} />;
            default: return <List size={18} />;
        }
    }

    const n = (categoryName || '').toLowerCase();
    if (n.includes('flor') || n.includes('rosa') || n.includes('buquê') || n.includes('buque')) return <GiRose size={18}/>;
    if (n.includes('arranjo') || n.includes('vaso') || n.includes('orquídea') || n.includes('orquidea')) return <GiFlowerPot size={18}/>;
    if (n.includes('cesta') || n.includes('presente') || n.includes('romântico') || n.includes('pelúcia')) return <Gift size={18}/>;
    if (n.includes('fruta') || n.includes('melancia')) return <GiWatermelon size={18}/>;
    if (n.includes('salada') || n.includes('copo')) return <GiFruitBowl size={18}/>;
    if (n.includes('morango')) return <GiStrawberry size={18}/>;
    if (n.includes('maçã') || n.includes('maca')) return <FaAppleWhole size={18}/>;
    if (n.includes('cerveja') || n.includes('chopp')) return <GiBeerBottle size={18}/>;
    if (n.includes('vinho') || n.includes('espumante')) return <FaWineGlass size={18}/>;
    if (n.includes('destilado') || n.includes('vodka') || n.includes('gin')) return <GiMartini size={18}/>;
    if (n.includes('energético') || n.includes('energetico')) return <FaBoltLightning size={18}/>;
    if (n.includes('sem álcool') || n.includes('água') || n.includes('suco')) return <FaBottleWater size={18}/>;
    if (n.includes('combo') || n.includes('kit')) return <FaBoxOpen size={18}/>;
    if (n.includes('fritas') || n.includes('porções') || n.includes('porcoes')) return <GiFrenchFries size={18}/>;
    if (n.includes('hamburguer') || n.includes('lanche') || n.includes('burger')) return <GiHamburger size={18}/>;
    if (n.includes('pizza')) return <GiPizzaSlice size={18}/>;
    if (n.includes('camarão') || n.includes('camarao') || n.includes('frutos')) return <GiShrimp size={18}/>;
    if (n.includes('peixe')) return <FaFishFins size={18}/>;
    if (n.includes('sushi') || n.includes('oriental')) return <GiSushis size={18}/>;
    if (n.includes('marmita') || n.includes('prato') || n.includes('refeição')) return <FaBowlFood size={18}/>;
    if (n.includes('carne') || n.includes('açougue')) return <GiMeat size={18}/>;
    if (n.includes('espeto') || n.includes('churrasco')) return <GiSteak size={18}/>;
    if (n.includes('doce') || n.includes('sobremesa') || n.includes('bolo')) return <GiCupcake size={18}/>;
    if (n.includes('açaí') || n.includes('acai')) return <FaIceCream size={18}/>;
    if (n.includes('sorvete')) return <GiIceCreamCone size={18}/>;
    if (n.includes('padaria') || n.includes('pão')) return <FaBreadSlice size={18}/>;
    if (n.includes('farmácia') || n.includes('drogaria')) return <FaPills size={18}/>;
    if (n.includes('pet') || n.includes('ração') || n.includes('cachorro')) return <FaPaw size={18}/>;
    if (n.includes('gelo')) return <FaSnowflake size={18}/>;
    if (n.includes('gás') || n.includes('gas') || n.includes('carvão')) return <FaFireFlameSimple size={18}/>;
    if (n.includes('tabaca') || n.includes('vape') || n.includes('cigarro')) return <GiCigarette size={18}/>;

    return <List size={18}/>;
};

const getPriceWithQuantityDiscount = (product, quantity) => {
    // 1. Define o preço base: Se tem promocional usa ele, senão usa o normal.
    const basePrice = effectivePromoPrice(product) || Number(product.catalogBasePrice ?? product.price);
    
    if (!product.quantityDiscounts || product.quantityDiscounts.length === 0) {
        return basePrice; 
    }
    
    const applicableDiscount = product.quantityDiscounts
        .filter(qd => quantity >= qd.minQuantity)
        .sort((a, b) => b.minQuantity - a.minQuantity)[0]; 
        
    if (applicableDiscount) {
        let discountedPrice = basePrice; 
        if (applicableDiscount.type === 'percentage') {
            discountedPrice = basePrice * (1 - applicableDiscount.value / 100);
        } else if (applicableDiscount.type === 'fixed') { 
            discountedPrice = basePrice - applicableDiscount.value;
        }
        return discountedPrice > 0 ? discountedPrice : 0; 
    }
    return basePrice; 
};

// --- FÓRMULA DE HAVERSINE (CALCULA DISTÂNCIA EM LINHA RETA) ---
const calculateDistance = (lat1, lon1, lat2, lon2) => {
    if (!lat1 || !lon1 || !lat2 || !lon2) return null;
    const R = 6371; // Raio da Terra em KM
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a = 
        Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * 
        Math.sin(dLon/2) * Math.sin(dLon/2); 
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
    return R * c; // Distância em KM
};
// --- FUNÇÃO PARA CHECAR DIAS E HORÁRIOS DE PROMOÇÕES ---
const isWithinRecurringSchedule = (recurringDay, startTime, endTime) => {
    const now = new Date();
    
    // Verifica o dia da semana
    if (recurringDay && recurringDay !== 'all') {
        const currentDay = now.getDay().toString(); // 0 = Domingo, 1 = Segunda...
        if (currentDay !== recurringDay) return false;
    }

    // Verifica o horário
    if (startTime && endTime) {
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        const startParts = startTime.split(':');
        const startMinutes = parseInt(startParts[0]) * 60 + parseInt(startParts[1]);
        
        const endParts = endTime.split(':');
        const endMinutes = parseInt(endParts[0]) * 60 + parseInt(endParts[1]);

        if (currentMinutes < startMinutes || currentMinutes > endMinutes) return false;
    }
    
    return true; // Passou em todas as validações
};

/// --- CORREÇÃO DE ACESSIBILIDADE (AGÊNTICA): Customizador de Dots do Carrossel ---
const renderAccessibleIndicator = (onClickHandler, isSelected, index, label) => {
    return (
        <li 
            key={index} 
            style={{ display: 'inline-block', margin: '0 4px' }}
            value={index}
        >
            <button
                type="button"
                className={`dot ${isSelected ? 'selected' : ''}`}
                onClick={onClickHandler}
                onKeyDown={onClickHandler}
                tabIndex={0}
                aria-label={`Ir para o slide ${index + 1}`}
                title={`Slide ${index + 1}`}
                style={{
                    display: 'block',
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    border: 'none',
                    backgroundColor: isSelected ? '#3b82f6' : '#cbd5e1',
                    cursor: 'pointer',
                    transition: 'all 0.3s ease',
                    padding: 0
                }}
            />
        </li>
    );
};

export default function Home() {
  const { productSlug } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
// =======================================================================
  // SDK EFÍ E MERCADO PAGO: CARREGAMENTO OTIMIZADO
  // =======================================================================
  useEffect(() => {
      // 1. OTIMIZAÇÃO PAGESPEED: Atrasando o MP para 3500ms. 
      // Permite que o LCP (First Contentful Paint) ocorra antes do JS pesado travar o navegador.
      const timerMP = setTimeout(() => {
          if (!document.getElementById('mp-sdk')) {
              const mpScript = document.createElement('script');
              mpScript.src = 'https://sdk.mercadopago.com/js/v2';
              mpScript.id = 'mp-sdk';
              mpScript.async = true;
              document.head.appendChild(mpScript);
              console.log("💳 SDK Mercado Pago Bricks carregado!");
          }
      }, 3500);

      // 2. A Efí pode continuar no delay de 4 segundos, pois é mais pesada
      const timerEfi = setTimeout(() => {
          if (!document.getElementById('efi-sdk')) {
              window.$gn = {
                  validForm: true, processed: false, done: {},
                  ready: function(fn) { window.$gn.done = fn; }
              };
              const script = document.createElement('script');
              script.type = 'text/javascript'; script.async = true; script.defer = true; script.id = 'efi-sdk';
              document.head.appendChild(script);
              console.log("💳 SDK Anti-fraude da Efí carregado!");
          }
      }, 4000);

      return () => {
          clearTimeout(timerMP);
          clearTimeout(timerEfi);
      };
  }, []);

  const generateSlug = (text) => {
    return text.toString().toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9 -]/g, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+/, '').replace(/-+$/, '');
  };
  
  const storeId = (window.location.hostname.includes('github') || window.location.hostname.includes('localhost')) ? (import.meta.env.VITE_LOJA_LOCAL || 'csi') : getStoreIdFromHostname();

  // --- SEO: CORREÇÃO DE URL CANÔNICA (EVITA DUPLICIDADE NO GOOGLE) ---
  useEffect(() => {
      const canonicalUrl = `${window.location.protocol}//${window.location.host}${location.pathname}`;
      let canonicalLink = document.querySelector("link[rel='canonical']");
      
      if (!canonicalLink) {
          canonicalLink = document.createElement('link');
          canonicalLink.setAttribute('rel', 'canonical');
          document.head.appendChild(canonicalLink);
      }
      canonicalLink.setAttribute('href', canonicalUrl);
  }, [location.pathname]);
  // --- CORREÇÃO: FECHA O MODAL SE O CLIENTE CLICAR NO BOTÃO "VOLTAR" DO CELULAR ---
  useEffect(() => {
      const handlePopState = () => {
          if (!window.location.pathname.includes('/p/')) {
              setSelectedProduct(null);
          }
      };
      window.addEventListener('popstate', handlePopState);
      return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [weightProduct, setWeightProduct] = useState(null);
  const [weightInput, setWeightInput] = useState('500');
  const [weightInputUnit, setWeightInputUnit] = useState('g');
  const [weightError, setWeightError] = useState('');
  const [isFullscreenMedia, setIsFullscreenMedia] = useState(false); // NOVO: Controle da tela cheia
  const [selectedOptions, setSelectedOptions] = useState({}); 
  const [itemObservation, setItemObservation] = useState('');


  // --- NOVO: Salva os favoritos no cache do navegador do cliente ---
  const [likedProducts, setLikedProducts] = useState(() => {
      const saved = localStorage.getItem(`veloLiked_${storeId}`);
      return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
      localStorage.setItem(`veloLiked_${storeId}`, JSON.stringify(likedProducts));
  }, [likedProducts, storeId]);

  const handleToggleLike = (productId) => {
      setLikedProducts(prev => 
          prev.includes(productId) ? prev.filter(id => id !== productId) : [...prev, productId]
      );
  };
  // ---------------------------------------------------------------- 
  const [selectedVariation, setSelectedVariation] = useState(''); // NOVO: Estado da Variação
  const [selectedRemovals, setSelectedRemovals] = useState([]); // NOVO: Estado dos Ingredientes Removidos

  const handleOpenProduct = async (p) => {
      setSelectedProduct(p);
      setSelectedOptions({});
      setItemObservation('');
      setSelectedVariation(''); 
      setSelectedRemovals([]); 
      
      const slug = generateSlug(p.name);
      // CORREÇÃO: Altera a URL silenciosamente. Não força o React Router a recarregar a página!
      window.history.pushState(null, '', `/p/${slug}`);

      // --- VELO INSIGHTS: Rastreia a visualização do produto ---
      if (storeId && p.id) {
          try {
              const hoje = new Date().toISOString().split('T')[0];
              const visitaRef = doc(db, "stores", storeId, "analytics", hoje);
              
              // Incrementa +1 na visualização desse produto específico
              await updateDoc(visitaRef, { 
                  [`productViews.${p.id}`]: increment(1) 
              });
          } catch (error) {
              // Cria o documento se for o primeiro acesso do dia
              try {
                  const hoje = new Date().toISOString().split('T')[0];
                  const visitaRef = doc(db, "stores", storeId, "analytics", hoje);
                  await setDoc(visitaRef, { 
                      date: hoje, 
                      pageViews: 1, 
                      productViews: { [p.id]: 1 } 
                  }, { merge: true });
              } catch (e) {}
          }
      }
  };

  // --- FUNÇÕES DA ÁREA VIP E MISSÕES ---
  const submitInternalReview = async () => {
      if (!pendingReviewOrder) return;
      try {
          // Grava a missão de avaliação (Vai para o Painel Admin aprovar)
          await addDoc(collection(db, "loyalty_missions"), {
              storeId,
              customerPhone: customer.phone || '',
              customerName: customer.name || 'Cliente',
              missionType: 'internal_review',
              orderId: pendingReviewOrder.id,
              productName: pendingReviewOrder.items?.[0]?.name || 'Pedido Completo',
              rating: reviewRating,
              comment: 'Avaliação via Clube VIP',
              pointsExpected: 10,
              status: 'pending',
              createdAt: serverTimestamp()
          });

          // Bloqueia reavaliação deste pedido
          await updateDoc(doc(db, "orders", pendingReviewOrder.id), { hasBeenReviewed: true });

          alert("✅ Avaliação enviada! Seus 10 Pontos estão aguardando aprovação da loja.");
          setShowReviewPopup(false);
          setPendingReviewOrder(null);
      } catch(e) {
          console.error("ERRO AO ENVIAR AVALIAÇÃO VIP:", e);
          alert(`Erro ao enviar avaliação: ${e.message}`);
      }
  };

  const submitMissionProof = async () => {
      if (!proofFile) return alert("Selecione a imagem do print/comprovante!");
      setUploadingProof(true);
      try {
          const formData = new FormData();
          formData.append('file', proofFile);
          formData.append('upload_preset', import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET);
          const res = await fetch(`https://api.cloudinary.com/v1_1/${import.meta.env.VITE_CLOUDINARY_CLOUD_NAME}/image/upload`, { method: 'POST', body: formData });
          const uploadData = await res.json();
          
          await addDoc(collection(db, "loyalty_missions"), {
              storeId,
              customerPhone: customer.phone,
              customerName: customer.name || "Cliente VIP",
              missionType: missionModal.type,
              pointsExpected: missionModal.points,
              proofUrl: uploadData.secure_url,
              status: 'pending',
              createdAt: serverTimestamp()
          });
          
          alert("✅ Comprovante enviado com sucesso! Seus pontos estão pendentes e serão creditados assim que a loja aprovar.");
          setMissionModal({ isOpen: false, type: '', title: '', points: 0 });
          setProofFile(null);
      } catch (e) {
          alert("Erro ao enviar comprovante. Tente novamente.");
      } finally {
          setUploadingProof(false);
      }
  };

  const handleOptionToggle = (group, option) => {
      setSelectedOptions(prev => {
          const currentGroupSelections = prev[group.id] ||[];
          const isSelected = currentGroupSelections.some(o => o.name === option.name);

          if (isSelected) {
              return { ...prev, [group.id]: currentGroupSelections.filter(o => o.name !== option.name) };
          } else {
              if (group.maxSelections === 1) {
                  return { ...prev,[group.id]: [option] }; 
              } else if (currentGroupSelections.length < group.maxSelections) {
                  return { ...prev, [group.id]: [...currentGroupSelections, option] }; 
              } else {
                  return prev; 
              }
          }
      });
  };

  const calculateModalTotal = () => {
      if (!selectedProduct) return 0;
      let basePrice = effectivePromoPrice(selectedProduct) || Number(selectedProduct.price || 0);
          
      let total = basePrice;
      
      Object.values(selectedOptions).forEach(optionArray => {
          if (Array.isArray(optionArray)) {
              optionArray.forEach(opt => { total += Number(opt.price || 0) * Number(opt.quantity || 1); });
          }
      });
      return total;
  };

  const handleOptionQuantityChange = (group, option, delta) => {
      setSelectedOptions(prev => {
          const currentGroupSelections = prev[group.id] || [];
          const existingOptionIndex = currentGroupSelections.findIndex(o => o.name === option.name);
          const totalSelectedInGroup = currentGroupSelections.reduce((sum, o) => sum + (o.quantity || 1), 0);

          if (existingOptionIndex > -1) {
              const existingOption = currentGroupSelections[existingOptionIndex];
              const newQuantity = (existingOption.quantity || 1) + delta;

              if (newQuantity <= 0) {
                  return { ...prev, [group.id]: currentGroupSelections.filter(o => o.name !== option.name) };
              } else {
                  if (delta > 0 && totalSelectedInGroup >= group.maxSelections) {
                      alert(`Máximo de ${group.maxSelections} adições permitidas nesta categoria.`);
                      return prev;
                  }
                  const newSelections = [...currentGroupSelections];
                  newSelections[existingOptionIndex] = { ...existingOption, quantity: newQuantity };
                  return { ...prev, [group.id]: newSelections };
              }
          } else {
              if (delta > 0) {
                  if (totalSelectedInGroup >= group.maxSelections) {
                      alert(`Máximo de ${group.maxSelections} adições permitidas nesta categoria.`);
                      return prev;
                  }
                  return { ...prev, [group.id]: [...currentGroupSelections, { ...option, quantity: 1 }] };
              }
              return prev;
          }
      });
  };

  const handleAddCustomToCart = () => {
      // TRAVA DA VARIAÇÃO SIMPLES
      if (selectedProduct.variations && selectedProduct.variations.length > 0 && !selectedVariation) {
          alert("Por favor, escolha uma opção obrigatória antes de adicionar ao carrinho.");
          return;
      }

      if (selectedProduct.complements) {
          for (const group of selectedProduct.complements) {
              if (group.isRequired) {
                  const selectedCount = (selectedOptions[group.id] ||[]).length;
                  if (selectedCount === 0) {
                      alert(`Por favor, selecione uma opção em: ${group.name}`);
                      return;
                  }
              }
          }
      }
      
      const customId = `${selectedProduct.id}-${btoa(JSON.stringify(selectedOptions))}-${selectedVariation}-${selectedRemovals.join('-')}`;
      const optionsText = Object.values(selectedOptions).flat().map(o => o.quantity > 1 ? `${o.quantity}x ${o.name}` : o.name).join(', ');

      // Concatena a Variação Simples + Nome + Complementos
      let cartName = selectedProduct.name;
      if (selectedVariation) cartName += ` - Sabor/Tipo: ${selectedVariation}`;
      if (optionsText) cartName += ` (${optionsText})`;
      if (selectedRemovals.length > 0) cartName += ` (Sem: ${selectedRemovals.join(', ')})`;
      
      const itemToAdd = {
          ...selectedProduct,
          cartItemId: customId,
          name: cartName,
          observation: itemObservation,
          price: calculateModalTotal() 
      };
      if (isWeightedProduct(itemToAdd)) {
          setWeightProduct(itemToAdd);
          setWeightInput(String(getMinWeightGrams(itemToAdd)));
          setWeightInputUnit('g');
          setWeightError('');
          setSelectedProduct(null);
          window.history.pushState(null, '', '/');
          return;
      }
      addToCart(itemToAdd, 1);
      setSelectedProduct(null); 
      window.history.pushState(null, '', '/'); // Limpa a URL silenciosamente sem perder o carrinho
      setShowCheckout(true); // Abre o Checkout imediatamente!
  };

  // Imports necessários no topo do arquivo (adicione se faltar):
  // import useProducts from '../hooks/useProducts';
  // import { useInView } from 'framer-motion';

  // 1. DECLARAÇÃO DOS ESTADOS BASES PRIMEIRO
  const [categories, setCategories] = useState([]);
  const [ingredients, setIngredients] = useState([]); // NOVO: Guarda o estoque de insumos
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('all'); 
  const [debouncedSearch, setDebouncedSearch] = useState('');
  
  // 2. DEBOUNCE DA BUSCA
  useEffect(() => {
      const handler = setTimeout(() => setDebouncedSearch(searchTerm), 500);
      return () => clearTimeout(handler);
  }, [searchTerm]);

  // 3. AGORA SIM CHAMAMOS O HOOK COMPLETO
  const { products, loading, loadingMore, hasMore, loadMore } = useProducts(storeId, activeCategory, debouncedSearch, categories);

  // 4. TRIGGER PARA O INFINITE SCROLL BLINDADO (Nativo e Infalível)
  const loaderRef = useRef(null);
  
  useEffect(() => {
      const observer = new IntersectionObserver((entries) => {
          // Se o elemento entrou na tela E temos permissão para carregar mais
          if (entries[0].isIntersecting && hasMore && !loading && !loadingMore && products.length > 0) {
              loadMore();
          }
      }, { rootMargin: "300px" }); // Dispara 300px ANTES do cliente chegar no final (mais fluido)

      const currentTarget = loaderRef.current;
      if (currentTarget) {
          observer.observe(currentTarget);
      }

      return () => {
          if (currentTarget) {
              observer.unobserve(currentTarget);
          }
      };
  }, [hasMore, loading, loadingMore, products.length, loadMore]);
  
  // 1. CARREGA O CARRINHO SALVO NO NAVEGADOR E IMPEDE QUE ESVAZIE
  const [cart, setCart] = useState(() => {
      const saved = localStorage.getItem(`veloCart_${storeId}`);
      return saved ? JSON.parse(saved) :[];
  });

  // 2. SALVA O CARRINHO AUTOMATICAMENTE SEMPRE QUE UM ITEM É ADICIONADO/REMOVIDO
  useEffect(() => {
      localStorage.setItem(`veloCart_${storeId}`, JSON.stringify(cart));
  }, [cart, storeId]);

  // 3. RECONCILIAÇÃO DE CACHE (BLINDADA CONTRA LOOP): Atualiza preços defasados do carrinho
  useEffect(() => {
      if (products.length === 0) return;

      setCart(prevCart => {
          if (prevCart.length === 0) return prevCart;

          let cartNeedsUpdate = false;
          const updatedCart = prevCart.map(cartItem => {
              // 1. Ignora brindes (Gamificação)
              if (cartItem.isReward) return cartItem;

              const liveProduct = products.find(p => p.id === cartItem.id);
              if (liveProduct) {
                  // 2. Trava de Segurança: Verifica se o produto tem adicionais/variações no carrinho
                  // (Itens simples não possuem cartItemId diferente do seu id original)
                  const isCustomized = cartItem.cartItemId && cartItem.cartItemId !== cartItem.id;
                  
                  if (!isCustomized) {
                      const expectedPrice = getPriceWithQuantityDiscount(liveProduct, cartItem.quantity);
                      
                      // 3. Compara com margem de segurança float (> 0.01) para evitar falso-positivos
                      if (Math.abs(Number(cartItem.price) - expectedPrice) > 0.01) {
                          cartNeedsUpdate = true;
                          return { ...cartItem, price: expectedPrice };
                      }
                  }
              }
              return cartItem;
          });

          // Retorna o array antigo se nada mudou. Isso INVIABILIZA o loop infinito do React.
          return cartNeedsUpdate ? updatedCart : prevCart;
      });
  }, [products]);

  // --- VELO INSIGHTS: Rastreia Termos de Busca (com Debounce para não explodir o banco) ---
  useEffect(() => {
      // Ignora termos muito curtos para poupar o banco de dados
      if (!searchTerm || searchTerm.trim().length < 3 || !storeId) return;

      const timer = setTimeout(async () => {
          try {
              const hoje = new Date().toISOString().split('T')[0];
              const visitaRef = doc(db, "stores", storeId, "analytics", hoje);
              
              const termoLimpo = searchTerm.toLowerCase().trim();
              await updateDoc(visitaRef, { 
                  [`searches.${termoLimpo}`]: increment(1) 
              });
          } catch (error) {
              try {
                  const hoje = new Date().toISOString().split('T')[0];
                  const visitaRef = doc(db, "stores", storeId, "analytics", hoje);
                  const termoLimpo = searchTerm.toLowerCase().trim();
                  await setDoc(visitaRef, { 
                      date: hoje, 
                      pageViews: 1, 
                      searches: { [termoLimpo]: 1 } 
                  }, { merge: true });
              } catch (e) {}
          }
      }, 1500); 

      return () => clearTimeout(timer);
  }, [searchTerm, storeId]);
  const [showCheckout, setShowCheckout] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const submitLock = useRef(false); // Trava Síncrona Anti-Duplicação
  const draftOrderIdRef = useRef(null); // NOVO: Trava de Idempotência para evitar pedidos duplicados

  const [customer, setCustomer] = useState({
    name: '', cep: '', street: '', number: '', neighborhood: '', phone: '', payment: '', changeFor: '', deliveryMethod: 'delivery',
    city: '', state: '', cpf: '', birthDate: '', cardNumber: '', cardExpiration: '', cardCvv: '',
    recipientName: '', recipientPhone: '', giftMessage: '', isAnonymous: false, scheduledDate: '', scheduledTime: ''
  });
  // Opt-in não é pré-marcado nem recuperado do cache do cliente.
  const [csiMarketingOptIn, setCsiMarketingOptIn] = useState(false);
  const [csiAdultConfirmed, setCsiAdultConfirmed] = useState(false);
  const [useSavedAddress, setUseSavedAddress] = useState(false);
  const[showLastOrders, setShowLastOrders] = useState(false);
  const[lastOrders, setLastOrders] = useState([]);

  // --- ESTADOS MODO GARÇOM ---
  const [isWaiterMode, setIsWaiterMode] = useState(false);
  const [showWaiterLogin, setShowWaiterLogin] = useState(false);
  const[waiterPin, setWaiterPin] = useState('');
  const [waiterName, setWaiterName] = useState('');
  const[tableNumber, setTableNumber] = useState('');

  // --- ESTADO AUTOATENDIMENTO MESA ---
  const [tableSession, setTableSession] = useState(() => {
      const existingSessionStr = localStorage.getItem('veloTableSession');
      if (existingSessionStr) {
          try {
              const session = JSON.parse(existingSessionStr);
              if (Date.now() - session.timestamp <= 7200000) return session.tableNumber;
          } catch(e) {}
      }
      return null;
  });

  const [availableCoupons, setAvailableCoupons] = useState([]);
  const[couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState('');
  const[discountAmount, setDiscountAmount] = useState(0);

  const [storeSettings, setStoreSettings] = useState({
    isOpen: true, openTime: '08:00', closeTime: '23:00',
    message: 'Aberto agora!', storeLogoUrl: '/logo-loja.png', storeBannerUrl: '/fachada.jpg',
    slogan: 'Os melhores produtos entregues na sua casa.',
    name: 'Minha Loja'
  });

  // Abre apenas um rascunho que o próprio cliente deve enviar.
  const csiOptInLink = storeId === 'csi' ? buildCsiOptInWhatsAppUrl(storeSettings?.whatsapp) : null;

  // 🚨 BLINDAGEM MESTRA DE CACHE E LOGÍSTICA
  useEffect(() => {
    const savedCustomer = localStorage.getItem('veloCustomerData');
    let parsedCustomer = {};
    
    if (savedCustomer) {
        parsedCustomer = JSON.parse(savedCustomer);
        delete parsedCustomer.payment; // Nunca puxa o pagamento antigo
    }

    // Validação estrita de regra de negócio do lojista
    const isDeliveryAllowed = storeSettings?.deliveryEnabled !== false;
    const isPickupAllowed = storeSettings?.pickupEnabled !== false;

    // Se o cache dele era pickup, mas o lojista desativou pickup, força delivery (e vice-versa)
    if (parsedCustomer.deliveryMethod === 'pickup' && !isPickupAllowed) {
        parsedCustomer.deliveryMethod = 'delivery';
    } else if (parsedCustomer.deliveryMethod === 'delivery' && !isDeliveryAllowed) {
        parsedCustomer.deliveryMethod = 'pickup';
    }

    // Se ele nunca comprou, define o padrão baseado no que está ativo na loja
    if (!parsedCustomer.deliveryMethod) {
        parsedCustomer.deliveryMethod = isDeliveryAllowed ? 'delivery' : 'pickup';
    }

    setCustomer(prev => ({ ...prev, ...parsedCustomer, payment: '' }));

    // Ativa o One-Click se já tiver endereço e nome salvos (apenas se for delivery)
    if (parsedCustomer.street && parsedCustomer.name && parsedCustomer.deliveryMethod === 'delivery') {
        setUseSavedAddress(true);
    }

    const savedPhone = localStorage.getItem('customerPhone');
        if (savedPhone && !parsedCustomer.phone) {
            setCustomer(prev => ({ ...prev, phone: savedPhone }));
        }
    }, [storeSettings?.deliveryEnabled, storeSettings?.pickupEnabled]);

    const handleCustomerChange = (field, value) => {
    const updatedCustomer = { ...customer,[field]: value };
    setCustomer(updatedCustomer);
    const { payment, changeFor, ...dataToSave } = updatedCustomer;
    localStorage.setItem('veloCustomerData', JSON.stringify(dataToSave));
    if (field === 'phone') localStorage.setItem('customerPhone', value);
  };
// --- SISTEMA DE CARRINHO ABANDONADO (SALVA SILENCIOSAMENTE) ---
  useEffect(() => {
      const phoneStr = customer?.phone?.replace(/\D/g, '') || '';
      const cleanPhone = phoneStr.replace(/\D/g, '');

      // Gera um ID de visitante temporário se o cliente ainda não digitou o telefone
      let visitorId = localStorage.getItem('veloVisitorId');
      if (!visitorId) {
          visitorId = Math.random().toString(36).substring(2, 15);
          localStorage.setItem('veloVisitorId', visitorId);
      }

      // Reduzimos o debounce para 1500ms para capturar "fugas rápidas" da tela
      const timeout = setTimeout(async () => {
          // Mapeia os dois IDs possíveis para evitar duplicidade ou carrinhos órfãos
          const cartVisitorId = `cart_${storeId}_${visitorId}`;
          const cartPhoneId = cleanPhone.length >= 8 ? `cart_${storeId}_${cleanPhone}` : null; // Baixado para 8 para permitir testes locais sem DDD
          
          const primaryCartId = cartPhoneId || cartVisitorId;

          // 🚨 SE O CARRINHO ESTIVER VAZIO, MATA O REGISTRO EM TODOS OS LUGARES!
          if (cart.length === 0) {
              try { 
                  await deleteDoc(doc(db, "abandoned_carts", cartVisitorId)); 
                  if (cartPhoneId) await deleteDoc(doc(db, "abandoned_carts", cartPhoneId));
              } catch(e){}
              return;
          }

          // REMOVIDO a trava de bloqueio estrita (if cleanPhone.length < 10 return)
          // Agora ele salva a intenção de compra independentemente do telefone estar 100% preenchido.
          // O painel do Admin será responsável por filtrar e exibir os números viáveis para contato.

          // Salva/atualiza no banco
          try {
              await setDoc(doc(db, "abandoned_carts", primaryCartId), {
                  storeId: storeId,
                  customerName: customer?.name || "Visitante (Sem nome)",
                  customerPhone: cleanPhone, // Salva os números já limpos
                  items: cart,
                  subtotal: cart.reduce((acc, i) => acc + (Number(i.price || 0) * Number(i.quantity || 0)), 0),
                  lastUpdated: serverTimestamp(),
                  status: 'abandoned'
              }, { merge: true });

              // Se salvou com o Telefone, limpa o carrinho do VisitorId para não duplicar no banco
              if (cartPhoneId) {
                  try { await deleteDoc(doc(db, "abandoned_carts", cartVisitorId)); } catch(e){}
              }
          } catch (e) { console.error("Erro ao salvar carrinho abandonado:", e); }
      }, 1500);

      return () => clearTimeout(timeout);
  }, [cart, customer.phone, customer.name, storeId]);
     
  const[marketingSettings, setMarketingSettings] = useState({
        promoActive: false,
        promoBannerUrls:[]
  });
  const[showExitModal, setShowExitModal] = useState(false);
  const { showOffer: showSmartOffer, acceptOffer: acceptSmartOffer, closeOffer: closeSmartOffer } = useSmartRetention(marketingSettings, showCheckout, cart.length);
// --- NOVO MOTOR: INJEÇÃO AUTOMÁTICA DE BRINDE (COMPRE E GANHE - MULTI REGRAS) ---
  useEffect(() => {
      if (!marketingSettings?.buyAndGetPromo?.active || !marketingSettings?.buyAndGetPromo?.rules) return;

      // 1. Pega os itens do carrinho que NÃO são brindes (compras reais do cliente)
      const realCartItems = cart.filter(item => !item.isReward);
      const earnedRewards = [];

      // 2. Verifica quais regras de brinde o cliente ativou
      marketingSettings.buyAndGetPromo.rules.forEach((rule, index) => {
          if (!isWithinRecurringSchedule(rule.recurringDay, rule.recurringStart, rule.recurringEnd)) return;
          if (!rule.rewardProductId) return;

          const rewardProd = products.find(p => p.id === rule.rewardProductId);
          if (!rewardProd) return;

          const triggerIds = rule.triggerProductIds || [];
          
          // Se o cliente tem algum dos gatilhos no carrinho real, ele ganha este brinde específico
          const hasTriggerInCart = realCartItems.some(item => triggerIds.includes(item.id));
          
          if (hasTriggerInCart) {
              earnedRewards.push({
                  ...rewardProd,
                  cartItemId: `reward_${rule.id || index}_${rewardProd.id}`,
                  quantity: 1,
                  price: 0,
                  isReward: true,
                  observation: "Brinde Especial 🎁"
              });
          }
      });

      // 3. Pega os brindes que já estão no carrinho
      const currentRewards = cart.filter(item => item.isReward);

      // 4. Compara para ver se precisa atualizar o carrinho (evita loop infinito de renderização)
      const earnedIds = earnedRewards.map(r => r.cartItemId).sort().join(',');
      const currentIds = currentRewards.map(r => r.cartItemId).sort().join(',');

      if (earnedIds !== currentIds) {
          // Sobrescreve mantendo os itens reais + apenas os brindes válidos no momento
          setCart([...realCartItems, ...earnedRewards]);
      }

  }, [cart, marketingSettings?.buyAndGetPromo, products]);

  // --- MOTOR DE PROVA SOCIAL (LIVE SALES) ---
  const [socialProof, setSocialProof] = useState({ visible: false, name: '', product: '' });

  useEffect(() => {
      // Só ativa se o lojista ligou no Painel Admin e se já carregou os produtos
      if (!marketingSettings?.socialProofActive || products.length === 0) return;

      const firstNames = ['João', 'Maria', 'Pedro', 'Ana', 'Lucas', 'Juliana', 'Carlos', 'Fernanda', 'Rafael', 'Amanda', 'Ricardo', 'Camila', 'Marcos', 'Letícia', 'Diego', 'Michele'];

      const triggerSocialProof = () => {
          // Sorteia um nome e uma letra de sobrenome
          const randomName = firstNames[Math.floor(Math.random() * firstNames.length)] + ' ' + String.fromCharCode(65 + Math.floor(Math.random() * 26)) + '.';
          
          // Sorteia um produto REAL do cardápio desta loja
          const randomProduct = products[Math.floor(Math.random() * products.length)]?.name;
          const randomQty = Math.floor(Math.random() * 2) + 1; // 1 ou 2 unidades

          setSocialProof({ visible: true, name: randomName, product: `${randomQty}x ${randomProduct}` });

          // Esconde o popup depois de 5 segundos
          setTimeout(() => {
              setSocialProof(prev => ({ ...prev, visible: false }));
          }, 5000);
      };

      // Começa a brincadeira 10 segundos após a página abrir, e repete a cada 40 segundos
      const initialTimer = setTimeout(triggerSocialProof, 10000);
      const intervalTimer = setInterval(triggerSocialProof, 15000);

      return () => {
          clearTimeout(initialTimer);
          clearInterval(intervalTimer);
      };
  }, [marketingSettings?.socialProofActive, products]);

  // --- ESTADOS DA ÁREA VIP E GAMIFICAÇÃO ---
  const[showVipArea, setShowVipArea] = useState(false);
  const[showReviewPopup, setShowReviewPopup] = useState(false);
  const [pendingReviewOrder, setPendingReviewOrder] = useState(null);
  const [reviewRating, setReviewRating] = useState(5);
  
  const[missionModal, setMissionModal] = useState({ isOpen: false, type: '', title: '', points: 0 });
  const [proofFile, setProofFile] = useState(null);
  const[uploadingProof, setUploadingProof] = useState(false);

  // --- ESTADOS VELO INSTAFUN (MOTOR UGC IA) ---
  const [showInstaFun, setShowInstaFun] = useState(false);
  const [instaFunStep, setInstaFunStep] = useState('camera'); // 'camera', 'loading', 'result'
  const [instaFunImage, setInstaFunImage] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  const startInstaFunCamera = async () => {
      setInstaFunStep('camera');
      setShowInstaFun(true);
      try {
          // Solicita permissão da câmera frontal
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
          if (videoRef.current) {
              videoRef.current.srcObject = stream;
          }
      } catch (err) {
          alert("Para participar da brincadeira, precisamos de acesso à câmera frontal do seu celular!");
          setShowInstaFun(false);
      }
  };

  const stopInstaFunCamera = () => {
      if (videoRef.current && videoRef.current.srcObject) {
          videoRef.current.srcObject.getTracks().forEach(track => track.stop());
      }
  };

  const takeInstaFunPhoto = () => {
      if (videoRef.current && canvasRef.current) {
          const context = canvasRef.current.getContext('2d');
          
          // Otimização: Trava a resolução máxima para evitar estouro de Payload na API da Vercel (4.5MB limit)
          const MAX_WIDTH = 800;
          const scale = Math.min(MAX_WIDTH / videoRef.current.videoWidth, 1);
          
          canvasRef.current.width = videoRef.current.videoWidth * scale;
          canvasRef.current.height = videoRef.current.videoHeight * scale;
          
          context.drawImage(videoRef.current, 0, 0, canvasRef.current.width, canvasRef.current.height);
          
          // Otimização 2: Comprime a imagem para 70% da qualidade original
          const base64Image = canvasRef.current.toDataURL('image/jpeg', 0.7);
          
          stopInstaFunCamera();
          setInstaFunStep('loading');

          // CHAMADA OFICIAL DA IA (Backend Vercel)
          const runInstaFunAI = async () => {
              try {
                  const res = await fetch('/api/instafun-swap', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                          storeId: storeId,
                          selfieBase64: base64Image,
                          theme: marketingSettings?.gamification?.instaFun?.theme || 'default',
                          templateUrl: marketingSettings?.gamification?.instaFun?.templateUrl || null // CORREÇÃO: Envia a imagem base configurada pelo lojista
                      })
                  });
                  const data = await res.json();
                  
                  if (res.ok && data.success && data.imageUrl) {
                      setInstaFunImage(data.imageUrl);
                      setInstaFunStep('result');
                  } else {
                      alert(data.error || "A IA não encontrou um rosto. Tente tirar a selfie com mais luz.");
                      setShowInstaFun(false);
                  }
              } catch (error) {
                  alert("Erro de conexão. A rede demorou muito ou a imagem ficou muito pesada.");
                  setShowInstaFun(false);
              }
          };
          
          runInstaFunAI();
      }
  };

  const handleShareInstaFun = async () => {
      const prizeName = marketingSettings?.gamification?.instaFun?.prize || 'um prêmio especial';
      const shareData = {
          title: `Participando do Sorteio!`,
          text: `Olha minha versão IA feita pela ${storeSettings.name}! Estou concorrendo a ${prizeName}. Peça seu delivery e participe também:`,
          url: window.location.href
      };
      
      // Usa a Web Share API Nativa do Celular (Abre o menu para escolher Instagram/WhatsApp)
      if (navigator.share) {
          try { await navigator.share(shareData); } catch (err) {}
      } else {
          alert(`Para validar sua participação e concorrer a [${prizeName}], copie a imagem acima e poste nos seus Stories marcando o Instagram da loja!`);
      }
  };

  // --- ESTADOS DA ROLETA PÓS-CHECKOUT (GAMIFICAÇÃO) ---
  const [showRoulette, setShowRoulette] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [rouletteResult, setRouletteResult] = useState(null);
  const [pendingRedirect, setPendingRedirect] = useState(null);
 const [rouletteRotation, setRouletteRotation] = useState(0); // Controla a rotação visual
  
  // Memoiza os prêmios direto do banco, ou usa um fallback visual de 6 fatias.
  const dynamicRouletteSlices = React.useMemo(() => {
      if (marketingSettings?.rouletteConfig?.slices && marketingSettings.rouletteConfig.slices.length > 0) {
          return marketingSettings.rouletteConfig.slices;
      }
      return [
          { id: '1', label: '10% OFF', type: 'discount_percent', value: 10, probability: 10, stock: 50, color: '#ef4444' },
          { id: '2', label: 'R$ 5 Cashback', type: 'cashback', value: 5, probability: 15, stock: 100, color: '#f59e0b' },
          { id: '3', label: 'Nada 😭', type: 'empty', value: 0, probability: 25, stock: 9999, color: '#10b981' },
          { id: '4', label: '5% OFF', type: 'discount_percent', value: 5, probability: 15, stock: 100, color: '#3b82f6' },
          { id: '5', label: 'R$ 2 Cashback', type: 'cashback', value: 2, probability: 10, stock: 100, color: '#8b5cf6' },
          { id: '6', label: 'Tente na Próxima', type: 'empty', value: 0, probability: 25, stock: 9999, color: '#ec4899' }
      ];
  }, [marketingSettings?.rouletteConfig]);

  // --- NOVOS ESTADOS GAMIFICAÇÃO (Cashback, Tiers, Badges) ---
  const [useCashback, setUseCashback] = useState(false);
  const [cashbackBalance, setCashbackBalance] = useState(0);
  const [userTier, setUserTier] = useState({ name: 'Visitante', next: 'Bronze', missing: 0, progress: 0, color: 'text-slate-400' });
  const [userBadges, setUserBadges] = useState([]);
  
  // --- INÍCIO: ESTADOS MVP TOKENIZAÇÃO ($VFOOD) ---
  const [useSolanaTokens, setUseSolanaTokens] = useState(false);
  const [solanaBalance, setSolanaBalance] = useState(0);
  // --- FIM: ESTADOS MVP TOKENIZAÇÃO ---

  // CAPTURA DO LINK DE INDICAÇÃO, INFLUENCIADORES E AUTOATENDIMENTO (MESA) NO LOAD INICIAL
  useEffect(() => {
      const params = new URLSearchParams(window.location.search);
      
      // Captura de Referral (Indique e Ganhe)
      const refParam = params.get('ref');
      if (refParam) {
          localStorage.setItem('veloReferredBy', refParam);
      }

      // Motor de Rastreio de Influenciadores e Origem de Tráfego (UTM)
      const affiliateId = params.get('affiliate_id');
      const utmSource = params.get('utm_source'); // Ex: instagram, tiktok, google

      if (affiliateId) {
          localStorage.setItem('veloAffiliateId', affiliateId);
          
          // --- NOVO: REGISTRA O CLIQUE (TRÁFEGO) NO ANALYTICS DA LOJA ---
          const registrarCliqueAfiliado = async () => {
              if (!storeId) return;
              const hoje = new Date().toISOString().split('T')[0];
              const visitaRef = doc(db, "stores", storeId, "analytics", hoje);
              
              // Evita contar o mesmo clique duas vezes se o cliente recarregar a página
              const clickSessionKey = `affiliate_click_${affiliateId}_${hoje}`;
              if (!sessionStorage.getItem(clickSessionKey)) {
                  try {
                      const sourceKey = utmSource ? `sources.${utmSource}` : 'sources.direct';
                      await updateDoc(visitaRef, { 
                          [`affiliateClicks.${affiliateId}`]: increment(1),
                          [sourceKey]: increment(1)
                      });
                      sessionStorage.setItem(clickSessionKey, 'true');
                  } catch (error) {
                      try {
                          const sourceKey = utmSource ? utmSource : 'direct';
                          await setDoc(visitaRef, { 
                              date: hoje, 
                              pageViews: 1,
                              affiliateClicks: { [affiliateId]: 1 },
                              sources: { [sourceKey]: 1 }
                          }, { merge: true });
                          sessionStorage.setItem(clickSessionKey, 'true');
                      } catch(e) {}
                  }
              }
          };
          registrarCliqueAfiliado();
      }

      // Motor de Autoatendimento na Mesa (QR Code) com Validade (TTL)
      const mesaParam = params.get('mesa');
      if (mesaParam) {
          const sessionData = { tableNumber: mesaParam, timestamp: Date.now() };
          localStorage.setItem('veloTableSession', JSON.stringify(sessionData));
          const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
          window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
      } else {
          const existingSessionStr = localStorage.getItem('veloTableSession');
          if (existingSessionStr) {
              try {
                  const existingSession = JSON.parse(existingSessionStr);
                  if (Date.now() - existingSession.timestamp > 7200000) {
                      localStorage.removeItem('veloTableSession');
                  }
              } catch (e) { localStorage.removeItem('veloTableSession'); }
          }
      }
  }, [storeId]);

  // --- LEITURA REAL DA CARTEIRA (WALLET) NO BANCO DE DADOS ---
  useEffect(() => {
      if (marketingSettings?.gamification?.cashback) {
          const phone = customer.phone || localStorage.getItem('customerPhone');
          if (phone && phone.length >= 10) {
              const cleanPhone = phone.replace(/\D/g, '');
              const walletRef = doc(db, "wallets", `${storeId}_${cleanPhone}`);
              
              const unsubWallet = onSnapshot(walletRef, async (docSnap) => {
                  if (docSnap.exists()) {
                      setCashbackBalance(docSnap.data().balance || 0);
                      // --- INÍCIO: MVP TOKENIZAÇÃO (Ler saldo) ---
                      setSolanaBalance(docSnap.data().solanaTokenBalance || 0);
                      // --- FIM: MVP TOKENIZAÇÃO ---
                  } else {
                      setCashbackBalance(0);
                      setSolanaBalance(0);
                  }

                 // --- INÍCIO: INTEGRAÇÃO MVP TOKENIZAÇÃO (SOLANA) ---
                  if (storeSettings?.isTokenMVPActive && !sessionStorage.getItem(`solana_wallet_checked_${cleanPhone}`)) {
                      sessionStorage.setItem(`solana_wallet_checked_${cleanPhone}`, 'true');
                      console.log("🔐 [Web3] Ativando protocolo VFOOD para o cliente...");
                      try {
                          const res = await fetch('/api/wallet-create', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ storeId, customerPhone: cleanPhone })
                          });
                          const data = await res.json();
                          if (data.success) console.log("✅ [Web3] Carteira Custodial vinculada:", data.address);
                      } catch (err) {
                          console.error("🚨 [Web3] Erro na ativação:", err);
                      }
                  }
                  // --- FIM: INTEGRAÇÃO MVP TOKENIZAÇÃO ---
              });
              return () => unsubWallet();
          }
      }
  }, [marketingSettings?.gamification?.cashback, storeId, customer.phone, storeSettings?.isTokenMVPActive]);

  const spinRoulette = async () => {
      if (isSpinning) return;
      setIsSpinning(true);
      setRouletteResult(null);

      const slices = dynamicRouletteSlices;
      
      // Lógica de Random Ponderado (Weighted Random)
      let rand = Math.random() * 100;
      let cumulative = 0;
      let winningIndex = 0;
      
      for (let i = 0; i < slices.length; i++) {
          cumulative += Number(slices[i].probability);
          // Se caiu na chance E tem estoque, ele ganha.
          if (rand <= cumulative && Number(slices[i].stock) > 0) {
              winningIndex = i;
              break;
          }
      }
      
      // Fallback: Se por algum motivo o sorteado não tem estoque, acha o primeiro 'empty'
      if (Number(slices[winningIndex].stock) <= 0) {
          winningIndex = slices.findIndex(s => s.type === 'empty') || 0;
      }

      const winningSlice = slices[winningIndex];

      // Cálculo Visual Matemático Perfeito
      // Cada fatia ocupa (360 / numero de fatias) graus.
      const degreesPerSlice = 360 / slices.length;
      // Para o topo apontar exatamente para o meio da fatia vencedora, calculamos o deslocamento
      const baseRotation = 3600; // 10 voltas completas para emoção
      // A fórmula ajusta o ângulo para parar perfeitamente com a seta (topo) apontando pro meio do índice
      const targetRotation = baseRotation + (360 - (winningIndex * degreesPerSlice)); 
      
      setRouletteRotation(targetRotation);

      // Espera a animação visual da roleta terminar (3s configurados no CSS)
      setTimeout(async () => {
          setRouletteResult(winningSlice.label);
          setIsSpinning(false);
          
          try {
              const cleanPhone = customer.phone.replace(/\D/g, '');
              
              if (winningSlice.type !== 'empty' && cleanPhone) {
                  // 1. Desconta 1 do estoque global da fatia vencedora
                  const updatedSlices = [...slices];
                  updatedSlices[winningIndex].stock -= 1;
                  await setDoc(doc(db, "settings", storeId), { rouletteConfig: { slices: updatedSlices } }, { merge: true });

                  // 2. Credita o prêmio ao usuário
                  if (winningSlice.type === 'cashback') {
                      const walletRef = doc(db, "wallets", `${storeId}_${cleanPhone}`);
                      await setDoc(walletRef, { balance: increment(winningSlice.value) }, { merge: true });
                  } 
                  else if (winningSlice.type.includes('discount')) {
                      // Cria um cupom de uso único para este cliente
                      const uniqueCode = `VIP${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
                      await addDoc(collection(db, "coupons"), {
                          storeId: storeId,
                          code: uniqueCode,
                          type: winningSlice.type === 'discount_percent' ? 'percentage' : 'fixed_amount',
                          value: winningSlice.value,
                          minimumOrderValue: 0,
                          usageLimit: 1,
                          userUsageLimit: 1,
                          firstPurchaseOnly: false,
                          active: true,
                          assignedTo: cleanPhone // Exclusivo dele
                      });
                      setRouletteResult(`Cupom Gerado: ${uniqueCode} (${winningSlice.label})`);
                  }
              }
          } catch (e) {
              console.error("Erro ao salvar prêmio da roleta:", e);
          }
      }, 3000);
  };

  const closeRouletteAndRedirect = () => {
      setShowRoulette(false);
      if (pendingRedirect) {
          if (pendingRedirect.url) {
              window.open(pendingRedirect.url, '_blank');
          }
          navigate(pendingRedirect.track);
      }
  };

  useEffect(() => {
    if (showLastOrders) {
      const customerPhone = localStorage.getItem('customerPhone');
      if (customerPhone) {
        const q = query(collection(db, "orders"), where("customerPhone", "==", customerPhone), where("storeId", "==", storeId), orderBy("createdAt", "desc"));
        const unsubscribe = onSnapshot(q, (querySnapshot) => {
          const orders = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
          setLastOrders(orders);
        });
        return () => unsubscribe();
      } else {
        alert("Número de telefone não encontrado. Preencha seus dados para ver seus últimos pedidos.");
        setShowLastOrders(false);
      }
    }
  },[showLastOrders, storeId]);

  const repeatOrder = (order) => {
    order.items.forEach(item => {
      addToCart({...item, id: item.id}, item.quantity); 
    });
    setShowLastOrders(false);
  };
  
 const [isCepLoading, setIsCepLoading] = useState(false);
    const[cepError, setCepError] = useState('');
    const [deliveryDistance, setDeliveryDistance] = useState(null);

    // ESTADOS BINANCE PAY
    const [isProcessingBinance, setIsProcessingBinance] = useState(false);
    const [binanceResult, setBinanceResult] = useState(null);

  const scrollToCategory = async (categoryId) => {
    if (storeSettings?.layoutTheme === 'list') {
      const element = document.getElementById(`category-${categoryId}`);
      if (element) {
        const offset = 90; 
        const bodyRect = document.body.getBoundingClientRect().top;
        const elementRect = element.getBoundingClientRect().top;
        const elementPosition = elementRect - bodyRect;
        const offsetPosition = elementPosition - offset;
        window.scrollTo({ top: offsetPosition, behavior: 'smooth' });
      }
    }
    setActiveCategory(categoryId); 

    // --- VELO INSIGHTS: Rastreia o clique na categoria ---
    if (categoryId !== 'all' && storeId) {
        try {
            const hoje = new Date().toISOString().split('T')[0];
            const visitaRef = doc(db, "stores", storeId, "analytics", hoje);
            
            // Incrementa dinamicamente a contagem dessa categoria
            await updateDoc(visitaRef, { 
                [`categoryClicks.${categoryId}`]: increment(1) 
            });
        } catch (error) {
            // Se o documento ainda não existir, cria o arquivo do dia de forma silenciosa
            try {
                const hoje = new Date().toISOString().split('T')[0];
                const visitaRef = doc(db, "stores", storeId, "analytics", hoje);
                await setDoc(visitaRef, { 
                    date: hoje, 
                    pageViews: 1, 
                    categoryClicks: { [categoryId]: 1 } 
                }, { merge: true });
            } catch (e) {}
        }
    }
  };
  
  const handleShare = async () => {
    // 1. Captura o telefone limpo do cliente para usar como ID de indicação
    const phoneForRef = customer?.phone?.replace(/\D/g, '') || localStorage.getItem('customerPhone')?.replace(/\D/g, '');

    // 2. Clona a URL atual de forma dinâmica (Regra 3: Multi-tenant)
    const shareUrl = new URL(window.location.href);
    
    // 3. Se o cliente tiver o telefone cadastrado (logado), injeta a tag de Gamificação
    if (phoneForRef && phoneForRef.length >= 10) {
        shareUrl.searchParams.set('ref', phoneForRef);
    }

    // 4. Se estiver com um produto aberto, melhora o texto do WhatsApp!
    const shareTitle = selectedProduct ? `${selectedProduct.name} | ${storeSettings.name}` : storeSettings.name;
    const shareText = selectedProduct 
        ? `Olha o que eu achei na ${storeSettings.name}: ${selectedProduct.name}! Peça agora:` 
        : `Peça agora na ${storeSettings.name}!`;

    const shareData = {
      title: shareTitle,
      text: shareText,
      url: shareUrl.toString()
    };
    
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {}
    } else {
      navigator.clipboard.writeText(shareUrl.toString());
      alert('Link copiado para a área de transferência!');
    }
  };

  const[loyaltyPoints, setLoyaltyPoints] = useState(0);

  useEffect(() => {
   if (marketingSettings?.loyaltyActive) {
      const phone = localStorage.getItem('customerPhone');
      if (phone) {
        // OTIMIZAÇÃO: Substitui onSnapshot por getDocs. Histórico passado não muda durante a navegação.
        const fetchLoyaltyData = async () => {
            const qOrders = query(collection(db, "orders"), where("storeId", "==", storeId), where("customerPhone", "==", phone), where("status", "==", "completed"));
            const snapshot = await getDocs(qOrders);
            
            const totalSpent = snapshot.docs.reduce((acc, doc) => acc + Number(doc.data().total || 0), 0);
            const basePoints = Math.floor(totalSpent * (marketingSettings.pointsPerReal || 1));
            
            // 2. Calcula Pontos das Missões (Bônus)
            const qMissions = query(collection(db, "loyalty_missions"), where("storeId", "==", storeId), where("customerPhone", "==", phone), where("status", "==", "approved"));
            const missionSnap = await getDocs(qMissions);
            const bonusPoints = missionSnap.docs.reduce((acc, doc) => acc + Number(doc.data().pointsAwarded || 0), 0);
            setLoyaltyPoints(basePoints + bonusPoints);
            
            // --- GAMIFICAÇÃO: NÍVEIS VIP (TIERS) ---
            if (marketingSettings?.gamification?.tiers) {
                let tier = { name: 'Bronze', next: 'Prata', missing: 200 - totalSpent, progress: (totalSpent/200)*100, color: 'text-amber-600', bg: 'bg-amber-100' };
                if (totalSpent >= 200 && totalSpent < 1000) tier = { name: 'Prata', next: 'Ouro', missing: 1000 - totalSpent, progress: ((totalSpent-200)/800)*100, color: 'text-slate-400', bg: 'bg-slate-200' };
                if (totalSpent >= 1000 && totalSpent < 3000) tier = { name: 'Ouro', next: 'Diamante', missing: 3000 - totalSpent, progress: ((totalSpent-1000)/2000)*100, color: 'text-yellow-500', bg: 'bg-yellow-100' };
                if (totalSpent >= 3000) tier = { name: 'Diamante 💎', next: 'Máximo', missing: 0, progress: 100, color: 'text-cyan-500', bg: 'bg-cyan-100' };
                setUserTier(tier);
            }

            // --- GAMIFICAÇÃO: SELOS DE CONQUISTA (BADGES) ---
            if (marketingSettings?.gamification?.badges) {
                const badges = [];
                const ordersList = snapshot.docs.map(d => d.data());
                if (ordersList.length >= 1) badges.push({ icon: '🎉', name: 'Primeira Compra' });
                if (ordersList.length >= 5) badges.push({ icon: '🏆', name: 'Fiel (5+)' });
                
                const hasNightOrder = ordersList.some(o => {
                    if(!o.createdAt) return false;
                    const h = o.createdAt.toDate().getHours();
                    return h >= 22 || h <= 4;
                });
                if (hasNightOrder) badges.push({ icon: '🦉', name: 'Coruja' });
                setUserBadges(badges);
            }

            // 3. Gatilho da Avaliação Interna (Acha o último não avaliado)
            const unreviewed = snapshot.docs.find(doc => !doc.data().hasBeenReviewed);
            if (unreviewed && !sessionStorage.getItem(`review_skipped_${unreviewed.id}`)) {
                setPendingReviewOrder({ id: unreviewed.id, ...unreviewed.data() });
                setShowReviewPopup(true);
            }
        };
        fetchLoyaltyData();
      }
    }
  }, [marketingSettings, storeId]);
    
  const[isStoreOpenNow, setIsStoreOpenNow] = useState(true);
  const [storeMessage, setStoreMessage] = useState('Verificando...');

  const [generalBanners, setGeneralBanners] = useState([]);
  const [isCatalogReady, setIsCatalogReady] = useState(false); // NOVO: Trava Anti-CLS

  const [shippingRates, setShippingRates] = useState([]);
  const[shippingFee, setShippingFee] = useState(null);
  const [deliveryAreaMessage, setDeliveryAreaMessage] = useState('');
  const [activeOrderId, setActiveOrderId] = useState(null);

  const[deferredPrompt, setDeferredPrompt] = useState(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [showiOSInstallMessage, setShowiOSInstallMessage] = useState(false);

  useEffect(() => {
      const handler = (e) => {
          e.preventDefault();
          setDeferredPrompt(e);
          if (!window.matchMedia('(display-mode: standalone)').matches) {
              setShowInstallPrompt(true);
          }
      };
      window.addEventListener('beforeinstallprompt', handler);
      return () => window.removeEventListener('beforeinstallprompt', handler);
  },[]);

  useEffect(() => {
      const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches;

      if (isIos && isSafari && !isStandalone) {
          const hasDismissediOSPrompt = localStorage.getItem('dismissediOSInstallPrompt');
          if (!hasDismissediOSPrompt) {
              setShowiOSInstallMessage(true);
          }
      }
  },[]);

  const handleInstallClick = async () => {
      if (deferredPrompt) {
          deferredPrompt.prompt();
          await deferredPrompt.userChoice;
          setDeferredPrompt(null);
          setShowInstallPrompt(false);
      }
  };

  const handleDismissiOSInstallMessage = () => {
      setShowiOSInstallMessage(false);
      localStorage.setItem('dismissediOSInstallPrompt', 'true');
  };

  useEffect(() => {
      const pixelId = marketingSettings?.integrations?.meta?.pixelId;
      if (initMetaPixel(pixelId)) trackMetaEvent(pixelId, 'PageView');
  }, [marketingSettings?.integrations?.meta?.pixelId, storeId]);

  // --- INÍCIO: SISTEMA INTEGRADO DE PIXELS E ANALYTICS (OTIMIZADO PAGESPEED 100) ---
  useEffect(() => {
      // O Googlebot (SEO) e o Lighthouse não disparam eventos de scroll/touch.
      // O cliente humano dispara no primeiro milissegundo que mexe na tela.
      let scriptsLoaded = false;

      const loadMarketingScripts = () => {
          if (scriptsLoaded) return;
          scriptsLoaded = true;

          const integrations = marketingSettings?.integrations;

          // 1. Google Tag Manager (GTM)
          if (integrations?.gtm?.containerId && !document.getElementById('gtm-script')) {
              const script = document.createElement('script');
              script.id = 'gtm-script';
              script.innerHTML = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start': new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0], j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src= 'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f); })(window,document,'script','dataLayer','${integrations.gtm.containerId}');`;
              document.head.appendChild(script);
          }

          // 3. Google Analytics 4 (GA4) e Google Ads
          // BLINDAGEM ARQUITETURAL: Ignoramos o 'measurementId' numérico do backend.
          // Buscamos a nova chave 'frontendMeasurementId' exclusiva para o gtag.js
          const rawGa4Id = integrations?.ga4?.frontendMeasurementId || storeSettings?.gaTrackingId; 
          
          // TRAVA ANTI-VAZAMENTO: Só injeta no front se realmente for um ID de Métrica válido (G-XXX)
          const ga4Id = (rawGa4Id && rawGa4Id.startsWith('G-')) ? rawGa4Id : null;
          const gadsId = integrations?.gads?.conversionId;

          if ((ga4Id || gadsId) && !document.getElementById('google-gtag-script')) {
              const script = document.createElement('script');
              script.id = 'google-gtag-script';
              script.async = true;
              // Inicializa com o primeiro ID válido encontrado
              script.src = `https://www.googletagmanager.com/gtag/js?id=${ga4Id || gadsId}`;
              document.head.appendChild(script);

              const script2 = document.createElement('script');
              script2.id = 'google-gtag-config';
              
              // BLINDAGEM DE SESSÃO MULTI-TENANT: Força o path da URL e reseta dados antigos
              let configHtml = `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  
                  // Força o escopo de página para não herdar lixo de outra loja (SPA)
                  gtag('set', 'page_path', window.location.pathname);
                  gtag('js', new Date());
              `;
              
              if (ga4Id) configHtml += ` gtag('config', '${ga4Id}', { send_page_view: true });`;
              if (gadsId) configHtml += ` gtag('config', '${gadsId}');`;
              
              script2.innerHTML = configHtml;
              document.head.appendChild(script2);
          } else if (!ga4Id && rawGa4Id && !rawGa4Id.startsWith('G-')) {
              console.warn('Velo: GA4 Front-end ignorado. A loja configurou um ID Numérico de Backend, mas falta o Measurement ID (G-).');
          }

          // 4. Contador Nativo Velo
          const registrarVisitaNativa = async () => {
              if (!storeId) return;
              const hoje = new Date().toISOString().split('T')[0];
              const visitaRef = doc(db, "stores", storeId, "analytics", hoje);
              const sessionKey = `visit_${storeId}_${hoje}`;
              if (!sessionStorage.getItem(sessionKey)) {
                  try {
                      const snap = await getDoc(visitaRef);
                      if (snap.exists()) {
                          await updateDoc(visitaRef, { pageViews: increment(1) });
                      } else {
                          await setDoc(visitaRef, { pageViews: 1, date: hoje });
                      }
                      sessionStorage.setItem(sessionKey, 'true');
                  } catch (e) { console.error("Erro Analytics Velo:", e); }
              }
          };
          registrarVisitaNativa();

          // Remove os listeners de interação após disparar
          window.removeEventListener('scroll', loadMarketingScripts);
          window.removeEventListener('mousemove', loadMarketingScripts);
          window.removeEventListener('touchstart', loadMarketingScripts);
      };

      // Dispara assim que o usuário esboçar qualquer reação na tela
      window.addEventListener('scroll', loadMarketingScripts, { once: true, passive: true });
      window.addEventListener('mousemove', loadMarketingScripts, { once: true, passive: true });
      window.addEventListener('touchstart', loadMarketingScripts, { once: true, passive: true });

      // Fallback: Se o usuário abrir e ficar olhando a tela parado por 8 segundos, carrega.
      const fallbackTimer = setTimeout(loadMarketingScripts, 8000);

      // A abertura do checkout é uma interação: carregar GA4 imediatamente,
      // sem aguardar o fallback de 8 segundos.
      if (showCheckout) loadMarketingScripts();

      return () => {
          window.removeEventListener('scroll', loadMarketingScripts);
          window.removeEventListener('mousemove', loadMarketingScripts);
          window.removeEventListener('touchstart', loadMarketingScripts);
          clearTimeout(fallbackTimer);
      };
  }, [marketingSettings?.integrations, storeSettings?.gaTrackingId, storeId, showCheckout]);
  // --- FIM: SISTEMA INTEGRADO DE PIXELS E ANALYTICS ---

  const checkoutEventSentRef = useRef(false);
  useEffect(() => {
      if (!showCheckout) {
          checkoutEventSentRef.current = false;
          return;
      }
      if (checkoutEventSentRef.current || !storeId) return;
      const { ga4Id } = getGoogleTrackingConfig(marketingSettings?.integrations, storeSettings);
      const payload = buildBeginCheckoutPayload(cart, ga4Id);
      if (!payload || typeof window.gtag !== 'function') return;

      // Envia o funil exclusivamente para a propriedade GA4 da loja atual.
      // A flag protege o mesmo checkout contra re-renderizações do React.
      window.gtag('event', 'begin_checkout', payload);
      checkoutEventSentRef.current = true;
  }, [showCheckout, cart, storeId, marketingSettings?.integrations, storeSettings?.gaTrackingId]);


  // --- INICIA A BUSCA DE DADOS DO BANCO ---
  useEffect(() => {
    const savedOrderId = localStorage.getItem('activeOrderId');
    if (savedOrderId) setActiveOrderId(savedOrderId);

    // OTIMIZAÇÃO MAX: Busca dados estáticos via getDocs + SessionStorage Cache
    const fetchStaticCatalogData = async () => {
        if (!storeId) return;
        const cacheKey = `veloStaticData_${storeId}`;
        const cachedData = sessionStorage.getItem(cacheKey);

        if (cachedData) {
           try {
                const parsed = JSON.parse(cachedData);
                // BLINDAGEM: Garante que os estados nunca sejam undefined (evita erro .length)
                setIngredients(parsed.ingredients || []);
                setAvailableCoupons(parsed.coupons || []);
                setShippingRates(parsed.shippingRates || []);
                setGeneralBanners(parsed.banners || []);
                setIsCatalogReady(true);
                return; 
            } catch (e) {
                sessionStorage.removeItem(cacheKey);
            }
        }

        try {
            const [ingSnap, coupSnap, shipSnap, banSnap] = await Promise.all([
                getDocs(query(collection(db, "ingredients"), where("storeId", "==", storeId))),
                getDocs(query(collection(db, "coupons"), where("active", "==", true), where("storeId", "==", storeId))),
                getDocs(query(collection(db, "shipping_rates"), where("storeId", "==", storeId))),
                getDocs(query(collection(db, "banners"), where("storeId", "==", storeId), where("isActive", "==", true), orderBy("order", "asc")))
            ]);

            const ings = ingSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            const coups = coupSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            const ships = shipSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            const bans = banSnap.docs.map(d => ({ id: d.id, ...d.data() }));

            setIngredients(ings);
            setAvailableCoupons(coups);
            setShippingRates(ships);
            // setGeneralBanners(bans); REMOVIDO DAQUI PARA SER EM TEMPO REAL

            // Salva na memória do navegador do cliente para não buscar de novo (Sem os banners)
            sessionStorage.setItem(cacheKey, JSON.stringify({
                ingredients: ings, coupons: coups, shippingRates: ships
            }));
        } catch (error) {
            console.error("Erro ao carregar catálogo estático:", error);
        } finally {
            setIsCatalogReady(true);
        }
    };
    
    fetchStaticCatalogData();

    // A ordem e a visibilidade definidas no painel são a fonte de verdade.
    // Não reutilizar categorias da sessão: cada loja recebe suas alterações em tempo real.
    setCategories([]);
    const unsubCategories = storeId ? onSnapshot(
        query(collection(db, "categories"), where("storeId", "==", storeId)),
        snap => setCategories(orderStoreCategories(snap.docs.map(d => ({ ...d.data(), id: d.id })))),
        error => console.error("Erro ao atualizar categorias:", error)
    ) : null;

    // --- BANNERS EM TEMPO REAL ---
    const unsubBanners = onSnapshot(
        query(collection(db, "banners"), where("storeId", "==", storeId), where("isActive", "==", true), orderBy("order", "asc")), 
        (snap) => {
            setGeneralBanners(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        }
    );

    // Mantém em tempo real APENAS o status da loja (Aberto/Fechado) e Configs
    const storeSettingsRef = doc(db, "stores", storeId);

    const unsubStoreSettings = onSnapshot(storeSettingsRef, (d) => {
      if (d.exists()) {
        const data = d.data();
        setStoreSettings(data);
        
        // 🚨 TRAVA FINANCEIRA MESTRA (SAAS)
        if (data.billingStatus === 'bloqueado') {
            setIsStoreOpenNow(false);
            setStoreMessage('Loja temporariamente suspensa. Contate o suporte.');
            return; // Aborta a leitura de horários e força a loja a ficar fechada
        }

        let finalStatus = data.isOpen; 

        if (data.isOpen && data.schedule) {
            const now = new Date();
            const currentTime = now.getHours() * 60 + now.getMinutes(); // Hora atual em minutos do dia
            
            // 1. Pega a configuração de HOJE e de ONTEM
            const todayDayId = now.getDay();
            const yesterdayDayId = todayDayId === 0 ? 6 : todayDayId - 1; // Se hoje for domingo (0), ontem foi sábado (6)

            const todayConfig = data.schedule[todayDayId];
            const yesterdayConfig = data.schedule[yesterdayDayId];

           let isOpenToday = false;
            let isOpenFromYesterday = false;

            // --- NOVO: MOTOR INTELIGENTE DE CÁLCULO DE TURNOS FRACIONADOS ---
            const checkShift = (startStr, endStr) => {
                if (!startStr || !endStr) return { isOpenToday: false, isOvernightFromYesterday: false };
                const [sH, sM] = startStr.split(':').map(Number);
                const [eH, eM] = endStr.split(':').map(Number);
                const sTime = sH * 60 + sM;
                const eTime = eH * 60 + eM;

                let openToday = false;
                let overnightYest = false;

                if (eTime <= sTime) { 
                    // Vira a madrugada (Ex: 18:00 às 04:00)
                    if (currentTime >= sTime) openToday = true; // Ainda é hoje à noite
                    if (currentTime < eTime) overnightYest = true; // Já passou da meia-noite
                } else { 
                    // Turno Normal no mesmo dia (Ex: 10:00 às 14:00)
                    if (currentTime >= sTime && currentTime < eTime) openToday = true;
                }
                return { openToday, overnightYest };
            };

            // 2. VERIFICA OS TURNOS DE HOJE
            if (todayConfig && todayConfig.open) {
                // Checa o Turno 1
                const shift1 = checkShift(todayConfig.start || '00:00', todayConfig.end || '23:59');
                if (shift1.openToday) isOpenToday = true;
                
                // Checa o Turno 2 (Se o lojista ativou)
                if (todayConfig.splitShift) {
                    const shift2 = checkShift(todayConfig.start2 || '00:00', todayConfig.end2 || '23:59');
                    if (shift2.openToday) isOpenToday = true;
                }
            }

            // 3. VERIFICA SE ALGUM TURNO DE ONTEM INVADIU A MADRUGADA DE HOJE
            if (yesterdayConfig && yesterdayConfig.open) {
                const shift1Yest = checkShift(yesterdayConfig.start || '00:00', yesterdayConfig.end || '23:59');
                if (shift1Yest.overnightYest) isOpenFromYesterday = true;

                if (yesterdayConfig.splitShift) {
                    const shift2Yest = checkShift(yesterdayConfig.start2 || '00:00', yesterdayConfig.end2 || '23:59');
                    if (shift2Yest.overnightYest) isOpenFromYesterday = true;
                }
            }

            // A loja está aberta se qualquer um dos turnos validar como positivo.
            finalStatus = isOpenToday || isOpenFromYesterday;

        } else if (data.isOpen === false) {
            finalStatus = false;
        }

        setIsStoreOpenNow(finalStatus);
        const msgAberta = data.message || 'Aberto agora!';
        const msgFechada = 'Fechado no momento.';
        setStoreMessage(finalStatus ? msgAberta : msgFechada);
        
      } else {
        setStoreSettings({ name: 'Loja Não Encontrada', storeLogoUrl: 'https://cdn-icons-png.flaticon.com/512/606/606197.png' });
        setIsStoreOpenNow(false);
        setStoreMessage('Loja Inativa ou Inexistente');
      }
    });

    const marketingSettingsRef = doc(db, "settings", storeId); 
    const unsubMarketingSettings = onSnapshot(marketingSettingsRef, (d) => {
        if (d.exists()) {
            setMarketingSettings(d.data());
        }
    });

    return () => {
        // Correção: Executa o 'unsub' apenas dos listeners que ainda usam onSnapshot em tempo real
        if (typeof unsubCategories === 'function') unsubCategories();
        if (typeof unsubStoreSettings === 'function') unsubStoreSettings(); 
        if (typeof unsubMarketingSettings === 'function') unsubMarketingSettings();
        if (typeof unsubBanners === 'function') unsubBanners(); // <-- BLINDAGEM ANTI-VAZAMENTO INJETADA AQUI
    };
  },[storeId]);

  useEffect(() => {
    if (storeSettings && storeSettings.storeLogoUrl && storeSettings.storeLogoUrl.startsWith('http')) {
      const logoUrl = storeSettings.storeLogoUrl;
      const storeNameForPWA = storeSettings.name || "Velo Delivery"; 
      const favicon = document.getElementById('dynamic-favicon');
      const appleIcon = document.getElementById('dynamic-apple-icon');
      if (favicon) favicon.href = logoUrl;
      if (appleIcon) appleIcon.href = logoUrl;
      const manifestTag = document.getElementById('manifest-tag');
      if (manifestTag) {
        const dynamicManifest = {
          "short_name": storeNameForPWA, "name": storeNameForPWA, "start_url": "/",
          "display": "standalone", "theme_color": "#1d4ed8", "background_color": "#ffffff",
          "orientation": "portrait", "scope": "/",             
          "icons":[
            { "src": logoUrl, "sizes": "192x192", "type": "image/png", "purpose": "any" },
            { "src": logoUrl, "sizes": "512x512", "type": "image/png", "purpose": "any" }
          ]
        };
        const blob = new Blob([JSON.stringify(dynamicManifest)], { type: 'application/json' });
        const manifestURL = URL.createObjectURL(blob);
        manifestTag.setAttribute('href', manifestURL);
      }
    }
  },[storeSettings.storeLogoUrl, storeSettings.name]); 

  // --- INÍCIO: INJEÇÃO DINÂMICA DE FONTE (GOOGLE FONTS) ---
  useEffect(() => {
      let fontToLoad = null; 
      
      if (storeSettings?.storeFont === 'custom' && storeSettings?.customFont) {
          fontToLoad = storeSettings.customFont;
      } else if (storeSettings?.storeFont && storeSettings?.storeFont !== 'default') {
          const predefinedFonts = {
              'modern': 'Montserrat',
              'robust': 'Oswald',
              'elegant': 'Playfair Display'
          };
          fontToLoad = predefinedFonts[storeSettings.storeFont];
      }

      if (fontToLoad) {
          const fontUrl = `https://fonts.googleapis.com/css2?family=${fontToLoad.replace(/\s+/g, '+')}:wght@300;400;500;700;900&display=swap`;
          
          let linkElement = document.getElementById('velo-dynamic-font');
          if (!linkElement) {
              linkElement = document.createElement('link');
              linkElement.id = 'velo-dynamic-font';
              linkElement.rel = 'preload';
              linkElement.as = 'style';
              linkElement.onload = function() { this.rel = 'stylesheet'; };
              document.head.appendChild(linkElement);
          }
          linkElement.href = fontUrl;
      }
  }, [storeSettings?.storeFont, storeSettings?.customFont]);

  // Função auxiliar para aplicar no Style inline da vitrine
  const getDynamicFontFamily = () => {
      // Se for a opção Padrão ou lojas antigas sem configuração, não injeta CSS extra (deixa o Tailwind agir)
      if (!storeSettings?.storeFont || storeSettings?.storeFont === 'default') return undefined;
      
      if (storeSettings?.storeFont === 'custom' && storeSettings?.customFont) return `"${storeSettings.customFont}", sans-serif`;
      
      const fonts = {
          'modern': '"Montserrat", sans-serif',
          'robust': '"Oswald", sans-serif',
          'elegant': '"Playfair Display", serif'
      };
      return fonts[storeSettings?.storeFont];
  };
  // --- FIM: INJEÇÃO DINÂMICA DE FONTE ---

  useEffect(() => {
    const cep = customer.cep.replace(/\D/g, '');
    if (cep.length !== 8) { setCepError(''); return; }

    const fetchDeliveryInfo = async () => {
      setIsCepLoading(true); setCepError(''); setShippingFee(null); setDeliveryAreaMessage('');
      
      try {
        const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
        const data = await response.json();
        if (data.erro) throw new Error("CEP não encontrado.");
        
        setCustomer(c => ({...c, street: data.logradouro, neighborhood: data.bairro, city: data.localidade, state: data.uf}));
        
        const storeLat = storeSettings?.lat;
        const storeLng = storeSettings?.lng;
        const zones = storeSettings?.delivery_zones ||[];
        const GOOGLE_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

        let distanceCalculated = false;

        if (storeLat && storeLng && zones.length > 0 && GOOGLE_API_KEY) {
                    try {
                        // 🚨 BLINDAGEM DO GOOGLE MAPS: Formato internacional perfeito para evitar 
                        // que o Google confunda o bairro "Campinas" (SC) com a cidade "Campinas" (SP).
                        // Omitimos o bairro e usamos apenas Rua, Cidade - UF, CEP, Pais
                        const addressString = encodeURIComponent(`${data.logradouro}, ${data.localidade} - ${data.uf}, ${cep}, Brasil`);
                        const geoRes = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${addressString}&key=${GOOGLE_API_KEY}`);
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
                                                                        origins: [{ lat: storeLat, lng: storeLng }],
                                                                        destinations: [{ lat: customerLat, lng: customerLng }],
                                                                        travelMode: 'DRIVING'
                                                                    }, (res, status) => {
                                                                        if (status === 'OK' && res.rows[0].elements[0].status === 'OK') {
                                                                            resolve(res.rows[0].elements[0].distance.value / 1000);
                                                                        } else {
                                                                            reject('Falha ao calcular rota real');
                                                                        }
                                                                    });
                                                                });
                                                            } else {
                                                                throw new Error("Google Maps JS API indisponível.");
                                                            }
                                                        } catch (err) {
                                                            console.warn("Distance Matrix falhou no PDV. Usando fallback de linha reta + 30% de penalidade.", err);
                                                            const straightLine = calculateDistance(storeLat, storeLng, customerLat, customerLng);
                                                            if (straightLine !== null) distanceKm = straightLine * 1.3;
                                                        }
                            
                            if (distanceKm !== null) {
                                distanceCalculated = true;
                                setDeliveryDistance(distanceKm);
                                const matchedZone = [...zones]
                                    .sort((a, b) => a.radius_km - b.radius_km)
                                    .find(z => distanceKm <= z.radius_km);

                                if (matchedZone) {
                                    // 🚨 BLINDAGEM DO NaN: Se o lojista digitou 5,99 com vírgula, trocamos por ponto na marra.
                                    const safeFee = parseFloat(String(matchedZone.fee).replace(',', '.'));
                                    
                                    setShippingFee(safeFee);
                                    setDeliveryAreaMessage(`Taxa de Entrega: R$ ${safeFee.toFixed(2)}`);
                                    return; 
                                } else {
                            throw new Error("Distância fora da área máxima de cobertura por KM.");
                        }
                    }
                } else {
                    console.error("ERRO GOOGLE MAPS API:", geoData.status, geoData.error_message);
                    if (geoData.status === "REQUEST_DENIED") {
                        alert("⚠️ AVISO PARA O LOJISTA: O frete falhou porque a 'Geocoding API' do Google não está ativada no seu Google Cloud Platform, ou a chave API está restrita.");
                    }
                }
            } catch (geoError) {
                console.warn("Falha no cálculo por KM, caindo para fallback (CEP).", geoError);
            }
        }

        const currentCepNum = parseInt(cep); 
        const foundRate = shippingRates.find(rate => {
            // 1. BLINDAGEM DE FAIXA DE CEP (Preenche zeros e ignora traços)
            if (rate.cepStart && rate.cepEnd) {
                let startStr = String(rate.cepStart).replace(/\D/g, '');
                let endStr = String(rate.cepEnd).replace(/\D/g, '');
                
                if (startStr && endStr) {
                    startStr = startStr.padEnd(8, '0'); // vira 88100000 se o lojista botou só 88100
                    endStr = endStr.padEnd(8, '9');     // vira 88100999
                    
                    const start = parseInt(startStr);
                    const end = parseInt(endStr);
                    if (currentCepNum >= start && currentCepNum <= end) return true;
                }
            }
            
            // 2. BLINDAGEM DE NOME DE BAIRRO E CIDADE (Ignora acentos e maiúsculas/minúsculas)
            const removeAcentos = (str) => str ? String(str).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim() : "";
            
            const rateName = removeAcentos(rate.neighborhood);
            const viaCepBairro = removeAcentos(data.bairro);
            const viaCepCidade = removeAcentos(data.localidade);

            if (rateName) {
                if (rateName === viaCepBairro || rateName === viaCepCidade) return true;
                if (viaCepBairro && (viaCepBairro.includes(rateName) || rateName.includes(viaCepBairro))) return true;
            }
            
            return false;
        });

        if (foundRate) {
          setShippingFee(Number(foundRate.fee));
          setDeliveryAreaMessage(`Entrega para ${foundRate.neighborhood}: R$ ${Number(foundRate.fee).toFixed(2)}`);
        } else {
          setShippingFee(null); 
          setDeliveryAreaMessage("Fora da área de entrega."); 
          setCepError(distanceCalculated ? "Fora da área de cobertura por KM e sem taxa fixa." : "Região não atendida.");
        }

     } catch (error) { 
          setCepError(error.message); 
          setCustomer(c => ({ ...c, street: '', neighborhood: '' })); 
          setDeliveryDistance(null);
      } finally {
          setIsCepLoading(false); 
      }
    };

    const handler = setTimeout(() => fetchDeliveryInfo(), 600);
    return () => clearTimeout(handler);
  },[customer.cep, shippingRates, storeSettings]);
// --- INÍCIO: TRAVA DE HORÁRIO EM TEMPO REAL ---
  const checkRealTimeStoreStatus = () => {
      // Se o lojista fechou no botão manual ou foi bloqueado por falta de pagamento
      if (!storeSettings || storeSettings.isOpen === false || storeSettings.billingStatus === 'bloqueado') return false;
      if (!storeSettings.schedule) return storeSettings.isOpen;

      const now = new Date();
      const currentTime = now.getHours() * 60 + now.getMinutes();
      
      const todayDayId = now.getDay();
      const yesterdayDayId = todayDayId === 0 ? 6 : todayDayId - 1;

      const todayConfig = storeSettings.schedule[todayDayId];
      const yesterdayConfig = storeSettings.schedule[yesterdayDayId];

      let isOpenToday = false;
      let isOpenFromYesterday = false;

      const checkShift = (startStr, endStr) => {
          if (!startStr || !endStr) return { openToday: false, overnightYest: false };
          const [sH, sM] = startStr.split(':').map(Number);
          const [eH, eM] = endStr.split(':').map(Number);
          const sTime = sH * 60 + sM;
          const eTime = eH * 60 + eM;

          let openToday = false;
          let overnightYest = false;

          if (eTime <= sTime) { 
              if (currentTime >= sTime) openToday = true; 
              if (currentTime < eTime) overnightYest = true; 
          } else { 
              if (currentTime >= sTime && currentTime < eTime) openToday = true;
          }
          return { openToday, overnightYest };
      };

      if (todayConfig && todayConfig.open) {
          const shift1 = checkShift(todayConfig.start || '00:00', todayConfig.end || '23:59');
          if (shift1.openToday) isOpenToday = true;
          if (todayConfig.splitShift) {
              const shift2 = checkShift(todayConfig.start2 || '00:00', todayConfig.end2 || '23:59');
              if (shift2.openToday) isOpenToday = true;
          }
      }

      if (yesterdayConfig && yesterdayConfig.open) {
          const shift1Yest = checkShift(yesterdayConfig.start || '00:00', yesterdayConfig.end || '23:59');
          if (shift1Yest.overnightYest) isOpenFromYesterday = true;
          if (yesterdayConfig.splitShift) {
              const shift2Yest = checkShift(yesterdayConfig.start2 || '00:00', yesterdayConfig.end2 || '23:59');
              if (shift2Yest.overnightYest) isOpenFromYesterday = true;
          }
      }

      return isOpenToday || isOpenFromYesterday;
  };
  // --- FIM: TRAVA DE HORÁRIO EM TEMPO REAL ---
  const addToCart = (p, quantity = 1, isUpsell = false, confirmedWeight = false) => {
    if (isWeightedProduct(p) && !confirmedWeight) {
      setWeightProduct(p);
      setWeightInput(String(getMinWeightGrams(p)));
      setWeightInputUnit('g');
      setWeightError('');
      return;
    }
    if (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0) return;

    // Verifica a hora EXATA do clique (Permite que o Garçom fure a regra se precisar)
    const isReallyOpen = checkRealTimeStoreStatus();
    if (!isReallyOpen && !isWaiterMode) { 
        alert("O horário de atendimento encerrou. A loja encontra-se fechada agora."); 
        window.location.reload(); // Recarrega a página para atualizar o status visual
        return; 
    }
    
    if (p.stock !== undefined && Number(p.stock) <= 0) {
        alert(`O produto ${p.name} está esgotado!`); 
        return; 
    }

    setCart(prev => {
      const existingItem = prev.find(i => i.id === p.id);
      let newQuantity = Number(quantity);

      if (existingItem) {
        newQuantity = Math.round((newQuantity + Number(existingItem.quantity)) * 1000) / 1000;
      }
      if (isWeightedProduct(p)) {
        const error = validateWeight(p, Math.round(Number(quantity) * 1000), Number(existingItem?.quantity || 0));
        if (error) {
          return prev;
        }
      }

      if (p.stock !== undefined && (newQuantity > Number(p.stock))) {
              alert(`⚠️ Desculpe, só temos ${isWeightedProduct(p) ? formatWeight(Number(p.stock)) : `${p.stock} unidades`} de ${p.name} disponíveis no momento.`);
              return prev; 
          }

          // === 🚨 TRAVA DE ESTOQUE DA FICHA TÉCNICA (INSUMOS) AO CLICAR EM COMPRAR ===
          if (p.consumedIngredients && p.consumedIngredients.length > 0) {
              let stockError = '';
              p.consumedIngredients.forEach(ci => {
                  const ingMem = ingredients.find(ing => ing.id === ci.ingredientId);
                  if (ingMem) {
                      let usedSoFar = 0;
                      // Soma quanto desse insumo já tem no carrinho
                      prev.forEach(mc => {
                          if (mc.consumedIngredients) {
                              mc.consumedIngredients.forEach(mci => {
                                  if (mci.ingredientId === ci.ingredientId) {
                                      usedSoFar += Number(mc.quantity) * Number(mci.qty);
                                  }
                              });
                          }
                      });
                      
                      // Calcula o que precisa AGORA: O que já tá no carrinho + a quantidade nova clicada
                      const neededNow = usedSoFar + (quantity * Number(ci.qty));
                      if (Number(ingMem.stock || 0) < neededNow) {
                          stockError = `Infelizmente acabou o estoque de "${ingMem.name}" (Restam: ${ingMem.stock} ${ingMem.unit}).`;
                      }
                  }
              });
              if (stockError) {
                  // O setTimeout evita conflito visual do React ao bloquear a adição
                  setTimeout(() => alert(`⚠️ ITEM ESGOTADO:\n\n${stockError}`), 10);
                  return prev; // Bloqueia a adição ao carrinho
              }
          }
          // =======================================================================
          
          // 1. PRIMEIRO: Calculamos o preço final (A CORREÇÃO ESTÁ AQUI)
      const finalPricePerUnit = getPriceWithQuantityDiscount(p, newQuantity);

      // 2. SEGUNDO: Disparamos os Pixels (Agora a variável finalPricePerUnit já existe!)
      if (window.fbq) { 
          trackMetaEvent(marketingSettings?.integrations?.meta?.pixelId, 'AddToCart', { content_name: p.name, content_ids: [p.id], value: finalPricePerUnit, currency: 'BRL' });
      }
      if (typeof window.gtag === 'function') {
          const { ga4Id } = getGoogleTrackingConfig(marketingSettings?.integrations, storeSettings);
          const payload = buildAddToCartPayload(p, quantity, finalPricePerUnit, ga4Id);
          if (payload) window.gtag('event', 'add_to_cart', payload);
      }

      // 3. TERCEIRO: Atualizamos o carrinho marcando a flag do Upsell
      if (existingItem) {
          return prev.map(i => i.id === p.id ? { ...i, quantity: newQuantity, price: finalPricePerUnit, catalogBasePrice: Number(p.price), promotionOriginalPrice: Number(p.promotionOriginalPrice ?? p.promotionalPrice), promotionStartAt: p.promotionStartAt || '', promotionEndAt: p.promotionEndAt || '', isUpsell: i.isUpsell || isUpsell } : i);
      } else {
          return [...prev, { ...p, quantity: newQuantity, price: finalPricePerUnit, catalogBasePrice: Number(p.price), isUpsell, promotionWasActiveAtAdd: effectivePromoPrice(p) > 0 }];
      }
    });

    // 4. QUARTO: GATILHO DA EXPERIÊNCIA DE COMPRA (Direto pro Carrinho)
    if (storeSettings?.addToCartBehavior === 'redirect') {
        setShowCheckout(true);
    }
  };

  const updateQuantity = (productId, amount) => {
    draftOrderIdRef.current = null; // Limpa o rascunho de pedido
    setCart(prevCart => {
        return prevCart.map(item => {
            if (item.id === productId) {
                const newQuantity = Math.round((Number(item.quantity) + Number(amount)) * 1000) / 1000;
                if (newQuantity <= 0 || (isWeightedProduct(item) && Math.round(newQuantity * 1000) < getMinWeightGrams(item))) return null;

                const productOriginal = products.find(p => p.id === productId);

                if (amount > 0 && productOriginal && productOriginal.stock !== undefined) {
                    if (newQuantity > Number(productOriginal.stock)) {
                        alert(`⚠️ Limite atingido! Temos apenas ${isWeightedProduct(productOriginal) ? formatWeight(Number(productOriginal.stock)) : `${productOriginal.stock} unidades`} de ${productOriginal.name}.`);
                        return item; 
                    }
                }

                // === 🚨 TRAVA DE ESTOQUE DA FICHA TÉCNICA (INSUMOS) NO BOTÃO + ===
                if (amount > 0 && productOriginal && productOriginal.consumedIngredients?.length > 0) {
                    let stockError = '';
                    productOriginal.consumedIngredients.forEach(ci => {
                        const ingMem = ingredients.find(ing => ing.id === ci.ingredientId);
                        if (ingMem) {
                            let usedSoFar = 0;
                            // Soma quanto já tem do insumo no carrinho todo
                            prevCart.forEach(mc => {
                                if (mc.consumedIngredients) {
                                    mc.consumedIngredients.forEach(mci => {
                                        if (mci.ingredientId === ci.ingredientId) {
                                            usedSoFar += Number(mc.quantity) * Number(mci.qty);
                                        }
                                    });
                                }
                            });
                            
                            // Adiciona apenas +1 da quantidade de clique
                            const neededNow = usedSoFar + (amount * Number(ci.qty));
                            if (Number(ingMem.stock || 0) < neededNow) {
                                stockError = `Acabou o estoque de "${ingMem.name}" (Restam: ${ingMem.stock} ${ingMem.unit}).`;
                            }
                        }
                    });
                    if (stockError) {
                        setTimeout(() => alert(`⚠️ LIMITE ATINGIDO:\n\n${stockError}`), 10);
                        return item; // Impede que o número aumente no carrinho
                    }
                }
                // =======================================================================

                const priceWithDiscount = productOriginal ? getPriceWithQuantityDiscount(productOriginal, newQuantity) : item.price;
                return { ...item, quantity: newQuantity, price: priceWithDiscount };
            }
            return item;
        }).filter(item => item !== null);
    });
  };

  const removeFromCart = (pid) => {
      draftOrderIdRef.current = null; // Limpa o rascunho de pedido
      setCart(p => p.filter(i => i.id !== pid));
  };

  const subtotal = cart.reduce((acc, i) => acc + (Number(i.price || 0) * Number(i.quantity || 0)), 0);
  const freeShippingThreshold = Number(storeSettings.freeShippingThreshold || 0);
  const isFreeShipping = freeShippingThreshold > 0 && subtotal >= freeShippingThreshold;
  const isPickup = customer.deliveryMethod === 'pickup';
  // Zera o frete se for Modo Garçom, Retirada na Loja ou Autoatendimento na Mesa
  const finalShippingFee = (isFreeShipping || isWaiterMode || isPickup || tableSession) ? 0 : Number(shippingFee || 0);
  
  // LÓGICA DINÂMICA DE DESCONTO (Recalcula na hora para evitar descontos congelados/fantasmas)
  let actualDiscountAmount = 0;
  if (appliedCoupon) {
      const eligibleItems = cart.filter(item => !appliedCoupon.applicableProducts || appliedCoupon.applicableProducts.length === 0 || appliedCoupon.applicableProducts.includes(item.id));
      const eligibleSubtotal = eligibleItems.reduce((acc, i) => acc + (Number(i.price) * Number(i.quantity)), 0);

      if (eligibleSubtotal >= Number(appliedCoupon.minimumOrderValue || 0)) {
          if (appliedCoupon.type === 'percentage') actualDiscountAmount = eligibleSubtotal * (appliedCoupon.value / 100);
          else if (appliedCoupon.type === 'fixed_amount') actualDiscountAmount = Math.min(appliedCoupon.value, eligibleSubtotal);
          else if (appliedCoupon.type === 'free_shipping') actualDiscountAmount = finalShippingFee;
          else if (appliedCoupon.type === 'bogo_50') {
              eligibleItems.forEach(item => {
                  actualDiscountAmount += Math.floor(item.quantity / 2) * (item.price * 0.5);
              });
          }
      }
  }
  
  const baseTotal = Number(subtotal) + finalShippingFee - actualDiscountAmount;
  // Cálculo do Cashback dinâmico: Não pode abater mais do que o total do pedido.
  const cashbackDiscount = (marketingSettings?.gamification?.cashback && useCashback) ? Math.min(cashbackBalance, baseTotal) : 0;
  
  // --- INÍCIO: CÁLCULO DE DESCONTO MVP TOKENIZAÇÃO (1 VELO = R$ 1,00) ---
  const solanaDiscount = (storeSettings?.isTokenMVPActive && useSolanaTokens) ? Math.min(solanaBalance, baseTotal - cashbackDiscount) : 0;
  const finalTotal = baseTotal - cashbackDiscount - solanaDiscount;
  // --- FIM: CÁLCULO DE DESCONTO MVP TOKENIZAÇÃO ---

  const applyCoupon = async (autoCode = null) => {
    const codeToUse = typeof autoCode === 'string' ? autoCode : couponCode;
    
    setCouponError(''); setDiscountAmount(0); setAppliedCoupon(null);
    if (!codeToUse) { setCouponError('Por favor, digite um código de cupom.'); return; }
    
    const coupon = availableCoupons.find(c => c.code.toUpperCase() === codeToUse.toUpperCase());
    if (!coupon) { setCouponError('Cupom inválido ou não encontrado.'); return; }
    if (!coupon.active) { setCouponError('Este cupom não está ativo.'); return; }
    
    const now = new Date();
    if (coupon.expirationDate && new Date(coupon.expirationDate) < now) { setCouponError('Este cupom expirou pela data limite.'); return; }

    // NOVO: Validação de Recorrência (Dia/Hora)
    if (!isWithinRecurringSchedule(coupon.recurringDay, coupon.recurringStart, coupon.recurringEnd)) {
        setCouponError('Este cupom não está disponível neste dia/horário.'); 
        return; 
    }
    if (coupon.usageLimit && coupon.currentUsage >= coupon.usageLimit) { setCouponError('Este cupom atingiu o limite máximo de usos.'); return; }

    if (coupon.userUsageLimit) {
        const customerPhone = localStorage.getItem('customerPhone');
        if (customerPhone) {
            const customerOrdersWithCouponQuery = query(collection(db, "orders"), where("customerPhone", "==", customerPhone), where("couponCode", "==", coupon.code), where("status", "==", "completed"), where("storeId", "==", storeId));
            const snapshot = await getDocs(customerOrdersWithCouponQuery);
            if (snapshot.size >= coupon.userUsageLimit) { setCouponError('Você já usou este cupom o número máximo de vezes.'); return; }
        }
    }

    if (coupon.firstPurchaseOnly) {
        const customerPhone = localStorage.getItem('customerPhone');
        if (customerPhone) {
            const customerTotalOrdersQuery = query(collection(db, "orders"), where("customerPhone", "==", customerPhone), where("status", "==", "completed"), where("storeId", "==", storeId));
            const snapshot = await getDocs(customerTotalOrdersQuery);
            if (snapshot.size > 0) { setCouponError('Este cupom é válido apenas para a primeira compra.'); return; }
        }
    }

    if (coupon.minimumOrderValue > subtotal) { setCouponError(`Valor mínimo do pedido para este cupom é R$ ${coupon.minimumOrderValue.toFixed(2)}.`); return; }

    let calculatedDiscount = 0;

    // 1. Isola os itens do carrinho que têm direito ao cupom
    const eligibleItems = cart.filter(item => 
        !coupon.applicableProducts || 
        coupon.applicableProducts.length === 0 || 
        coupon.applicableProducts.includes(item.id)
    );

    const eligibleSubtotal = eligibleItems.reduce((acc, i) => acc + (Number(i.price) * Number(i.quantity)), 0);

    // Se o cliente tentar usar o cupom em itens que não participam da promoção
    if (eligibleSubtotal === 0 && coupon.applicableProducts?.length > 0) {
        setCouponError('Este cupom não é válido para os itens atuais no seu carrinho.');
        return;
    }

    // 2. Calcula baseado no Tipo de Cupom
    if (coupon.type === 'percentage') { 
        calculatedDiscount = eligibleSubtotal * (coupon.value / 100);
    } 
    else if (coupon.type === 'fixed_amount') { 
        // Desconto fixo nunca pode ser maior que o subtotal dos itens elegíveis
        calculatedDiscount = Math.min(coupon.value, eligibleSubtotal); 
    } 
    else if (coupon.type === 'free_shipping') {
        if (customer.deliveryMethod === 'pickup') {
            setCouponError('Este cupom não se aplica a Retirada no Balcão.');
            return;
        }
        if (!shippingFee || shippingFee <= 0) {
            setCouponError('Não há taxa de entrega para ser descontada neste endereço.');
            return;
        }
        calculatedDiscount = Number(shippingFee);
    }
    else if (coupon.type === 'bogo_50') {
        // LÓGICA DO 2º ITEM COM 50% OFF (Compre 1, o 2º igual sai pela metade)
        eligibleItems.forEach(item => {
            // Verifica quantos "pares" do mesmo item o cliente comprou
            const pares = Math.floor(item.quantity / 2);
            // Para cada par, 1 item recebe 50% de desconto
            calculatedDiscount += pares * (item.price * 0.5);
        });

        if (calculatedDiscount === 0) {
            setCouponError('Adicione pelo menos 2 unidades do mesmo produto participante para ganhar o 2º com 50% OFF.');
            return;
        }
    }

    setAppliedCoupon(coupon); 
    setDiscountAmount(calculatedDiscount); 
    setCouponError('✅ Cupom aplicado com sucesso!');
  };

  // Bloqueia checkout quando uma oferta mudou desde a montagem do carrinho.
  const ensurePromotionalPricesCurrent = () => {
    let mismatch = false;
    const updated = cart.map(item => {
      if (item.isReward || !item.promotionStartAt || !item.promotionEndAt) return item;
      const customized = item.cartItemId && item.cartItemId !== item.id;
      if (customized) {
        if (item.promotionWasActiveAtAdd && promotionStatus(item) !== 'active') mismatch = true;
        return item; // Adicionais devem ser escolhidos novamente pelo cliente.
      }
      const expectedPrice = getPriceWithQuantityDiscount(item, item.quantity);
      if (Math.abs(Number(item.price) - expectedPrice) > 0.009) {
        mismatch = true;
        return { ...item, price: expectedPrice, promotionalPrice: effectivePromoPrice(item) };
      }
      return item;
    });
    if (mismatch) {
      setCart(updated);
      draftOrderIdRef.current = null;
      alert('O período da promoção mudou e o carrinho foi atualizado. Confira o novo total antes de confirmar. Para produtos com adicionais, remova-os e escolha novamente.');
      return false;
    }
    return true;
  };

  const finalizeOrder = async () => {
    if (isFinalizing) return; 

    // Verifica a hora EXATA do clique antes de enviar pro banco de dados
    const isReallyOpen = checkRealTimeStoreStatus();
    if (!isReallyOpen && !isWaiterMode) { 
        alert("O horário de atendimento encerrou. Não é possível concluir este pedido agora."); 
        window.location.reload(); // Recarrega a página para o cliente ver que fechou
        return; 
    }

    // Trava de segurança: Obriga o cliente a selecionar como vai pagar
    if (!customer.payment) {
        return alert("Por favor, selecione uma forma de pagamento para continuar.");
    }
    
   // Validação condicional: Garçom x Delivery Padrão x Retirada
    const isPickup = customer.deliveryMethod === 'pickup';
    
    if (isWaiterMode) {
        if (!customer.name || !tableNumber) return alert("Preencha o nome do cliente e o número da mesa.");
    } else if (tableSession) {
        if (!customer.name || !customer.phone) return alert("Preencha seu nome e WhatsApp para identificação da mesa.");
        if (!customer.payment) return alert("Por favor, selecione uma forma de pagamento para continuar.");
    } else {
        if (!customer.name || !customer.phone) return alert("Preencha seu nome e WhatsApp.");
        
        

        if (!isPickup && (!customer.cep || !customer.street || !customer.number)) return alert("Preencha o endereço de entrega completo.");
        if (!isPickup && shippingFee === null) return alert("Frete não calculado. Verifique se sua região é atendida.");
        if (!customer.payment) return alert("Por favor, selecione uma forma de pagamento para continuar.");
    }

   if (cart.length === 0) return alert("Carrinho vazio!");
   if (!ensurePromotionalPricesCurrent()) return;

    // Trava de Valor Mínimo de Pedido
    if (!isWaiterMode && storeSettings?.minOrderValue > 0) {
        if (subtotal < storeSettings.minOrderValue) {
            setIsFinalizing(false);
            return alert(`⚠️ O valor mínimo para pedidos é R$ ${storeSettings.minOrderValue.toFixed(2)}. Adicione mais itens ao carrinho.`);
        }
    }

  const hasOnlinePayments = (STRIPE_ENABLED && storeSettings?.stripeConnectId) || marketingSettings?.integrations?.mercadopago?.accessToken;
    if (!isWaiterMode && !hasOnlinePayments &&['pix', 'cartao', 'voucherOnline'].includes(customer.payment)) {
        setIsFinalizing(false);
        return alert("Por favor, selecione uma das formas de pagamento disponíveis abaixo para a entrega.");
    }

    if (submitLock.current) return; // Bloqueia toques duplos imediatamente
    submitLock.current = true;
    setIsFinalizing(true); 
    const fullAddress = `${customer.street}, ${customer.number} - ${customer.neighborhood}`;
    
    try {
      const sanitizedCart = cart.map(item => ({ ...item, observation: item.observation || "" }));
      
      // NOVO: Extrai apenas os itens comprados pela vitrine de Upsell para o painel Financeiro
// NOVO: Cálculo rigoroso e blindado do Upsell (Compre Junto)
const upsellTotal = sanitizedCart.filter(i => i.isUpsell === true).reduce((acc, i) => {
    const itemPrice = Number(i.price) || 0;
    const itemQty = Number(i.quantity) || 1;
    return acc + (itemPrice * itemQty);
}, 0);

      // NOVO: Se o cliente estiver tentando de novo após um erro, reaproveita o mesmo ID para não duplicar!
      if (!draftOrderIdRef.current) {
          draftOrderIdRef.current = doc(collection(db, "orders")).id;
      }
      const orderId = draftOrderIdRef.current;
      const newOrderRef = doc(db, "orders", orderId);

     // No modo Garçom, força o envio direto e ignora o Gateway para não travar
      const isOfflinePayment = isWaiterMode ||['dinheiro', 'motoboy_card', 'offline_credit_card', 'offline_pix', 'cardPickup', 'cashPickup', 'voucherDelivery', 'voucherPickup'].includes(customer.payment);

    const orderData = {
        metaTracking: getMetaContext(marketingSettings?.integrations?.meta?.pixelId),
        googleTracking: getGoogleTrackingConfig(marketingSettings?.integrations, storeSettings),
        customerName: customer.name || "", 
        customerAddress: isWaiterMode ? `Mesa ${tableNumber}` : (isPickup ? "Retirada no Balcão" : (fullAddress || "")), 
        customerPhone: customer.phone || "",
        ...(storeId === 'csi' && !isWaiterMode && !tableSession
          ? buildCsiCheckoutConsent({ storeId, marketingOptIn: csiMarketingOptIn, adultConfirmed: csiAdultConfirmed })
          : {}),
        customerCpf: "", // <--- CPF LIMPO SALVO AQUI
        paymentMethod: customer.payment || "", 
        paymentStatus: isOfflinePayment ? 'pending_on_delivery' : 'pending',
        customerChangeFor: customer.payment === 'dinheiro' ? (customer.changeFor || "") : "",
        items: sanitizedCart,
        subtotal: subtotal || 0,
        shippingFee: (isWaiterMode || isPickup || tableSession) ? 0 : (shippingFee || 0),
        total: finalTotal || 0, 
        status: 'pending', // CORREÇÃO: O pedido sempre nasce como 'pending' no kanban para não quebrar a tela de rastreio
        createdAt: serverTimestamp(),
        storeId: storeId || "",
upsellTotal: upsellTotal, // CHAVE SEGREGADA NOVA E BLINDADA
upsellAmount: upsellTotal, // Mantido por retrocompatibilidade com painéis antigos
        // Adicionando as TAGs para o Modo Garçom e Retirada:
        tipo: (isWaiterMode || tableSession) ? "local" : (isPickup ? "retirada" : "delivery"),
        mesa: isWaiterMode ? tableNumber : (tableSession ? tableSession : null),
        orderType: tableSession ? "mesa_qrcode" : (isWaiterMode ? "garcom" : (isPickup ? "retirada" : "delivery")),
        waiterName: isWaiterMode ? waiterName : null,
        // Gamificação Info:
        usedCashback: cashbackDiscount > 0 ? cashbackDiscount : 0,
        usedSolanaTokens: solanaDiscount > 0 ? solanaDiscount : 0, // NOVO: MVP TOKENIZAÇÃO
        referredBy: localStorage.getItem('veloReferredBy') || null,
        affiliateId: localStorage.getItem('veloAffiliateId') || null, // MOTOR DE RASTREIO INFLUENCERS
        // --- DADOS DE FLORICULTURA / PRESENTE ---
        recipientName: customer.recipientName || null,
        recipientPhone: customer.recipientPhone || null,
        giftMessage: customer.giftMessage || null,
        isAnonymous: customer.isAnonymous || false,
        scheduledDate: customer.scheduledDate || null,
        scheduledTime: customer.scheduledTime || null
      };

      if (appliedCoupon) {
        orderData.couponCode = appliedCoupon.code || "";
        orderData.discountAmount = (appliedCoupon.type === 'free_shipping') ? finalShippingFee : (discountAmount || 0);
      }

      // === 🚨 NOVA LÓGICA: VALIDAÇÃO E BAIXA DE INSUMOS DA FICHA TÉCNICA ===
      
      // 1. Soma todos os insumos que esse carrinho vai consumir
      const requiredIngredients = {};
      sanitizedCart.forEach(cartItem => {
          if (cartItem.consumedIngredients && cartItem.consumedIngredients.length > 0) {
              cartItem.consumedIngredients.forEach(ci => {
                  if (!requiredIngredients[ci.ingredientId]) {
                      requiredIngredients[ci.ingredientId] = 0;
                  }
                  requiredIngredients[ci.ingredientId] += Number(cartItem.quantity) * Number(ci.qty);
              });
          }
      });

      const ingredientIds = Object.keys(requiredIngredients);
      if (ingredientIds.length > 0) {
          let hasStockError = false;
          let stockErrorMsg = '';

          // 2. Consulta o estoque real no banco ANTES de fechar a compra
          for (const ingId of ingredientIds) {
              const ingSnap = await getDoc(doc(db, "ingredients", ingId));
              if (ingSnap.exists()) {
                  const ingData = ingSnap.data();
                  const currentStock = Number(ingData.stock || 0);
                  
                  if (currentStock < requiredIngredients[ingId]) {
                      hasStockError = true;
                      stockErrorMsg = `O ingrediente "${ingData.name}" está esgotado (Restam: ${currentStock} ${ingData.unit}).`;
                      break;
                  }
              }
          }

          // 3. Trava de Segurança (Igual iFood)
          if (hasStockError) {
              setIsFinalizing(false);
              submitLock.current = false;
              return alert(`⚠️ ESTOQUE INSUFICIENTE:\n\n${stockErrorMsg}\n\nPor favor, remova este item do carrinho ou contate a loja.`);
          }
      }

      // 4. Pausa de Meta Ads (A baixa de estoque do Firebase no FrontEnd foi removida para evitar erro de permissão)
      sanitizedCart.forEach(cartItem => {
          if (cartItem.stock !== undefined && cartItem.stock !== null && cartItem.stock !== '') {
              // 🛑 GATILHO DE PROTEÇÃO DE BOLSO (META ADS AUTO-PAUSE)
              // Desliga a campanha silenciosamente se o cliente comprar as últimas unidades
              if (cartItem.metaCampaignId && (Number(cartItem.stock) - Number(cartItem.quantity) <= 0)) {
                  fetch('/api/meta-pause-campaign', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ storeId: storeId, productId: cartItem.id })
                  }).catch(e => console.error("Aviso: Falha ao tentar auto-pausar campanha Meta.", e));
              }
          }
      });
      // =========================================================


      // ======================================================================
      // 🚀 1. BYPASS SUPREMO (WEB3): PAGAMENTO 100% COM TOKEN VFOOD
      // Se o saldo cobrir todo o pedido, pulamos gateway, cartão e maquininha!
      // ======================================================================
      if (finalTotal === 0 && solanaDiscount > 0) {
          try {
              const bypassOrderData = {
                  ...orderData,
                  paymentMethod: 'vfood_token',
                  paymentStatus: 'paid',
                  status: 'preparing', // Manda direto pra cozinha
                  paidAt: serverTimestamp()
              };
              
              await setDoc(newOrderRef, bypassOrderData);

              // Compra com tokens: só mede conversão após confirmar a baixa do saldo.
              const cleanPhone = customer.phone.replace(/\D/g, '');
              await updateDoc(doc(db, "wallets", `${storeId}_${cleanPhone}`), { 
                  solanaTokenBalance: increment(-solanaDiscount) 
              });
              trackGooglePurchase({ ...bypassOrderData, id: orderId });
              trackMetaPurchase(orderId, bypassOrderData);

              // Limpeza de Rascunhos e Abandono
              try { 
                  const vId = localStorage.getItem('veloVisitorId');
                  if(vId) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${vId}`));
                  if(customer.phone) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${cleanPhone}`)); 
              } catch(e){}
              
              localStorage.setItem('activeOrderId', orderId);
              setActiveOrderId(orderId);
              draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false);
              
              // Dispara direto pra tela de Sucesso sem chamar nenhuma API bancária!
              window.location.href = `/track/${orderId}?payment=success&bypassed=true`;
              return; // 🛑 INTERROMPE O FLUXO: Nenhum Gateway será chamado!
          } catch (err) {
              alert("Erro ao processar pagamento com Tokens. Tente novamente.");
              setIsFinalizing(false); submitLock.current = false;
              return;
          }
      }

      // ======================================================================
      // 🚀 2. GATILHO DE CASHBACK WEB3 (PREPARO DO PAYLOAD)
      // Disparado nas compras mistas em que o cliente GASTOU dinheiro real
      // ======================================================================
      const triggerWeb3Reward = async () => {
          if (storeSettings?.isTokenMVPActive && finalTotal > 0) {
              const rewardPayload = {
                  storeId: storeId,
                  customerPhone: customer.phone.replace(/\D/g, ''),
                  orderId: orderId,
                  amountSpent: finalTotal // O backend usará isso para calcular (Ex: finalTotal / 10)
              };
              // Esse payload está isolado e pronto. A chamada real deverá ser feita pelo 
              // seu Webhook do MP/VeloPay ou na rota /track quando o pagamento confirmar.
              console.log("📦 Payload de Recompensa Web3 Preparado e Aguardando Gateway:", rewardPayload);
              return rewardPayload;
          }
      };

      if (isOfflinePayment) {
          await setDoc(newOrderRef, orderData);
          if (!isWaiterMode) {
            trackGooglePurchase({ ...orderData, id: orderId });
            trackMetaPurchase(orderId, orderData);
          }

          // Se for pagamento na entrega (offline), não tem webhook. Engatilhamos a recompensa agora!
          triggerWeb3Reward();

          // --- GAMIFICAÇÃO: ABATER SALDO REAL DA CARTEIRA E TOKENS ---
          if (cashbackDiscount > 0 || solanaDiscount > 0) {
              const cleanPhone = customer.phone.replace(/\D/g, '');
              try { 
                  await updateDoc(doc(db, "wallets", `${storeId}_${cleanPhone}`), { 
                      balance: increment(-cashbackDiscount),
                      solanaTokenBalance: increment(-solanaDiscount)
                  }); 
              } catch(e){}
          }
          // --------------------------------------------------

          // O Cliente fechou a compra online! Removemos dos abandonados
              try { 
                  const vId = localStorage.getItem('veloVisitorId');
                  if(vId) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${vId}`));
                  if(customer.phone) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${customer.phone.replace(/\D/g, '')}`)); 
              } catch(e){}
          
          if (appliedCoupon) {
            await updateDoc(doc(db, "coupons", appliedCoupon.id), { currentUsage: (appliedCoupon.currentUsage || 0) + 1 });
          }

          const itemsList = cart.map(i => {
                let text = `🔸 ${formatCartQuantity(i)} *${i.name}* - R$ ${(i.price * i.quantity).toFixed(2)}`;
                if (i.observation) text += `\n      _Obs: ${i.observation}_`;
                return text;
            }).join('\n');
          const totalMsg = `*Total: R$ ${finalTotal.toFixed(2)}*`;
          let enderecoMsg = `\n📍 *Endereço:* ${fullAddress}`;
          if (isWaiterMode) enderecoMsg = `\n🍽️ *Mesa:* ${tableNumber}`;
          else if (tableSession) enderecoMsg = `\n🍽️ *Autoatendimento (Mesa):* ${tableSession}`;
          else if (isPickup) enderecoMsg = `\n🏪 *Retirada no Balcão*`;
          
       let obsMsg = '';
          if (isWaiterMode) {
              obsMsg = `\n💳 *Pagamento:* A combinar no Caixa / Salão`;
          } else if (customer.payment === 'dinheiro' || customer.payment === 'cashPickup') {
              obsMsg = `\n💵 *Pagamento:* Dinheiro\n🪙 *Troco para:* ${customer.changeFor || 'Não precisa'}`;
          } else if (customer.payment === 'offline_pix') {
              obsMsg = `\n📱 *Pagamento:* PIX (Copia e Cola / Chave da Loja)`;
          } else if (customer.payment === 'cardPickup') {
              obsMsg = `\n💳 *Pagamento:* Cartão (Passar na Retirada no Balcão)`;
          } else if (customer.payment === 'voucherPickup') {
              obsMsg = `\n🎟️ *Pagamento:* Vale Refeição (Passar na Retirada no Balcão)`;
          } else if (customer.payment === 'voucherDelivery') {
              obsMsg = `\n🎟️ *Pagamento:* Vale Refeição na Entrega (Levar maquininha)`;
          } else {
              obsMsg = `\n💳 *Pagamento:* Cartão na Entrega (Levar maquininha)`;
          }

          const linkAcompanhamento = `https://${window.location.host}/track/${orderId}`;
          const freteTexto = isWaiterMode ? "" : `\n🚚 *Frete:* R$ ${(shippingFee || 0).toFixed(2)}`;
          
          let giftText = "";
          if (storeSettings?.storeNiche === 'floricultura') {
              giftText = `\n\n🎁 *DADOS DO PRESENTE/AGENDAMENTO:*\nPara: ${customer.recipientName || 'Não informado'}\nTel do Destinatário: ${customer.recipientPhone || 'Não informado'}\nData: ${customer.scheduledDate ? customer.scheduledDate.split('-').reverse().join('/') : 'Hoje'} às ${customer.scheduledTime || 'O mais rápido possível'}\nAnônimo: ${customer.isAnonymous ? 'SIM 🤫' : 'NÃO'}\nMensagem do Cartão: ${customer.giftMessage || 'Nenhuma'}`;
          }

          const message = `🔔 *NOVO PEDIDO #${orderId.slice(-5).toUpperCase()}*\n\n👤 *Comprador:* ${customer.name}\n📱 *Tel:* ${customer.phone || 'Não informado'}\n${enderecoMsg}${giftText}\n\n🛒 *RESUMO DO PEDIDO:*\n${itemsList}${freteTexto}\n${totalMsg}\n${obsMsg}\n\n🔗 *Acompanhar:* ${linkAcompanhamento}`;

          const targetPhone = storeSettings.whatsapp || "5551999999999";
          const whatsappUrl = `https://wa.me/${targetPhone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
          
          localStorage.setItem('activeOrderId', orderId);
          setActiveOrderId(orderId);
          draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false); setAppliedCoupon(null); setDiscountAmount(0); setCouponCode('');
          setIsFinalizing(false); 

          // BLINDAGEM MODO GARÇOM: Não envia WhatsApp, não abre roleta, não muda de tela. Apenas zera o carrinho.
          if (isWaiterMode) {
              alert("✅ Pedido enviado para a cozinha com sucesso!");
              return; // Para a execução aqui mesmo!
          }

          // 🚨 CORREÇÃO: VERIFICA SE A LOJA TEM API DA META. SE TIVER, BLOQUEIA O POPUP!
          const hasWhatsAppApi = !!marketingSettings?.integrations?.whatsapp?.apiToken;
          const finalUrlToOpen = hasWhatsAppApi ? null : whatsappUrl;
          
          // GATILHO DA GAMIFICAÇÃO: Intercepta o redirecionamento se a Roleta estiver ativa
          if (marketingSettings?.gamification?.roulette) {
              setPendingRedirect({ url: finalUrlToOpen, track: `/track/${orderId}` });
              setShowRoulette(true);
          } else {
              if (finalUrlToOpen) {
                  window.open(finalUrlToOpen, '_blank');
              }
              navigate(`/track/${orderId}`);
          }
          return;
      }

     // ======================================================================
      // FLUXO DE PAGAMENTO ONLINE (VELOPAY, STRIPE OU MERCADO PAGO E BINANCE)
      // ======================================================================
      if (['cartao', 'pix', 'online', 'velopay_pix', 'voucherOnline', 'binance_pay', 'velo_credito'].includes(customer.payment)) {
          
         // 1. Prioridade Máxima: Se escolheu Pix Nativo do VeloPay
          if (customer.payment === 'velopay_pix') {
              try {
                  // 🚨 CORREÇÃO: Salva a base do pedido ANTES de chamar a Vercel, 
                  // assim a Vercel pode injetar o QR Code sem ser apagada depois!
                  await setDoc(newOrderRef, { ...orderData, velopayStatus: 'processing' });

                  const response = await fetch('/api/velopay-pix', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                          storeId: storeId,
                          orderId: orderId,
                          totalAmount: finalTotal
                      })
                  });

                  const data = await response.json();
                  
                  if (!response.ok) {
                      throw new Error(data.error || "Erro ao gerar Pix Nativo");
                  }

                  // 🚨 INTERCEPTAÇÃO WEB3: Se pagou 100% com VFOOD, pula o PIX e vai pro Sucesso!
                  if (data.bypassed) {
                      localStorage.setItem('activeOrderId', orderId);
                      setActiveOrderId(orderId);
                      draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false);
                      window.location.href = `/track/${orderId}?payment=success`;
                      return;
                  }

                  // O Cliente fechou a compra online! Removemos dos abandonados
                  try { 
                      const vId = localStorage.getItem('veloVisitorId');
                      if(vId) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${vId}`));
                      if(customer.phone) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${customer.phone.replace(/\D/g, '')}`)); 
                  } catch(e){}
// Limpa o carrinho e redireciona (O backend já cuidou de salvar o QR Code no banco!)
                  localStorage.setItem('activeOrderId', orderId);
                  setActiveOrderId(orderId);
                  draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`);
                  
                  // --- GAMIFICAÇÃO: ABATER SALDO REAL DA CARTEIRA E TOKENS (PIX NATIVO) ---
                  if (cashbackDiscount > 0 || solanaDiscount > 0) {
                      const cleanPhone = customer.phone.replace(/\D/g, '');
                      try { 
                          await updateDoc(doc(db, "wallets", `${storeId}_${cleanPhone}`), { 
                              balance: increment(-cashbackDiscount),
                              solanaTokenBalance: increment(-solanaDiscount)
                          }); 
                      } catch(e){}
                  }

                  window.location.href = `/track/${orderId}?payment=pix_pending`;
                  return;

            } catch (err) {
                  try { await updateDoc(newOrderRef, { status: 'cancelado', paymentStatus: 'failed', observation: 'Sistema: Falha ao gerar PIX VeloPay.' }); } catch(e) {}
                  alert(`Erro VeloPay: ${err.message}`);
                  setIsFinalizing(false); submitLock.current = false;
                  return;
              }
          }

          // --- INÍCIO: INTEGRAÇÃO BINANCE PAY (CRIPTOMOEDAS) ---
          if (customer.payment === 'binance_pay') {
              try {
                  await setDoc(newOrderRef, { ...orderData, paymentStatus: 'pending' });

                  const response = await fetch('/api/binance-checkout', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                          storeId: storeId,
                          orderId: orderId,
                          totalAmount: finalTotal
                      })
                  });

                  const data = await response.json();
                  
                  if (!response.ok || !data.success) {
                      throw new Error(data.error || "Erro ao gerar Binance Pay");
                  }

                  // 1. Salva a resposta no estado para o modal desenhar o QR Code
                  setBinanceResult({ checkoutUrl: data.checkoutUrl, qrcodeLink: data.qrcodeLink });
                  
                  // 2. Limpa o carrinho e esconde o checkout
                  localStorage.setItem('activeOrderId', orderId);
                  setActiveOrderId(orderId);
                  draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false);
                  
                  // 3. Libera as travas, mas NÃO redireciona (o Modal fica na tela)
                  setIsFinalizing(false);
                  return;

              } catch (err) {
                  try { await updateDoc(newOrderRef, { status: 'cancelado', paymentStatus: 'failed', observation: 'Sistema: Falha ao gerar Binance Pay.' }); } catch(e) {}
                  alert(`Erro Binance Pay: ${err.message}`);
                  setIsFinalizing(false); submitLock.current = false;
                  return;
              }
          }
          // --- FIM: INTEGRAÇÃO BINANCE PAY ---

// 2. NOVA PRIORIDADE: VeloPay Cartão de Crédito Nativo
          const hasVeloPay = storeSettings?.velopayStatus === 'active' || storeSettings?.velopayStatus === true;
          
         if (customer.payment === 'velopay_credit' && window.$gn) {
              try {
                  if (!customer.cpf || !customer.cardNumber || !customer.cardExpiration || !customer.cardCvv || !customer.birthDate) {
                      throw new Error("Preencha todos os dados do cartão, CPF e Data de Nascimento.");
                  }

                  const [month, year] = customer.cardExpiration.split('/');
                  if (!month || !year || year.length !== 4) {
                      throw new Error("A validade deve ser no formato MM/AAAA (Ex: 12/2029).");
                  }

                  // Descobre a bandeira do cartão automaticamente
                  const getBrand = (n) => {
                      const num = n.replace(/\D/g, '');
                      if (/^4/.test(num)) return 'visa';
                      if (/^5[1-5]/.test(num)) return 'mastercard';
                      if (/^3[47]/.test(num)) return 'amex';
                      if (/^(50|5[6-9]|6)/.test(num)) return 'elo';
                      if (/^3841/.test(num)) return 'hipercard';
                      return 'visa'; 
                  };

                  // A MÁGICA: Pede para a Efí criptografar o cartão e devolver o Token seguro
                  const paymentToken = await new Promise((resolve, reject) => {
                      window.$gn.ready(function(checkout) {
                          checkout.getPaymentToken({
                              brand: getBrand(customer.cardNumber),
                              number: customer.cardNumber.replace(/\D/g, ''),
                              cvv: customer.cardCvv,
                              expiration_month: month,
                              expiration_year: year
                          }, function(error, response) {
                              if (error) reject(new Error(error.error_description || "Cartão inválido, verifique os dados."));
                              else resolve(response.data.payment_token);
                          });
                      });
                  });

                  // Salva o pedido inicial
                  await setDoc(newOrderRef, { ...orderData, velopayStatus: 'processing' });

                  // Envia pro seu Backend (Vercel) fazer a cobrança na Efí
                  const creditResponse = await fetch('/api/velopay-credit', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                          paymentToken,
                          orderId,
                          total: finalTotal,
                          customer: {
                              name: customer.name,
                              cpf: customer.cpf,
                              phone: customer.phone,
                              birthDate: customer.birthDate
                          },
                          billingAddress: {
                              street: customer.street,
                              number: customer.number,
                              neighborhood: customer.neighborhood,
                              zipcode: customer.cep,
                              city: customer.city || 'Cidade',
                              state: customer.state || 'SP'
                          }
                      })
                  });
                  
                  const creditData = await creditResponse.json();
                  if (!creditResponse.ok || !creditData.success) {
                      throw new Error(creditData.details || creditData.error || "Pagamento recusado pelo banco.");
                  }

                  // SUCESSO! Muda para Pago, desconta cashback e vai pra tela de acompanhamento!
                  await updateDoc(newOrderRef, { paymentStatus: 'paid', status: 'preparing' });
                  
                  if (cashbackDiscount > 0) {
                      const cleanPhone = customer.phone.replace(/\D/g, '');
                      try { await updateDoc(doc(db, "wallets", `${storeId}_${cleanPhone}`), { balance: increment(-cashbackDiscount) }); } catch(e){}
                  }

                  // O Cliente fechou a compra online! Removemos dos abandonados
                  try { 
                      const vId = localStorage.getItem('veloVisitorId');
                      if(vId) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${vId}`));
                      if(customer.phone) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${customer.phone.replace(/\D/g, '')}`)); 
                  } catch(e){}
                  
                  localStorage.setItem('activeOrderId', orderId);
                  setActiveOrderId(orderId);
                  draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false);
                  
                  window.location.href = `/track/${orderId}?payment=success`;
                  return;

              } catch (err) {
                  try { await updateDoc(newOrderRef, { status: 'cancelado', paymentStatus: 'failed', observation: 'Sistema: Pagamento via Cartão recusado.' }); } catch(e) {}
                  alert(`Erro no Cartão: ${err.message}`);
                  setIsFinalizing(false); submitLock.current = false;
                  return;
              }
          }
         const hasStripe = STRIPE_ENABLED && storeSettings?.stripeConnectId;
          const hasMP = marketingSettings?.integrations?.mercadopago?.accessToken;

        
// --- NOVO FLUXO: PIX TRANSPARENTE MERCADO PAGO ---
          if (customer.payment === 'pix' && hasMP) {
              try {
                  // CORREÇÃO: O status precisa ser 'pending' para o sistema e a tela de rastreio reconhecerem
                  await setDoc(newOrderRef, { ...orderData, paymentStatus: 'pending' });

                  const response = await fetch('/api/processar-pagamento-transparente-velo', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                          storeId: storeId,
                          orderId: orderId,
                          transaction_amount: finalTotal,
                          payment_method_id: 'pix',
                          payer: {
                              email: customer.email || 'cliente@velodelivery.com.br',
                              first_name: customer.name || 'Cliente'
                          },
                          customerData: customer // <-- CRÍTICO: Envia o CPF para o backend gerar o PIX
                      })
                  });

                  // 🚨 BLINDAGEM MESTRA: Impede o "Unexpected token A" lendo como texto primeiro
                  const responseText = await response.text();
                  let result = {};
                  try {
                      result = JSON.parse(responseText);
                  } catch (e) {
                      console.error("Erro HTML da Vercel/MP:", responseText);
                      throw new Error("Sistema do banco indisponível no momento. Tente novamente ou use outra forma de pagamento.");
                  }
                  
                  if (!response.ok || !result.success) {
                      throw new Error(result.error || "Erro ao processar PIX no banco.");
                  }

                  // 🚨 INTERCEPTAÇÃO WEB3: Se pagou 100% com VFOOD, pula o PIX e vai pro Sucesso!
                  if (result.bypassed) {
                      localStorage.setItem('activeOrderId', orderId);
                      setActiveOrderId(orderId);
                      draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false);
                      window.location.href = `/track/${orderId}?payment=success`;
                      return;
                  }

                  // Limpa carrinho e vai pra tela de Tracking (que já exibirá o PIX gerado)
                  if (cashbackDiscount > 0) {
                      const cleanPhone = customer.phone.replace(/\D/g, '');
                      try { await updateDoc(doc(db, "wallets", `${storeId}_${cleanPhone}`), { balance: increment(-cashbackDiscount) }); } catch(e){}
                  }

                  localStorage.setItem('activeOrderId', orderId);
                  setActiveOrderId(orderId);
                  draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false);
                  
                  window.location.href = `/track/${orderId}?payment=pix_pending`;
                  return;

              } catch (err) {
                  try { await updateDoc(newOrderRef, { status: 'cancelado', paymentStatus: 'failed', observation: 'Sistema: Falha ao gerar PIX Mercado Pago.' }); } catch(e) {}
                  alert(`Erro ao gerar PIX: ${err.message}`);
                  setIsFinalizing(false); submitLock.current = false;
                  return;
              }
          }
          // --- FIM FLUXO PIX TRANSPARENTE ---
          // 2. Fluxo Antigo: Mercado Pago (Fallback de Link) ou Stripe

          if (!hasStripe && !hasMP) {
              alert("⚠️ Esta loja ainda não configurou pagamentos de cartão online.");
              setIsFinalizing(false); 
              return;
          }

          // Dá preferência ao Mercado Pago se ambos estiverem conectados.
          const gateway = hasMP ? 'mercadopago' : 'stripe';
          const apiUrl = gateway === 'mercadopago' ? '/api/create-mp-checkout' : '/api/create-marketplace-checkout';

          const response = await fetch(apiUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  items: sanitizedCart,
                  storeId: storeId, // MP precisa do storeId
                  orderId: orderId, 
                  storeConnectId: storeSettings.stripeConnectId, // Stripe precisa disso
                  customerEmail: customer.email || 'cliente@padrao.com',
                  shippingFee: shippingFee || 0,
                  discountAmount: discountAmount || 0,
                  successUrl: `https://${window.location.host}/track/${orderId}?payment=success`,
                  cancelUrl: `https://${window.location.host}/track/${orderId}?payment=cancel`
              })
          });

          const data = await response.json();
          
          if (data.url) {
              await setDoc(newOrderRef, orderData);

              // --- GAMIFICAÇÃO: ABATER SALDO REAL DA CARTEIRA ---
              if (cashbackDiscount > 0) {
                  const cleanPhone = customer.phone.replace(/\D/g, '');
                  try { await updateDoc(doc(db, "wallets", `${storeId}_${cleanPhone}`), { balance: increment(-cashbackDiscount) }); } catch(e){}
              }
              // --------------------------------------------------

              // O Cliente fechou a compra online! Removemos dos abandonados
              try { 
    const vId = localStorage.getItem('veloVisitorId');
    if(vId) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${vId}`));
    if(customer.phone) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${customer.phone.replace(/\D/g, '')}`)); 
} catch(e){}
              
              localStorage.setItem('activeOrderId', orderId);
              setActiveOrderId(orderId);
              draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false);
              window.location.href = data.url;
          } else {
              alert("Erro ao gerar link de pagamento: " + (data.error || "Desconhecido"));
              setIsFinalizing(false); submitLock.current = false;
          }
      }

    } catch (e) {
        alert("Erro ao processar. Tente novamente.");
        console.error("Erro ao finalizar pedido:", e);
        setIsFinalizing(false); submitLock.current = false;
    }
  };

  useEffect(() => {
    if (productSlug && products.length > 0 && !selectedProduct) {
        // BLINDAGEM MESTRA: Se o cliente clicou no X ou em Adicionar, a URL já foi limpa. Aborta o loop!
        if (!window.location.pathname.includes('/p/')) return;

        // Suporte duplo: Tenta encontrar o produto tanto pelo texto amigável do nome quanto pelo ID direto do Firestore vindo do Google
        const productFromUrl = products.find(p => generateSlug(p.name) === productSlug || p.id === productSlug);
        
        if (productFromUrl) {
            setSelectedProduct(productFromUrl); // Abre o modal
            setSelectedOptions({});
            setItemObservation('');
        } else {
            // BUSCA DE RESGATE (FALLBACK): Se o produto não estiver na primeira página da vitrine (Infinite Scroll),
            // buscamos ele diretamente no banco de dados para a URL não quebrar!
            const fetchMissingProduct = async () => {
                try {
                    // Tenta achar pelo ID primeiro (se o link for antigo)
                    let docRef = doc(db, "products", productSlug);
                    let docSnap = await getDoc(docRef);
                    
                    if (docSnap.exists() && docSnap.data().storeId === storeId) {
                        setSelectedProduct({ id: docSnap.id, ...docSnap.data() });
                        setSelectedOptions({});
                        setItemObservation('');
                        return;
                    }

                    // Se não for ID, faz uma query varrendo a loja pelo nome (Slug - Novo Formato)
                    const q = query(collection(db, "products"), where("storeId", "==", storeId));
                    const querySnapshot = await getDocs(q);
                    
                    const foundBySlug = querySnapshot.docs
                        .map(d => ({ id: d.id, ...d.data() }))
                        .find(p => generateSlug(p.name) === productSlug);

                    if (foundBySlug) {
                        setSelectedProduct(foundBySlug);
                        setSelectedOptions({});
                        setItemObservation('');
                    } else {
                        // Se realmente não existe no banco (foi excluído de verdade), usa o React Router para atualizar o estado e matar o loop
                        navigate('/', { replace: true });
                    }
                } catch (e) {
                    navigate('/', { replace: true });
                }
            };
            
            fetchMissingProduct();
        }
    }
}, [selectedProduct?.id, productSlug, products, storeId, navigate]);

  // --- INÍCIO: IA DE MENU DE ENGENHARIA (Personalização de Vitrine) ---
  const favoriteCategory = React.useMemo(() => {
      if (!lastOrders || lastOrders.length === 0) return null;
      const catCount = {};
      lastOrders.forEach(order => {
          (order.items || []).forEach(item => {
              if (item.category) {
                  catCount[item.category] = (catCount[item.category] || 0) + 1;
              }
          });
      });
      // Acha a categoria que esse cliente específico mais comprou na vida
      const sorted = Object.entries(catCount).sort((a, b) => b[1] - a[1]);
      return sorted.length > 0 ? sorted[0][0] : null;
  }, [lastOrders]);

  const displayCategories = React.useMemo(() => {
      const baseCats = categories.map(c => ({
          id: c.name,
          name: c.name,
          icon: renderCategoryIcon(c.icon, c.name)
      }));

      // Respeita a ordem comercial; a personalização permanece nas sugestões de produtos.
      return [
          { id: 'all', name: 'Todos', icon: storeSettings?.storeNiche === 'floricultura' ? <Gift size={18}/> : <Utensils size={18}/> },
          ...baseCats
      ];
  }, [categories, storeSettings?.storeNiche]);
  // --- FIM: IA DE MENU DE ENGENHARIA ---

  // Lógica controlada de Upsell (Compre Junto)
  const upsellMode = marketingSettings?.gamification?.upsellMode || 'smart';
  let finalUpsell = [];

  if (upsellMode !== 'off') {
      const recommendedIdsInCart = cart.flatMap(item => item.recommendedIds || []);
      
      // Filtro base de segurança: Só itens com estoque e que NÃO estão no carrinho
      const availableForUpsell = products.filter(p => 
          !cart.some(item => item.id === p.id) && 
          ((p.stock && parseInt(p.stock) > 0) || !p.stock)
      );

      // Nível 0: Configuração Manual do Lojista (Respeitamos se ele fez o trabalho)
      finalUpsell = availableForUpsell.filter(p => recommendedIdsInCart.includes(p.id));

      // Se o modo for inteligente, o algoritmo preenche as vagas que faltam
      if (upsellMode === 'smart') {
          // Nível 1: A Inteligência Pessoal (A categoria que este cliente mais compra)
          if (finalUpsell.length < 5 && favoriteCategory) {
              const favProducts = availableForUpsell.filter(p => 
                  p.category === favoriteCategory && !finalUpsell.some(u => u.id === p.id)
              );
              finalUpsell = [...finalUpsell, ...favProducts];
          }

          // Nível 2: Busca Semântica (Bebidas, Doces, Combos)
          if (finalUpsell.length < 5) {
              const semanticKeywords = ['bebida', 'refri', 'adicion', 'acompanha', 'doce', 'sobremesa', 'combo', 'porç', 'porc', 'gelad'];
              const semanticProducts = availableForUpsell.filter(p => {
                  if (finalUpsell.some(u => u.id === p.id)) return false; 
                  const catName = (p.category || '').toLowerCase();
                  return semanticKeywords.some(keyword => catName.includes(keyword));
              });
              finalUpsell = [...finalUpsell, ...semanticProducts];
          }

          // Nível 3: Bala de Prata (Impulso por Preço Baixo)
          if (finalUpsell.length < 5) {
              const impulseProducts = availableForUpsell
                  .filter(p => !finalUpsell.some(u => u.id === p.id))
                  .sort((a, b) => {
                      const priceA = Number(a.promotionalPrice) > 0 ? Number(a.promotionalPrice) : Number(a.price);
                      const priceB = Number(b.promotionalPrice) > 0 ? Number(b.promotionalPrice) : Number(b.price);
                      return priceA - priceB; 
                  });
              finalUpsell = [...finalUpsell, ...impulseProducts];
          }
      }
  }

  // Garante que o layout não quebre entregando exatamente os 5 primeiros
  const upsellProducts = finalUpsell.slice(0, 5);

  const layoutTheme = storeSettings?.layoutTheme || 'grid';
  
  const themePresets = {
    default: { primary: 'bg-blue-600', text: 'text-blue-600', border: 'border-blue-600', shadow: 'shadow-blue-100', hoverPrimary: 'hover:bg-blue-700', lightBg: 'bg-blue-50', hoverLightBg: 'hover:bg-blue-100', accent: 'accent-blue-600', darkText: 'text-blue-900', gradientFrom: 'from-blue-500', gradientTo: 'to-blue-800', ringColor: 'blue-500', headerBg: 'url(https://images.unsplash.com/photo-1601506521937-0121a7fc2a6b?q=80&w=1000&auto=format&fit=crop)' },
    burger: { primary: 'bg-orange-600', text: 'text-orange-600', border: 'border-orange-600', shadow: 'shadow-orange-100', hoverPrimary: 'hover:bg-orange-700', lightBg: 'bg-orange-50', hoverLightBg: 'hover:bg-orange-100', accent: 'accent-orange-600', darkText: 'text-orange-900', gradientFrom: 'from-orange-500', gradientTo: 'to-orange-800', ringColor: 'orange-500', headerBg: 'url(https://images.unsplash.com/photo-1550547660-d9450f859349?q=80&w=1000&auto=format&fit=crop)' },
    pizza: { primary: 'bg-rose-600', text: 'text-rose-600', border: 'border-rose-600', shadow: 'shadow-rose-100', hoverPrimary: 'hover:bg-rose-700', lightBg: 'bg-rose-50', hoverLightBg: 'hover:bg-rose-100', accent: 'accent-rose-600', darkText: 'text-rose-900', gradientFrom: 'from-rose-500', gradientTo: 'to-rose-800', ringColor: 'rose-500', headerBg: 'url(https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=1000&auto=format&fit=crop)' },
    oriental: { primary: 'bg-slate-900', text: 'text-slate-900', border: 'border-slate-900', shadow: 'shadow-slate-200', hoverPrimary: 'hover:bg-slate-800', lightBg: 'bg-slate-800', hoverLightBg: 'hover:bg-slate-700', accent: 'accent-slate-900', darkText: 'text-slate-900', gradientFrom: 'from-slate-700', gradientTo: 'to-slate-900', ringColor: 'slate-600', headerBg: 'url(https://images.unsplash.com/photo-1579871494447-9811cf80d66c?q=80&w=1000&auto=format&fit=crop)' },
    natural: { primary: 'bg-green-600', text: 'text-green-600', border: 'border-green-600', shadow: 'shadow-green-100', hoverPrimary: 'hover:bg-green-700', lightBg: 'bg-green-50', hoverLightBg: 'hover:bg-green-100', accent: 'accent-green-600', darkText: 'text-green-900', gradientFrom: 'from-green-500', gradientTo: 'to-green-800', ringColor: 'green-500', headerBg: 'url(https://images.unsplash.com/photo-1610832958506-aa56368176cf?q=80&w=1000&auto=format&fit=crop)' },
    sweet: { primary: 'bg-purple-600', text: 'text-purple-600', border: 'border-purple-600', shadow: 'shadow-purple-100', hoverPrimary: 'hover:bg-purple-700', lightBg: 'bg-purple-50', hoverLightBg: 'hover:bg-purple-100', accent: 'accent-purple-600', darkText: 'text-purple-900', gradientFrom: 'from-purple-500', gradientTo: 'to-purple-800', ringColor: 'purple-500', headerBg: 'url(https://images.unsplash.com/photo-1551024601-bec78aea704b?q=80&w=1000&auto=format&fit=crop)' },
    drinks: { primary: 'bg-amber-500', text: 'text-amber-500', border: 'border-amber-500', shadow: 'shadow-amber-100', hoverPrimary: 'hover:bg-amber-600', lightBg: 'bg-amber-50', hoverLightBg: 'hover:bg-amber-100', accent: 'accent-amber-500', darkText: 'text-amber-900', gradientFrom: 'from-amber-400', gradientTo: 'to-amber-600', ringColor: 'amber-500', headerBg: 'url(https://images.unsplash.com/photo-1563223771-383790515286?q=80&w=1000&auto=format&fit=crop)' },
    floricultura: { primary: 'bg-pink-600', text: 'text-pink-600', border: 'border-pink-600', shadow: 'shadow-pink-100', hoverPrimary: 'hover:bg-pink-700', lightBg: 'bg-pink-50', hoverLightBg: 'hover:bg-pink-100', accent: 'accent-pink-600', darkText: 'text-pink-900', gradientFrom: 'from-pink-500', gradientTo: 'to-pink-800', ringColor: 'pink-500', headerBg: 'url(https://images.unsplash.com/photo-1563241527-3004b7be0ffd?q=80&w=1000&auto=format&fit=crop)' },
   custom: {
        primary: 'bg-[var(--custom-color)]', 
        text: 'text-slate-900', 
        border: 'border-[var(--custom-color)]', 
        shadow: 'shadow-md', 
        hoverPrimary: 'opacity-90', 
        lightBg: 'bg-[var(--custom-color)]/10', 
        hoverLightBg: 'hover:bg-[var(--custom-color)]/20', 
        accent: 'accent-[var(--custom-color)]', 
        darkText: 'text-slate-900', 
        gradientFrom: 'from-[var(--custom-color)]', 
        gradientTo: 'to-slate-900', 
        ringColor: '[var(--custom-color)]', 
        headerBg: 'none' 
    }
  };

  const currentTheme = storeSettings?.useCustomTheme ? themePresets.custom : (themePresets[storeSettings?.storeNiche] || themePresets.default);

 // --- INÍCIO: LÓGICA DE MONTAGEM DO MERCADO PAGO BRICKS (CHECKOUT TRANSPARENTE) ---
  useEffect(() => {
      let cardPaymentBrickController;
      let isActive = true; 

      const mountMpBrick = async () => {
          // 🚀 VOLTAMOS O BRICK APENAS PARA O CARTÃO TRANSPARENTE
          if (!isActive || customer.payment !== 'mp_transparent') return;

          // 1. ESPERA O SCRIPT BAIXAR: Se a internet piscar, ele tenta de novo a cada 300ms
          if (!window.MercadoPago) {
              setTimeout(mountMpBrick, 300);
              return;
          }

          // 2. ESPERA O REACT DESENHAR A TELA: A div precisa existir antes do MP tentar injetar
          const container = document.getElementById('cardPaymentBrick_container');
          if (!container) {
              setTimeout(mountMpBrick, 100);
              return;
          }

          // 3. LIMPEZA DE CACHE DO DOM: Se o cliente fechar e abrir rápido, não duplica nem trava
          container.innerHTML = '';

          if (marketingSettings?.integrations?.mercadopago?.publicKey) {
              try {
                  const mp = new window.MercadoPago(marketingSettings.integrations.mercadopago.publicKey, { locale: 'pt-BR' });
                  const bricksBuilder = mp.bricks();
                  
                  const settings = {
                      initialization: {
                          amount: finalTotal,
                          payer: {
                              email: customer.email || 'cliente@velodelivery.com.br',
                          }
                      },
                      customization: {
                          visual: {
                              style: { theme: 'default' }
                          },
                          paymentMethods: {
                              creditCard: 'all',
                              debitCard: 'all',
                              maxInstallments: 1
                          }
                      },
                      callbacks: {
                          onReady: () => {
                              const loadingDiv = document.getElementById('mp_brick_loading');
                              if (loadingDiv) loadingDiv.style.display = 'none';
                          },
                          onSubmit: async (cardFormData) => {
                              if (!ensurePromotionalPricesCurrent()) return;
                              if (!isStoreOpenNow) return alert(storeMessage);
                              if (cart.length === 0) return alert("Carrinho vazio!");
                              
                              // 🚨 TRAVA DO CPF INJETADA AQUI PARA O MP BRICKS
                              if (storeSettings?.checkoutCpfMode === 'required') {
                                  const cpfLimpo = customer.cpf ? String(customer.cpf).replace(/\D/g, '') : '';
                                  if (cpfLimpo.length !== 11 && cpfLimpo.length !== 14) {
                                      return alert("Por favor, preencha um CPF ou CNPJ válido para prosseguir com o pedido.");
                                  }
                              }

                              if (!customer.name || !customer.phone) return alert("Preencha seu nome e WhatsApp.");
                              if (!customer.cep || !customer.street || !customer.number) return alert("Preencha o endereço de entrega completo.");
                              
                              if (storeSettings?.minOrderValue > 0 && subtotal < storeSettings.minOrderValue) {
                                  return alert(`⚠️ O valor mínimo para pedidos é R$ ${storeSettings.minOrderValue.toFixed(2)}.`);
                              }

                              if (submitLock.current) return; 
                              submitLock.current = true;
                              setIsFinalizing(true);
                              
                              let newOrderRef = null;
                              try {
                                  const sanitizedCart = cart.map(item => ({ ...item, observation: item.observation || "" }));
                                  
                                  // NOVO: Cálculo rigoroso e blindado do Upsell (Compre Junto) para MP
                                  const upsellTotal = sanitizedCart.filter(i => i.isUpsell === true).reduce((acc, i) => {
                                      const itemPrice = Number(i.price) || 0;
                                      const itemQty = Number(i.quantity) || 1;
                                      return acc + (itemPrice * itemQty);
                                  }, 0);

                                  newOrderRef = doc(collection(db, "orders"));
                                  const orderId = newOrderRef.id;
                                  
                                  const fullAddress = `${customer.street}, ${customer.number} - ${customer.neighborhood}`;
                                  
                                  const orderData = {
                                      customerName: customer.name || "", 
                                      customerAddress: fullAddress || "", 
                                      customerPhone: customer.phone || "",
                                      customerCpf: "",// 🚨 CPF AGORA É SALVO NO BANCO
                                      paymentMethod: "mp_transparent", 
                                      paymentStatus: 'processing',
                                      items: sanitizedCart,
                                      subtotal: subtotal || 0, 
                                      shippingFee: shippingFee || 0, 
                                      total: finalTotal || 0, 
                                      status: 'aguardando_pagamento', 
                                      createdAt: serverTimestamp(),
                                      storeId: storeId || "",
                                      tipo: "delivery",
                                      usedCashback: cashbackDiscount > 0 ? cashbackDiscount : 0,
                                      referredBy: localStorage.getItem('veloReferredBy') || null,
                                      affiliateId: localStorage.getItem('veloAffiliateId') || null,
                                      upsellTotal: upsellTotal, // CHAVE SEGREGADA NOVA E BLINDADA
                                      upsellAmount: upsellTotal // Mantido por retrocompatibilidade
                                  };

                                  if (appliedCoupon) {
                                      orderData.couponCode = appliedCoupon.code || "";
                                      orderData.discountAmount = discountAmount || 0;
                                  }

                                  await setDoc(newOrderRef, orderData);

                                  const response = await fetch('/api/processar-pagamento-transparente-velo', {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({
                                          storeId: storeId,
                                          orderId: orderId,
                                          transaction_amount: finalTotal,
                                          token: cardFormData.token,
                                          description: `Pedido Velo #${orderId.slice(-5)}`,
                                          installments: cardFormData.installments,
                                          payment_method_id: cardFormData.payment_method_id,
                                          issuer_id: cardFormData.issuer_id,
                                          payer: cardFormData.payer,
                                          customerData: customer
                                      })
                                  });

                                  const result = await response.json();

                                  if (response.ok && result.success && (result.status === 'approved' || result.status === 'in_process')) {
                                      await updateDoc(newOrderRef, { 
                                          paymentStatus: result.status === 'approved' ? 'paid' : 'pending', 
                                          status: result.status === 'approved' ? 'preparing' : 'aguardando_pagamento' 
                                      });
                                      
                                      if (cashbackDiscount > 0) {
                                          const cleanPhone = customer.phone.replace(/\D/g, '');
                                          try { await updateDoc(doc(db, "wallets", `${storeId}_${cleanPhone}`), { balance: increment(-cashbackDiscount) }); } catch(e){}
                                      }

                                      try { 
                                          const vId = localStorage.getItem('veloVisitorId');
                                          if(vId) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${vId}`));
                                          if(customer.phone) await deleteDoc(doc(db, "abandoned_carts", `cart_${storeId}_${customer.phone.replace(/\D/g, '')}`)); 
                                      } catch(e){}

                                      localStorage.setItem('activeOrderId', orderId);
                                      setActiveOrderId(orderId);
                                      draftOrderIdRef.current = null; setCart([]); localStorage.removeItem(`veloCart_${storeId}`); setShowCheckout(false);
                                      
                                      window.location.href = `/track/${orderId}?payment=success`;
                                 } else {
                                      // TRADUTOR DE ERROS PARA O PAINEL DO LOJISTA
const mpReasons = { 
    cc_rejected_insufficient_amount: 'Saldo Insuficiente', 
    cc_rejected_bad_filled_security_code: 'CVV Inválido', 
    cc_rejected_bad_filled_date: 'Validade Inválida', 
    cc_rejected_call_for_authorize: 'Requer Autorização do Banco', 
    cc_rejected_card_disabled: 'Cartão Desativado', 
    cc_rejected_high_risk: 'Bloqueio Antifraude (Risco Alto)', 
    cc_rejected_max_attempts: 'Tentativas Excedidas', 
    cc_rejected_other_reason: 'Recusado pelo Banco Emissor',
    cc_rejected_bad_filled_other: 'Dados do cartão incorretos'
};
const errorKey = result.error || result.status_detail;
const translatedError = mpReasons[errorKey] || errorKey || 'Motivo desconhecido';

if (newOrderRef) { 
    try { 
        await updateDoc(newOrderRef, { 
            status: 'cancelado', 
            paymentStatus: 'failed', 
            observation: `Sistema: Pagamento recusado (${translatedError}).` 
        }); 
    } catch(err){} 
}
const motivoErro = result.details?.status_detail || result.error || "Transação não autorizada pela operadora.";
alert("Pagamento recusado pelo Mercado Pago. Tente outro cartão ou entre em contato com seu banco. Erro: " + motivoErro);
                                      setIsFinalizing(false);
                                      submitLock.current = false;
                                  }
                              } catch (e) {
                                  if (newOrderRef) { try { await updateDoc(newOrderRef, { status: 'cancelado', paymentStatus: 'failed', observation: 'Sistema: Erro de conexão durante o pagamento transparente.' }); } catch(err){} }
                                  alert("Erro de conexão ao processar. Tente novamente.");
                                  setIsFinalizing(false);
                                  submitLock.current = false;
                              }
                          },
                          onError: (error) => {
                              console.error('Erro no componente MP Brick:', error);
                          }
                      }
                  };

                  if (isActive) {
                      // 🧠 MÁGICA: Se for o Cartão Velo (BNPL), usamos a interface global 'payment' para abrir o Login e o Limite do cliente.
                      // Se for Cartão App normal, mantemos o 'cardPayment' para mostrar os campos de digitação.
                      const brickTypeToLoad = customer.payment === 'velo_credito' ? 'payment' : 'cardPayment';
                      cardPaymentBrickController = await bricksBuilder.create(brickTypeToLoad, 'cardPaymentBrick_container', settings);
                  }
              } catch(e) {
                  console.error("Falha ao montar o MP Brick:", e);
              }
          }
      };

      // Inicia a tentativa de montagem com um milissegundo de folga para a animação do Modal
      const initTimeout = setTimeout(() => {
          if (customer.payment === 'mp_transparent' || customer.payment === 'velo_credito') mountMpBrick();
      }, 50);

      return () => {
          isActive = false; 
          clearTimeout(initTimeout);
          if (cardPaymentBrickController) cardPaymentBrickController.unmount();
      };
  }, [customer.payment, finalTotal, marketingSettings?.integrations?.mercadopago?.publicKey]);
  // --- FIM: LÓGICA DE MONTAGEM DO MERCADO PAGO BRICKS ---

  // --- NOVO: MOTOR JSON-LD (RICH SNIPPETS DE AVALIAÇÃO PARA O GOOGLE) ---
  // CORREÇÃO SEO AUDIT: Este bloco foi desativado com 'return' preventivo pois gerava 
  // Canibalização de Schema (duplicidade) com a tag @graph gerada no componente SEO.jsx.
  // As estrelas e o AggregateRating agora são processados exclusivamente e com segurança no SEO.jsx.
  useEffect(() => {
      return; 
  }, [selectedProduct, storeSettings]);
  // ----------------------------------------------------------------------

 return (
  <div
    className="min-h-screen bg-slate-900 font-sans text-slate-900 relative flex justify-center"
    style={{
        ...(getDynamicFontFamily() ? { fontFamily: getDynamicFontFamily() } : {}),
        ...(storeSettings?.useCustomTheme && storeSettings.customColor ? { '--custom-color': storeSettings.customColor } : {})
    }}
  >
    {storeSettings?.storeNiche === 'custom' && storeSettings.customBackgroundUrl && (
        <div 
            className="fixed inset-0 z-0 pointer-events-none" 
            style={{ 
                backgroundImage: `url(${storeSettings.customBackgroundUrl})`, 
                backgroundSize: 'cover', 
                backgroundPosition: 'center', 
                backgroundAttachment: 'fixed',
                opacity: 0.15 
            }} 
        />
    )}
    <div className="relative z-10 w-full max-w-md bg-slate-50 min-h-screen pb-28 shadow-2xl overflow-x-hidden border-x border-slate-800">
    <SEO
        title={selectedProduct ? `${selectedProduct.name} | ${storeSettings.name || 'Velo Delivery'}` : `${storeSettings.name || 'Carregando...'} | Delivery`} 
        description={selectedProduct ? (selectedProduct.description || `Compre ${selectedProduct.name} com entrega rápida na ${storeSettings.name}.`) : (storeSettings.slogan || 'Faça seu pedido online.')} 
        image={selectedProduct ? selectedProduct.imageUrl : storeSettings.storeLogoUrl}
        productData={selectedProduct} 
    />
    <Suspense fallback={null}>
        <AgeGate enabled={storeSettings?.ageGateEnabled} />
    </Suspense>


   <header className="bg-white px-6 py-4 shadow-sm flex items-center justify-between sticky top-0 z-40 border-b border-slate-100">
        <div className="flex items-center gap-3 flex-1 overflow-hidden">
            <img src={optimizeCloudinary(storeSettings.storeLogoUrl, 100)} alt={storeSettings.name} className="h-12 w-12 rounded-full object-cover border border-slate-100 shadow-sm shrink-0" onError={(e)=>e.target.src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2NiZDRlMSI+PHBhdGggZD0iTTQgNmgxNnYySDR6bTIgMmgxMnYxMkg2eiIvPjwvc3ZnPg=="}/>
            <div className="flex flex-col overflow-hidden">
                <h1 className="text-sm font-black text-slate-900 uppercase tracking-tight leading-tight line-clamp-1">{storeSettings.name || "Sua Loja"}</h1>
                {storeSettings.slogan && (
                    <p className="text-[10px] font-medium text-slate-500 leading-tight line-clamp-1 mt-0.5">{storeSettings.slogan}</p>
                )}
                <div className="flex items-center gap-1.5 mt-1">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${isStoreOpenNow ? 'bg-green-600 animate-pulse' : 'bg-red-600'}`}></span>
                    <span className={`text-[10px] font-black uppercase tracking-widest leading-none line-clamp-1 ${isStoreOpenNow ? 'text-green-700' : 'text-red-700'}`}>{storeMessage}</span>
                </div>
            </div>
        </div>
        <button onClick={handleShare} aria-label="Compartilhar loja" title="Compartilhar loja" className="w-10 h-10 flex shrink-0 items-center justify-center rounded-full bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors border border-slate-100 shadow-sm active:scale-95 ml-2">
            <Share2 size={16} />
        </button>
   </header>

   {!isCatalogReady ? (
       <div className="w-full min-h-[80vh] flex flex-col px-6 mt-6 gap-6 animate-pulse z-20 relative">
           {/* Skeleton do Banner */}
           <div className="w-[calc(100%+3rem)] -mx-6 aspect-[2/1] bg-slate-200 rounded-none"></div>
           {/* Skeleton da Pesquisa */}
           <div className="w-full h-14 bg-slate-200 rounded-2xl"></div>
           {/* Skeleton das Categorias */}
           <div className="flex gap-4 overflow-hidden">
               <div className="w-18 h-18 bg-slate-200 rounded-2xl shrink-0"></div>
               <div className="w-18 h-18 bg-slate-200 rounded-2xl shrink-0"></div>
               <div className="w-18 h-18 bg-slate-200 rounded-2xl shrink-0"></div>
               <div className="w-18 h-18 bg-slate-200 rounded-2xl shrink-0"></div>
           </div>
           {/* Skeleton dos Produtos */}
           <div className="grid grid-cols-2 gap-4 mt-2">
               <div className="h-48 bg-slate-200 rounded-4xl"></div>
               <div className="h-48 bg-slate-200 rounded-4xl"></div>
           </div>
       </div>
   ) : (
       <>
          {/* CONTAINER ANTI-CLS: Reserva espaço para os elementos dinâmicos não empurrarem a tela */}
          <div className="w-full flex flex-col items-center relative z-20">
              <AnimatePresence mode="popLayout">
            {marketingSettings?.loyaltyActive && loyaltyPoints > 0 && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="bg-slate-900 text-white px-6 py-4 w-full relative overflow-hidden shadow-lg border-b border-slate-800">
                <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500 rounded-full blur-[60px] opacity-20 pointer-events-none"></div>
                <div className="flex justify-between items-end relative z-10 mb-2">
                  <div className="flex items-center gap-3">
                    <div className="bg-linear-to-br from-yellow-300 to-yellow-600 text-slate-900 p-2.5 rounded-xl shadow-lg shadow-yellow-900/20">
                       <Crown size={18} fill="currentColor" /> 
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1">Clube VIP</p>
                      <p className="text-sm font-bold italic text-white leading-none">
                        Você tem <span className="text-2xl font-black text-yellow-400">{loyaltyPoints}</span> Pontos
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex-1 ml-4 flex flex-col items-end">
                    <p className="text-[9px] font-bold text-slate-500 uppercase mb-1 whitespace-nowrap">Próxima Recompensa</p>
<p className="text-[10px] font-bold text-purple-200 leading-snug whitespace-normal wrap-break-word max-w-50 md:max-w-75">                      {marketingSettings.loyaltyReward || 'Prêmio Surpresa'}
                    </p>
                  </div>
                </div>
                <div className="relative h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min((loyaltyPoints / (marketingSettings.loyaltyGoal || 100)) * 100, 100)}%` }} transition={{ duration: 1.5, ease: "easeOut" }} className="absolute top-0 left-0 h-full bg-linear-to-r from-yellow-400 via-orange-500 to-purple-500"></motion.div>
                </div>
                <p className="text-[9px] text-center text-slate-500 mt-2 font-medium">
                  Faltam <span className="text-white font-bold">{Math.max(0, (marketingSettings.loyaltyGoal || 100) - loyaltyPoints)}</span> pontos para resgatar!
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Banners da vitrine: full-bleed mobile, cantos retos e proporção natural.
              Nunca recortar a arte cadastrada no painel; applies to every tenant. */}
          <AnimatePresence mode="popLayout">
            {marketingSettings?.promoActive && 
             marketingSettings?.promoBannerUrls && 
             marketingSettings.promoBannerUrls.length > 0 && 
             (!marketingSettings.promoStartsAt || new Date() >= new Date(marketingSettings.promoStartsAt)) && 
             (!marketingSettings.promoExpiresAt || new Date() < new Date(marketingSettings.promoExpiresAt)) && 
             isWithinRecurringSchedule(marketingSettings.promoRecurringDay, marketingSettings.promoRecurringStart, marketingSettings.promoRecurringEnd) && (
              <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} className="w-full overflow-hidden bg-slate-50">
                <Carousel showThumbs={false} infiniteLoop={true} autoPlay={true} interval={3000} showStatus={false} renderIndicator={renderAccessibleIndicator}>
                  {marketingSettings.promoBannerUrls.map((url, index) => (
                    <div key={index} className="w-full bg-slate-50">
                      <img src={optimizeCloudinary(url, 800)} alt={`Banner Promocional ${index + 1}`} width="800" height="400" loading={index === 0 ? "eager" : "lazy"} fetchpriority={index === 0 ? "high" : "low"} decoding={index === 0 ? "sync" : "async"} className="block w-full h-auto object-contain rounded-none" />
                    </div>
                  ))}
                </Carousel>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="popLayout">
            {generalBanners.length > 0 && (
              <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} className="w-full overflow-hidden bg-slate-50">
                <Carousel showThumbs={false} infiniteLoop={true} autoPlay={true} interval={5000} showStatus={false} renderIndicator={renderAccessibleIndicator}>
                  {generalBanners.map((banner, index) => (
                    <div key={banner.id} className="w-full">
                        <a href={banner.linkTo} target="_blank" rel="noopener noreferrer">
                            <img src={optimizeCloudinary(banner.imageUrl, 800)} alt={banner.linkTo || "Banner da Loja"} width="800" height="400" loading={index === 0 ? "eager" : "lazy"} fetchpriority={index === 0 ? "high" : "auto"} decoding="async" className="block w-full h-auto object-contain rounded-none" />
                        </a>
                    </div>
                  ))}
                </Carousel>
              </motion.div>
            )}
          </AnimatePresence>
      </div>

      <div className="p-6">
        {/* --- INÍCIO: SMART PROMOS CAROUSEL (Oferta Turbo, BOGO, Tarjas) --- */}
        <AnimatePresence>
            {(() => {
                const activePromos = [];
                const now = new Date();
                const currentMins = now.getHours() * 60 + now.getMinutes();

                // Mapa de Cores Inteligente
                const getPromoStyle = (bgClass, defaultClass) => {
                    const map = {
                        'bg-red-600': { bg: 'bg-red-600', border: 'border-red-400', textLight: 'text-red-200', textDark: 'text-red-100', darkBg: 'bg-red-800/40' },
                        'bg-blue-600': { bg: 'bg-blue-600', border: 'border-blue-400', textLight: 'text-blue-200', textDark: 'text-blue-100', darkBg: 'bg-blue-800/40' },
                        'bg-green-600': { bg: 'bg-green-600', border: 'border-green-400', textLight: 'text-green-200', textDark: 'text-green-100', darkBg: 'bg-green-800/40' },
                        'bg-purple-600': { bg: 'bg-purple-600', border: 'border-purple-400', textLight: 'text-purple-200', textDark: 'text-purple-100', darkBg: 'bg-purple-800/40' },
                        'bg-orange-600': { bg: 'bg-orange-600', border: 'border-orange-400', textLight: 'text-orange-200', textDark: 'text-orange-100', darkBg: 'bg-orange-800/40' },
                        'bg-teal-600': { bg: 'bg-teal-600', border: 'border-teal-400', textLight: 'text-teal-200', textDark: 'text-teal-100', darkBg: 'bg-teal-800/40' },
                        'bg-slate-900': { bg: 'bg-slate-900', border: 'border-slate-700', textLight: 'text-slate-300', textDark: 'text-slate-200', darkBg: 'bg-slate-800/80' }
                    };
                    return map[bgClass] || map[defaultClass] || map['bg-red-600'];
                };

                // 1. Oferta Turbo
                if (marketingSettings?.gamification?.flashDeals?.active) {
                    const config = marketingSettings.gamification.flashDeals;
                    const [startH, startM] = (config.startTime || "00:00").split(':').map(Number);
                    const [endH, endM] = (config.endTime || "23:59").split(':').map(Number);
                    const startMins = startH * 60 + startM;
                    const endMins = endH * 60 + endM;

                    if (currentMins >= startMins && currentMins <= endMins) {
                        const style = getPromoStyle(config.bgColor, 'bg-red-600');
                        activePromos.push(
                            <div key="flash-deal" className="pb-8 px-1 h-full">
                                <div className={`relative flex items-stretch rounded-2xl shadow-md ${style.bg} text-white overflow-hidden text-left h-full border-2 ${style.border}`}>
                                    <div className="absolute inset-0 bg-white/10 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(255,255,255,0.2) 1px, transparent 0)', backgroundSize: '16px 16px' }}></div>
                                    <div className={`w-[25%] min-w-17.5 flex flex-col items-center justify-center p-3 relative z-10 ${style.darkBg}`}>
                                        <FaBoltLightning size={32} className="text-yellow-300 drop-shadow-md mb-1 animate-pulse" />
                                    </div>
                                    <div className={`relative w-0 border-l-2 border-dashed ${style.border} opacity-50 z-10`}></div>
                                    <div className="flex-1 p-4 pl-5 flex flex-col justify-center z-10">
                                        <p className={`font-black uppercase text-[9px] tracking-widest ${style.textLight} mb-1 flex items-center gap-1`}>
                                            <Clock size={10} className="text-white"/> Termina em breve!
                                        </p>
                                        <p className="font-black uppercase text-sm leading-tight drop-shadow-md mb-1">
                                            OFERTA TURBO: {config.discountPercent}% OFF!
                                        </p>
                                        <p className={`text-[9px] font-bold ${style.textDark} leading-snug`}>
                                            Use o cupom <strong className={`text-yellow-300 tracking-wider text-[10px] ${style.darkBg} px-1 rounded`}>{config.couponCode}</strong> no checkout.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        );
                    }
                }

                // 2. Compre e Ganhe (BOGO - Multi Regras)
                if (marketingSettings?.buyAndGetPromo?.active && marketingSettings?.buyAndGetPromo?.rules) {
                    marketingSettings.buyAndGetPromo.rules.forEach((rule, idx) => {
                        if (!rule.rewardProductId || !isWithinRecurringSchedule(rule.recurringDay, rule.recurringStart, rule.recurringEnd)) return;
                        
                        const rewardProd = products.find(p => p.id === rule.rewardProductId);
                        if (!rewardProd) return;

                        const triggerIds = rule.triggerProductIds || [];
                        const triggerProducts = products.filter(p => triggerIds.includes(p.id));
                        let triggerText = "os itens participantes";
                        if (triggerProducts.length === 1) triggerText = triggerProducts[0].name;
                        else if (triggerProducts.length === 2) triggerText = `${triggerProducts[0].name} ou ${triggerProducts[1].name}`;
                        else if (triggerProducts.length > 2) triggerText = `${triggerProducts[0].name}, ${triggerProducts[1].name} ou mais opções`;

                        const customPromoText = rule.promoText;
                        const style = getPromoStyle(rule.bgColor, 'bg-teal-600');

                        activePromos.push(
                            <div key={`bogo-${idx}`} className="pb-8 px-1 h-full">
                                <div className={`relative flex items-stretch rounded-2xl shadow-md ${style.bg} text-white overflow-hidden text-left h-full border ${style.border}`}>
                                    <div className="absolute inset-0 bg-white/10 pointer-events-none" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(255,255,255,0.15) 1px, transparent 0)', backgroundSize: '12px 12px' }}></div>
                                    <div className={`w-[25%] min-w-17.5 flex flex-col items-center justify-center p-3 relative z-10 ${style.darkBg}`}>
                                        <Gift size={32} className="text-yellow-300 drop-shadow-md animate-bounce mb-1" />
                                        <span className="bg-yellow-400 text-slate-900 text-[9px] font-black uppercase px-2 py-0.5 rounded shadow-sm">Grátis</span>
                                    </div>
                                    <div className={`relative w-0 border-l-2 border-dashed ${style.border} opacity-50 z-10`}></div>
                                    <div className="flex-1 p-4 pl-5 flex flex-col justify-center z-10">
                                        <p className={`font-black uppercase text-[9px] tracking-widest ${style.textLight} mb-1 flex items-center gap-1`}>
                                            <Zap size={10} className="text-yellow-400"/> Oferta Especial
                                        </p>
                                        <p className="font-black uppercase text-sm leading-tight drop-shadow-md mb-1">
                                            {customPromoText ? customPromoText : `GANHE 1x ${rewardProd.name}!`}
                                        </p>
                                        <p className={`text-[9px] font-bold ${style.textDark} leading-snug`}>
                                            Adicione <strong className={`text-white ${style.darkBg} px-1 rounded`}>{triggerText}</strong> e o brinde entra no carrinho.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        );
                    });
                }

                // 3. Smart Banners (Tarjas Livres)
                if (marketingSettings?.promoActive && marketingSettings?.smartBanners) {
                    const activeSmartBanners = marketingSettings.smartBanners.filter(b => b.topBarText && isWithinRecurringSchedule(b.recurringDay, b.recurringStart, b.recurringEnd));
                    
                    activeSmartBanners.forEach((banner, index) => {
                        activePromos.push(
                            <div key={`smart-${index}`} className="pb-8 px-1 h-full">
                                <div className={`relative flex items-stretch rounded-2xl shadow-md ${banner.topBarColor || 'bg-red-600'} text-white overflow-hidden text-left h-full`}>
                                    <div className="absolute inset-1 border-2 border-dashed border-white/30 rounded-xl pointer-events-none"></div>
                                    <div className="w-[25%] min-w-17.5 flex items-center justify-center p-3 relative z-10">
                                        <Gift size={32} className="text-white drop-shadow-md animate-pulse" />
                                    </div>
                                    <div className="relative w-0 border-l-2 border-dashed border-white/40 my-1 z-10">
                                        <div className="absolute -top-3 -left-3 w-6 h-6 bg-slate-50 rounded-full"></div>
                                        <div className="absolute -bottom-3 -left-3 w-6 h-6 bg-slate-50 rounded-full"></div>
                                    </div>
                                    <div className="flex-1 p-4 pl-6 flex flex-col justify-center z-10">
                                        <p className="font-black uppercase text-sm leading-tight drop-shadow-md mb-1.5">
                                            {banner.topBarText}
                                        </p>
                                        {banner.topBarCoupon ? (
                                            <button onClick={() => {
                                                navigator.clipboard.writeText(banner.topBarCoupon);
                                                setCouponCode(banner.topBarCoupon);
                                                alert(`Cupom ${banner.topBarCoupon} copiado e pronto para uso!`);
                                                document.getElementById('area-pagamento')?.scrollIntoView({ behavior: 'smooth' });
                                            }} className="self-start mt-1 bg-white text-slate-800 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all hover:bg-slate-100 flex items-center gap-1 shadow-sm active:scale-95">
                                                <Copy size={12} /> Copiar: {banner.topBarCoupon}
                                            </button>
                                        ) : (
                                            <span className="text-[10px] font-bold text-white/80 uppercase tracking-widest">Oferta Especial 🔥</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    });
                }

                if (activePromos.length === 0) return null;

                return (
                    <motion.div initial={{ opacity:0, scale:0.95 }} animate={{ opacity:1, scale:1 }} exit={{ opacity:0, scale:0.95 }} className="mb-6 relative z-20 w-full">
                       <Carousel 
                            showThumbs={false} 
                            showStatus={false} 
                            showArrows={false} 
                            infiniteLoop={activePromos.length > 1} 
                            autoPlay={activePromos.length > 1} 
                            interval={4000} 
                            stopOnHover={true}
                            swipeable={true}
                            emulateTouch={true}
                            showIndicators={activePromos.length > 1} 
                            renderIndicator={renderAccessibleIndicator}
                        >
                            {activePromos}
                        </Carousel>
                    </motion.div>
                );
            })()}
        </AnimatePresence>
        {/* --- FIM: SMART PROMOS CAROUSEL --- */}

        {/* --- INÍCIO: BANNER VELO INSTAFUN --- */}
        <AnimatePresence>
            {marketingSettings?.gamification?.instaFun?.active && marketingSettings?.gamification?.instaFun?.triggerApp && (
                <motion.div 
                    initial={{ opacity: 0, y: -10 }} 
                    animate={{ opacity: 1, y: 0 }} 
                    className="mb-4 bg-linear-to-r from-pink-600 to-purple-600 rounded-2xl p-4 shadow-lg flex items-center justify-between text-white cursor-pointer active:scale-95 transition-transform"
                    onClick={startInstaFunCamera}
                >
                    <div className="flex items-center gap-3">
                        <div className="bg-white/20 p-2 rounded-xl backdrop-blur-sm animate-pulse">
                            <Camera size={24} />
                        </div>
                        <div className="flex flex-col text-left">
                            <span className="font-black uppercase tracking-widest text-[10px] text-pink-200">Desafio IA (Beta)</span>
                            <span className="font-bold text-sm leading-tight">Veja sua versão {marketingSettings.gamification.instaFun.theme || 'IA'} e ganhe <strong className="text-yellow-300">{marketingSettings.gamification.instaFun.prize || 'Brinde'}</strong>!</span>
                        </div>
                    </div>
                    <Sparkles size={20} className="text-pink-200 shrink-0" />
                </motion.div>
            )}
        </AnimatePresence>
        {/* --- FIM: BANNER VELO INSTAFUN --- */}

        <div className="relative mb-8 mt-2">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
          <input type="text" placeholder="O que você procura?" className={`w-full p-4 pl-12 rounded-2xl bg-white shadow-sm outline-none focus:ring-2 ring-${currentTheme.ringColor} font-medium`} onChange={e => setSearchTerm(e.target.value)} />
        </div>

        <div className="flex gap-4 overflow-x-auto no-scrollbar pb-4 pt-2 snap-x px-2 min-h-27.5">
          {displayCategories.map(c => (
            <button
                key={c.id} 
                onClick={() => scrollToCategory(c.id)} 
                className="flex flex-col items-center gap-2 min-w-21.25 snap-center group"
            >
<div className={`w-18 h-18 rounded-2xl flex items-center justify-center shadow-sm transition-all duration-300 ${activeCategory === c.id ? `${currentTheme.primary} text-white scale-105 shadow-md` : 'bg-white text-slate-500 border border-slate-100 group-hover:border-slate-300 group-hover:bg-slate-50'}`}>                {React.cloneElement(c.icon, { size: activeCategory === c.id ? 32 : 28 })}
              </div>
              <span className={`text-[10px] font-black uppercase tracking-tight text-center leading-none px-1 ${activeCategory === c.id ? currentTheme.text : 'text-slate-500'}`}>
                {c.name}
              </span>
            </button>
          ))}
        </div>
      </div>

      {activeCategory === 'all' && !searchTerm.trim() && <StorefrontFeatured storeId={storeId} theme={currentTheme} ingredients={ingredients} controlIngredients={marketingSettings?.enableIngredientsControl} onOpen={handleOpenProduct} />}

      {/* --- INÍCIO: VITRINE INTELIGENTE --- */}
      {(() => {
          // Validação da configuração do lojista (Oculta se estiver desativado no Admin)
          if (storeSettings?.smartShowcaseEnabled === false) return null;

          // Lógica da Vitrine Inteligente
          let smartTitle = "Sugerido para você";
          let smartProducts = [];

          if (favoriteCategory) {
              // Se o cliente tem histórico, mostra itens da categoria favorita que ele não comprou recentemente
              smartTitle = `Sugerido para você (${favoriteCategory})`;
              smartProducts = products.filter(p => p.category === favoriteCategory && p.stock !== 0).slice(0, 4);
          } else {
              // Se for cliente novo, mostra Ofertas
              smartTitle = "Ofertas Especiais";
              smartProducts = products.filter(p => Number(p.promotionalPrice) > 0 && p.stock !== 0).slice(0, 4);
          }

          if (smartProducts.length === 0) return null;

          return (
              <div className="px-6 mt-8 min-h-80">
                  <h2 className="text-2xl font-black italic tracking-tighter uppercase mb-6 flex items-center gap-2">
                      <Sparkles className="text-purple-500" size={24}/> {smartTitle}
                  </h2>
                  <div className="flex gap-4 overflow-x-auto custom-scrollbar pb-4 snap-x">
                      <AnimatePresence>
                          {smartProducts.map((p) => {
                              return (
                                  <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} key={`smart-${p.id}`} className={`min-w-40 md:min-w-50 bg-white rounded-4xl border border-slate-100 shadow-sm flex flex-col group hover:shadow-md transition-all snap-center overflow-hidden ${p.videoUrl ? 'p-0' : 'p-4'}`}>
                                      {p.videoUrl ? (
                                          // --- MODO MERCADO LIVRE (VÍDEO EDGE-TO-EDGE) ---
                                          <>
                                              <div className="relative w-full aspect-9/16 bg-slate-900 cursor-pointer overflow-hidden" onClick={() => handleOpenProduct(p)}>
                                                  {/* VÍDEO NATIVO AUTOPLAY SILENCIOSO PREENCHENDO TUDO */}
                                                  <video 
                                                      src={p.videoUrl} 
                                                      autoPlay loop muted playsInline 
                                                      className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-110 transition-transform duration-700" 
                                                  />
                                                  
                                                  {/* PEQUENO BADGE DE VÍDEO NO CANTO (Bem clean) */}
                                                  <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md px-2 py-1 rounded-md flex items-center gap-1 z-10 shadow-lg">
                                                      <svg width="8" height="8" viewBox="0 0 24 24" fill="white" className="animate-pulse"><path d="M8 5v14l11-7z"/></svg>
                                                      <span className="text-[8px] font-black text-white tracking-widest uppercase">Vídeo</span>
                                                  </div>

                                                  {p.hasDiscount && p.discountPercentage && <span className="absolute top-3 right-3 bg-red-500 text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow-md z-10">-{p.discountPercentage}%</span>}
                                              </div>
                                              <div className="p-4 flex flex-col flex-1 bg-white">
                                                  <h3 className="font-bold text-slate-800 text-[11px] uppercase tracking-tight line-clamp-2 h-8 leading-tight mb-2 cursor-pointer" onClick={() => handleOpenProduct(p)}>{p.name}{isWeightedProduct(p) ? ' • R$/kg' : ''}</h3>
                                                  <div className="flex justify-between items-center mt-auto">
                                                      <div className="flex flex-col">
                                                          {Number(p.promotionalPrice) > 0 ? (
                                                              <>
                                                                  <span className="text-[10px] font-bold text-slate-400 line-through">R$ {Number(p.price).toFixed(2)}</span>
                                                                  <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.promotionalPrice).toFixed(2)}</span>
                                                              </>
                                                          ) : (
                                                              <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.price)?.toFixed(2)}</span>
                                                          )}
                                                      </div>
                                                      <button onClick={() => addToCart(p)} className={`w-8 h-8 rounded-full flex items-center justify-center shadow-md active:scale-90 ${currentTheme.primary} text-white`}><Plus size={16} /></button>
                                                  </div>
                                              </div>
                                          </>
                                      ) : (
                                          // --- MODO CONVENIÊNCIA ORIGINAL (IMAGEM QUADRADA) ---
                                          <>
                                              <div className="rounded-2xl bg-slate-50 mb-3 flex items-center justify-center overflow-hidden relative cursor-pointer aspect-square" onClick={() => handleOpenProduct(p)}>
                                                  {p.imageUrl ? (
                                                      <img 
                                                          src={optimizeCloudinary(p.imageUrl, 200)} 
                                                          alt={p.name} 
                                                          loading="lazy" 
                                                          decoding="async" 
                                                          className="h-full w-full object-contain p-2 group-hover:scale-110 transition-transform duration-500" 
                                                          onError={(e) => { 
                                                              e.target.onerror = null; 
                                                              e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300' viewBox='0 0 300 300'%3E%3Crect width='300' height='300' fill='%23f8fafc'/%3E%3Cpath d='M150 120a30 30 0 1 0 0 60 30 30 0 0 0 0-60zm0 45a15 15 0 1 1 0-30 15 15 0 0 1 0 30zM120 105h60l15 15h30v75H75v-75h30l15-15z' fill='%23cbd5e1'/%3E%3C/svg%3E"; 
                                                          }}
                                                      />
                                                  ) : (
                                                      <div className="w-full h-full flex items-center justify-center text-slate-300">
                                                          <Camera size={40} />
                                                      </div>
                                                  )}
                                                  {p.hasDiscount && p.discountPercentage && <span className="absolute top-2 left-2 bg-red-500 text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow-md">-{p.discountPercentage}%</span>}
                                                  {Number(p.promotionalPrice) > 0 && <div className="absolute top-2 right-2 bg-red-600 text-white text-[10px] font-black px-2 py-1 rounded-lg shadow-lg animate-pulse z-10">OFERTA 🔥</div>}
                                              </div>
                                              <h3 className="font-bold text-slate-800 text-[11px] uppercase tracking-tight line-clamp-2 h-8 leading-tight mb-2 cursor-pointer" onClick={() => handleOpenProduct(p)}>{p.name}{isWeightedProduct(p) ? ' • R$/kg' : ''}</h3>
                                              <div className="flex justify-between items-center mt-auto pt-2 border-t border-slate-50">
                                                  <div className="flex flex-col">
                                                      {Number(p.promotionalPrice) > 0 ? (
                                                          <>
                                                              <span className="text-[10px] font-bold text-slate-400 line-through">R$ {Number(p.price).toFixed(2)}</span>
                                                              <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.promotionalPrice).toFixed(2)}</span>
                                                          </>
                                                      ) : (
                                                          <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.price)?.toFixed(2)}</span>
                                                      )}
                                                  </div>
                                                  <button onClick={() => addToCart(p)} className={`w-8 h-8 rounded-full flex items-center justify-center shadow-md active:scale-90 ${currentTheme.primary} text-white`}><Plus size={16} /></button>
                                              </div>
                                          </>
                                      )}
                                  </motion.div>
                              );
                          })}
                      </AnimatePresence>
                  </div>
              </div>
          );
      })()}
      {/* --- FIM: VITRINE INTELIGENTE --- */}

      <main className="px-6 mb-20 mt-8 min-h-[80vh]">
        <h2 className="sr-only">Catálogo de Produtos</h2>
        {storeId === 'csi' && csiOptInLink && (
          <a href={csiOptInLink} target="_blank" rel="noopener noreferrer"
            className="mb-5 block rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-bold text-green-900 underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-700">
            Tenho 18 anos ou mais e quero receber novidades e ofertas da Conveniência Santa Isabel no WhatsApp
          </a>
        )}
        {layoutTheme === 'grid' ? (
            <div className="grid grid-cols-2 gap-4">
                <AnimatePresence>
                    {products.map((p, index) => { 
                        let hasStock = (p.stock && parseInt(p.stock) > 0) || !p.stock;
                        if (hasStock && marketingSettings?.enableIngredientsControl && p.consumedIngredients?.length > 0) {
                            for (let ci of p.consumedIngredients) {
                                const ingMem = ingredients.find(ing => ing.id === ci.ingredientId);
                                if (ingMem && Number(ingMem.stock || 0) < Number(ci.qty)) {
                                    hasStock = false;
                                    break;
                                }
                            }
                        }
                        return (
                            <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} key={p.id} className={`bg-white rounded-4xl border border-slate-100 shadow-sm flex flex-col h-full group hover:shadow-md transition-all overflow-hidden ${!hasStock ? 'opacity-60 grayscale' : ''} ${p.videoUrl ? 'p-0' : 'p-4'}`}>
                                {p.videoUrl ? (
                                    // --- MODO MERCADO LIVRE (VÍDEO EDGE-TO-EDGE) ---
                                    <>
                                        <div className="relative w-full aspect-9/16 bg-slate-900 cursor-pointer overflow-hidden shrink-0" onClick={() => hasStock ? handleOpenProduct(p) : null}>
                                            <video 
                                                src={p.videoUrl} 
                                                autoPlay loop muted playsInline 
                                                className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-110 transition-transform duration-700" 
                                            />
                                            <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md px-2 py-1 rounded-md flex items-center gap-1 z-10 shadow-lg">
                                                <svg width="8" height="8" viewBox="0 0 24 24" fill="white" className="animate-pulse"><path d="M8 5v14l11-7z"/></svg>
                                                <span className="text-[8px] font-black text-white tracking-widest uppercase">Vídeo</span>
                                            </div>
                                            {!hasStock && <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center font-black text-white text-xs uppercase backdrop-blur-sm z-20">Esgotado</div>}
                                            {p.hasDiscount && p.discountPercentage && <span className="absolute top-3 right-3 bg-red-500 text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow-md z-10">-{p.discountPercentage}%</span>}
                                        </div>
                                        <div className="p-4 flex flex-col flex-1 bg-white justify-between">
                                            <h3 className="font-bold text-slate-800 text-[11px] uppercase tracking-tight line-clamp-2 leading-tight mb-2 cursor-pointer" onClick={() => hasStock ? handleOpenProduct(p) : null}>{p.name}{isWeightedProduct(p) ? ' • R$/kg' : ''}</h3>
                                            <div className="flex justify-between items-center mt-auto pt-2">
                                                <div className="flex flex-col">
                                                    {Number(p.promotionalPrice) > 0 ? (
                                                        <>
                                                            <span className="text-[10px] font-bold text-slate-400 line-through">R$ {Number(p.price).toFixed(2)}</span>
                                                            <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.promotionalPrice).toFixed(2)}</span>
                                                        </>
                                                    ) : (
                                                        <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.price)?.toFixed(2)}</span>
                                                    )}
                                                </div>
                                                <button aria-label={`Adicionar ${p.name}`} onClick={() => hasStock && addToCart(p)} disabled={!isStoreOpenNow || !hasStock} className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-md active:scale-90 ${currentTheme.primary} text-white`}><Plus size={16} /></button>
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    // --- MODO PADRÃO (IMAGEM) ---
                                    <>
                                        <div className="rounded-2xl bg-slate-50 mb-3 flex items-center justify-center overflow-hidden relative cursor-pointer aspect-square shrink-0" onClick={() => hasStock ? handleOpenProduct(p) : null}>
                                            {p.imageUrl ? (
                                                <img 
                                                    src={optimizeCloudinary(p.imageUrl, 300)} 
                                                    alt={`${p.name} - ${p.category} na ${storeSettings.name}`} 
                                                    title={`${p.name} disponível para entrega na ${storeSettings.name}`} 
                                                    width="150" 
                                                    height="150" 
                                                    loading="lazy" 
                                                    decoding="async" 
                                                    className="w-full h-full object-contain p-2 group-hover:scale-110 transition-transform duration-500" 
                                                    onError={(e) => { 
                                                        e.target.onerror = null; 
                                                        e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300' viewBox='0 0 300 300'%3E%3Crect width='300' height='300' fill='%23f8fafc'/%3E%3Cpath d='M150 120a30 30 0 1 0 0 60 30 30 0 0 0 0-60zm0 45a15 15 0 1 1 0-30 15 15 0 0 1 0 30zM120 105h60l15 15h30v75H75v-75h30l15-15z' fill='%23cbd5e1'/%3E%3C/svg%3E"; 
                                                    }} 
                                                />
                                            ) : (
                                                <div className="w-full h-full flex flex-col items-center justify-center text-slate-300">
                                                    <Camera size={40} />
                                                </div>
                                            )}
                                            {!hasStock && <div className="absolute inset-0 bg-slate-900/50 flex items-center justify-center font-black text-white text-xs uppercase backdrop-blur-sm">Esgotado</div>}
                                            {p.hasDiscount && p.discountPercentage && <span className="absolute top-2 left-2 bg-red-500 text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow-md">-{p.discountPercentage}%</span>}
                                            {(Number(p.promotionalPrice) > 0 || p.hasDiscount) && <div className="absolute top-2 right-2 bg-red-600 text-white text-[10px] font-black px-2 py-1 rounded-lg shadow-lg animate-pulse z-10">OFERTA 🔥</div>}
                                            {p.isChilled && <div className="absolute bottom-2 right-2 bg-cyan-100 border border-cyan-300 text-[14px] p-1.5 rounded-full shadow-md flex items-center justify-center z-10 backdrop-blur-sm bg-opacity-90">❄️</div>}
                                        </div>
                                        <div className="flex flex-col flex-1 justify-between">
                                            <div>
                                                <h3 className="font-bold text-slate-800 text-[11px] uppercase tracking-tight line-clamp-2 leading-tight mb-1 cursor-pointer" onClick={() => hasStock ? handleOpenProduct(p) : null}>{p.name}{isWeightedProduct(p) ? ' • R$/kg' : ''}</h3>
                                                {p.description && <p className="text-[10px] text-slate-500 line-clamp-2 leading-tight mb-2">{p.description}</p>}
                                            </div>
                                            <div className="flex justify-between items-center mt-auto pt-2 border-t border-slate-50">
                                                <div>
                                                    {Number(p.promotionalPrice) > 0 ? (
                                                        <>
                                                            <span className="text-[10px] font-bold text-slate-400 line-through block">R$ {Number(p.price).toFixed(2)}</span>
                                                            <span className={`${currentTheme.text} font-black text-lg italic leading-none block`}>R$ {Number(p.promotionalPrice).toFixed(2)}</span>
                                                        </>
                                                    ) : (
                                                        <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.price)?.toFixed(2)}</span>
                                                    )}
                                                </div>
                                                <button aria-label={`Adicionar ${p.name} ao carrinho`} onClick={() => hasStock && addToCart(p)} disabled={!isStoreOpenNow || !hasStock} className={`p-2.5 rounded-xl shrink-0 active:scale-90 shadow-lg ${isStoreOpenNow && hasStock ? `${currentTheme.primary} text-white ${currentTheme.shadow}` : 'bg-slate-300 text-slate-500 cursor-not-allowed'}`}>
                                                    <ShoppingCart size={16} aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </motion.div>
                        );
                    })}
                </AnimatePresence>
            </div>
        ) : ( 
            <div className="flex flex-col gap-8">
                {displayCategories
                    .filter(c => c.id !== 'all') 
                    .map(cat => {
                        const categoryProducts = products.filter(p => 
                            (p.category === cat.name || (p.categories && p.categories.includes(cat.name))) && 
                            p.name.toLowerCase().includes(searchTerm.toLowerCase()) &&
                            ((p.stock && parseInt(p.stock) > 0) || !p.stock)
                        );
                        if (activeCategory !== 'all' && activeCategory !== cat.id) {
                            return null;
                        }
                        if (categoryProducts.length === 0) {
                            return null;
                        }

                        return (
                            <section key={cat.id} id={`category-${cat.id}`} className="flex flex-col gap-4">
                                <h2 className="text-2xl font-black italic tracking-tighter uppercase mb-4 sticky top-16 bg-slate-50 z-30 py-2">
                                    {cat.name}
                                </h2>
                                <AnimatePresence>
                                    {categoryProducts.map(p => {
                                        let hasStock = (p.stock && parseInt(p.stock) > 0) || !p.stock;
                                        if (hasStock && marketingSettings?.enableIngredientsControl && p.consumedIngredients?.length > 0) {
                                            for (let ci of p.consumedIngredients) {
                                                const ingMem = ingredients.find(ing => ing.id === ci.ingredientId);
                                                if (ingMem && Number(ingMem.stock || 0) < Number(ci.qty)) {
                                                    hasStock = false;
                                                    break;
                                                }
                                            }
                                        }
                                        return (
                                            <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} key={p.id} 
                                                onClick={() => hasStock ? handleOpenProduct(p) : null}
                                                className={`bg-white rounded-3xl border border-slate-100 shadow-sm p-4 flex gap-4 cursor-pointer hover:shadow-md transition-all active:scale-[0.98] ${!hasStock ? 'opacity-60 grayscale' : ''}`}
                                            >
                                                <div className="flex-1 flex flex-col justify-center">
                                                    <h3 className="font-black text-slate-800 text-sm leading-tight mb-1">{p.name}{isWeightedProduct(p) ? ' • R$/kg' : ''}</h3>
                                                    <p className="text-xs text-slate-500 line-clamp-2 mb-3 leading-relaxed">
                                                        {p.description || "Clique para ver mais detalhes e opções."}
                                                    </p>
                                                    <div className="mt-auto">
                                                        {Number(p.promotionalPrice) > 0 ? (
                                                            <div className="flex items-center gap-2">
                                                                <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.promotionalPrice).toFixed(2)}</span>
                                                                <span className="text-xs font-bold text-slate-400 line-through">R$ {Number(p.price).toFixed(2)}</span>
                                                            </div>
                                                        ) : (
                                                            <span className={`${currentTheme.text} font-black text-base italic leading-none`}>R$ {Number(p.price)?.toFixed(2)}</span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="w-28 h-28 shrink-0 relative rounded-2xl overflow-hidden bg-slate-50 border border-slate-100">
                                                    {p.videoUrl ? (
                                                        <VeloProductVideo 
                                                            videoUrl={p.videoUrl} 
                                                            thumbnailUrl={optimizeCloudinary(p.imageUrl, 200)} 
                                                            altText={p.name} 
                                                        />
                                                    ) : (
                                                        <img 
                                                        src={optimizeCloudinary(p.imageUrl, 200)} 
                                                        alt={p.name} 
                                                        width="112" 
                                                        height="112" 
                                                        loading="lazy" 
                                                        decoding="async" 
                                                        className="w-full h-full object-cover" 
                                                        onError={(e) => { 
                                                            e.target.onerror = null; 
                                                            e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300' viewBox='0 0 300 300'%3E%3Crect width='300' height='300' fill='%23f8fafc'/%3E%3Cpath d='M150 120a30 30 0 1 0 0 60 30 30 0 0 0 0-60zm0 45a15 15 0 1 1 0-30 15 15 0 0 1 0 30zM120 105h60l15 15h30v75H75v-75h30l15-15z' fill='%23cbd5e1'/%3E%3C/svg%3E"; 
                                                        }}
                                                    />  
                                                    )}
                                                    {(Number(p.promotionalPrice) > 0 || p.hasDiscount) && <span className="absolute top-0 left-0 bg-red-600 text-white text-[10px] font-black px-2 py-1 rounded-br-xl shadow-sm z-10">OFERTA 🔥</span>}
                                                    {p.hasDiscount && p.discountPercentage && <span className="absolute top-0 right-0 bg-red-500 text-white text-[10px] font-black px-2 py-1 rounded-bl-xl z-10">-{p.discountPercentage}%</span>}
                                                    {!hasStock && <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center font-black text-white text-[10px] uppercase tracking-widest backdrop-blur-sm">Esgotado</div>}
                                                    {p.isChilled && <span className="absolute bottom-1 right-1 bg-cyan-100 text-cyan-800 text-[10px] p-1 rounded-full leading-none shadow-sm z-10">❄️</span>}
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </AnimatePresence>
                            </section>
                        );
                    })}
            </div>
        )}
        {/* SKELETON DE CARREGAMENTO INICIAL (Evita CLS) */}
        {loading && products.length === 0 && (
             <div className="grid grid-cols-2 gap-4 mt-4">
                 {[1,2,3,4,5,6].map(n => (
                     <div key={n} className="bg-slate-100 animate-pulse h-62.5 rounded-4xl"></div>
                 ))}
             </div>
        )}
        
        <div ref={loaderRef} className="w-full h-10 mt-8 flex items-center justify-center">
            {loadingMore && <Loader2 className="animate-spin text-slate-400" size={24} />}
        </div>
      </main>

      {/* OTIMIZAÇÃO CLS: min-h-62.5 evita o Shift de Layout mapeado pelo Google */}
      <section className="px-6 py-10 bg-slate-100/50 text-center min-h-62.5 flex flex-col justify-center">
        <h2 className="text-slate-400 font-black text-[10px] uppercase tracking-[0.3em] mb-4">Estamos localizados em</h2>
        <div className="bg-white p-6 rounded-[2.5rem] shadow-sm max-w-md mx-auto border border-white w-full">
            <p className="font-black text-slate-800 uppercase tracking-tighter italic text-xl mb-1">{storeSettings.name || "Nossa Loja"}</p>
            <p className="text-slate-500 text-xs font-bold mb-6 uppercase tracking-widest px-4 leading-relaxed">
                {storeSettings.address || "Endereço não cadastrado"}
            </p>
            {storeSettings.address && (
                <a 
                    href={`https://maps.google.com/?q=${encodeURIComponent(storeSettings.address)}`} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-2 ${currentTheme.lightBg} ${currentTheme.text} px-6 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest ${currentTheme.hoverLightBg} transition-all`}
                >
                    Ver no Google Maps <ExternalLink size={14}/>
                </a>
            )}
        </div>
      </section>

     {/* --- INÍCIO: FAQ DINÂMICO (SEO) --- */}
      <section className="px-6 pb-10 max-w-2xl mx-auto">
          <div className="flex items-center gap-3 mb-6">
              <div className="bg-indigo-100 text-indigo-600 p-2.5 rounded-xl shadow-sm">
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
              </div>
              <h2 className="text-2xl font-black text-slate-900 tracking-tighter italic uppercase">Perguntas Frequentes</h2>
          </div>

          <div className="space-y-3">
              <details className="group bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex items-center justify-between gap-3 p-5 font-bold text-slate-800 cursor-pointer">
                      <div className="flex items-center gap-3">
                          <Clock size={18} className="text-blue-500" />
                          <span>Qual o horário de funcionamento?</span>
                      </div>
                      <span className="transition duration-300 group-open:rotate-180 text-slate-400">
                          <svg fill="none" height="24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" viewBox="0 0 24 24" width="24"><path d="M6 9l6 6 6-6"></path></svg>
                      </span>
                  </summary>
                  <div className="p-5 pt-0 text-sm text-slate-500 font-medium border-t border-slate-50 mt-1 leading-relaxed">
                      {(() => {
                          if (storeSettings.vacationMode?.active) {
                              return "No momento estamos em recesso/férias programadas. Retornaremos em breve!";
                          }

                          if (!storeSettings?.schedule) return "O nosso horário de atendimento varia de acordo com o dia.";
                          
                          const todayId = new Date().getDay();
                          
                          // Ajuste crucial: Tenta encontrar o dia de hoje no array dinâmico, se falhar, cai num fallback elegante.
                          const todayConfig = storeSettings.schedule[todayId];

                          if (!todayConfig || !todayConfig.open) {
                              return "Hoje estamos fechados para descanso. Verifique as nossas redes sociais ou simule um pedido para confirmar os horários de outros dias.";
                          }

                          // 🚨 CORREÇÃO: Garante que lê as horas do array (todayConfig.start) e não das variáveis globais antigas.
                          const safeStart = todayConfig.start || '08:00';
                          const safeEnd = todayConfig.end || '23:00';

                          let scheduleText = `Hoje atendemos das ${safeStart} às ${safeEnd}.`;
                          
                          if (todayConfig.splitShift && todayConfig.start2 && todayConfig.end2) {
                              scheduleText = `Hoje o nosso horário é dividido em dois turnos: das ${safeStart} às ${safeEnd} e depois retornamos das ${todayConfig.start2} às ${todayConfig.end2}.`;
                          }
                          return `${isStoreOpenNow ? 'Sim, estamos abertos agora! ' : 'No momento estamos fechados. '}${scheduleText}`;
                      })()}
                  </div>
              </details>

              <details className="group bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex items-center justify-between gap-3 p-5 font-bold text-slate-800 cursor-pointer">
                      <div className="flex items-center gap-3">
                          <CreditCard size={18} className="text-purple-500" />
                          <span>Quais são as formas de pagamento?</span>
                      </div>
                      <span className="transition duration-300 group-open:rotate-180 text-slate-400">
                          <svg fill="none" height="24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" viewBox="0 0 24 24" width="24"><path d="M6 9l6 6 6-6"></path></svg>
                      </span>
                  </summary>
                  <div className="p-5 pt-0 text-sm text-slate-500 font-medium border-t border-slate-50 mt-1 leading-relaxed">
                      {(() => {
                          const pm = storeSettings.acceptedPayments || { online: true, pix: true, cardDelivery: true, cashDelivery: true, cardPickup: true, cashPickup: true };
                          const methods = [];
                          
                          if (pm.online || pm.pix) {
                              methods.push("online e seguro direto pelo aplicativo (Cartão de Crédito e Pix)");
                          }
                          
                          const deliveryMethods = [];
                          if (pm.cardDelivery) deliveryMethods.push("máquina de cartão");
                          if (pm.cashDelivery) deliveryMethods.push("dinheiro");
                          
                          if (deliveryMethods.length > 0) {
                              methods.push(`pagar na entrega via ${deliveryMethods.join(" ou ")}`);
                          }
                          
                          if (methods.length === 0) return "Aceitamos pagamentos conforme combinado no nosso atendimento.";
                          
                          return `Para a sua comodidade, aceitamos pagamento ${methods.join(" ou então, poderá ")}.`;
                      })()}
                  </div>
              </details>

              <details className="group bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex items-center justify-between gap-3 p-5 font-bold text-slate-800 cursor-pointer">
                      <div className="flex items-center gap-3">
                          <MapPin size={18} className="text-green-500" />
                          <span>Vocês entregam no meu endereço?</span>
                      </div>
                      <span className="transition duration-300 group-open:rotate-180 text-slate-400">
                          <svg fill="none" height="24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" viewBox="0 0 24 24" width="24"><path d="M6 9l6 6 6-6"></path></svg>
                      </span>
                  </summary>
                  <div className="p-5 pt-0 text-sm text-slate-500 font-medium border-t border-slate-50 mt-1 leading-relaxed">
                      {(() => {
                          const isDelivery = storeSettings.deliveryEnabled !== false;
                          const isPickup = storeSettings.pickupEnabled !== false;
                          
                          if (!isDelivery && isPickup) {
                              return "No momento não estamos a fazer entregas na residência. A nossa loja funciona exclusivamente com a opção de Retirada no Balcão.";
                          }
                          
                          let text = `Atendemos uma vasta região. É super simples: basta adicionar os produtos que deseja ao carrinho, introduzir o seu endereço de entrega e o nosso sistema irá calcular a viabilidade e a taxa de frete na hora.`;
                          
                          if (isPickup) {
                              text += " Caso prefira, disponibilizamos também a opção de retirar a sua encomenda no nosso balcão, totalmente sem custos de entrega.";
                          }
                          
                          return text;
                      })()}
                  </div>
              </details>

              {/* PERGUNTAS DINÂMICAS DO LOJISTA (ADITIVO) */}
              {storeSettings?.faq && storeSettings.faq.length > 0 && storeSettings.faq.map((item, index) => (
                  <details key={index} className="group bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden [&_summary::-webkit-details-marker]:hidden animate-in fade-in slide-in-from-top-2">
                      <summary className="flex items-center justify-between gap-3 p-5 font-bold text-slate-800 cursor-pointer">
                          <div className="flex items-center gap-3">
                              <MessageSquare size={18} className="text-blue-500" />
                              <span>{item.question}</span>
                          </div>
                          <span className="transition duration-300 group-open:rotate-180 text-slate-400">
                              <svg fill="none" height="24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" viewBox="0 0 24 24" width="24"><path d="M6 9l6 6 6-6"></path></svg>
                          </span>
                      </summary>
                      <div className="p-5 pt-0 text-sm text-slate-500 font-medium border-t border-slate-50 mt-1 leading-relaxed">
                          {item.answer}
                      </div>
                  </details>
              ))}
          </div>
      </section>

      {/* --- FIM: FAQ DINÂMICO --- */}
      {/* --- SEÇÃO QUEM SOMOS (ADITIVO PARA GEO/AEO) --- */}
      {storeSettings?.aboutText && (
          <section className="px-6 py-12 max-w-2xl mx-auto border-t border-slate-100 mt-10">
              <div className="bg-white p-8 md:p-10 rounded-[2.5rem] shadow-sm border border-slate-50 relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-6 opacity-5 pointer-events-none">
                      <Store size={120} />
                  </div>
                  <h2 className="text-2xl font-black text-slate-900 tracking-tighter italic uppercase mb-4">Nossa História</h2>
                  <p className="text-sm text-slate-500 font-medium leading-relaxed whitespace-pre-wrap">
                      {storeSettings.aboutText}
                  </p>
              </div>
          </section>
      )}

      <section className="px-6 pb-10 max-w-2xl mx-auto">
          <Suspense fallback={<div className="h-20 flex items-center justify-center text-slate-400 font-bold text-xs uppercase tracking-widest">Carregando avaliações...</div>}>
              <Reviews storeId={storeId} customerPhone={customer.phone} />
          </Suspense>
      </section>

      <footer className="p-12 text-center">
        {/* --- INÍCIO: EXIBIÇÃO DO CNPJ --- */}
        {storeSettings.cnpj && (
            <p className="text-slate-400 font-bold text-[10px] uppercase tracking-widest mb-6">
                CNPJ: {storeSettings.cnpj}
            </p>
        )}
        {/* --- FIM: EXIBIÇÃO DO CNPJ --- */}
        
        <p 
            className="text-slate-300 font-black text-[9px] uppercase tracking-[0.3em] mb-6 cursor-pointer"
            onClick={() => setShowWaiterLogin(true)}
        >
            Plataforma de Vendas {isWaiterMode ? ' (Modo Garçom ATIVO)' : ''}
        </p>
        <a 
          href="https://velodelivery.com.br"
          target="_blank" 
          rel="noopener noreferrer" 
          className="inline-flex flex-col items-center opacity-30 grayscale hover:opacity-100 hover:grayscale-0 transition-all cursor-pointer"
        >
          <img src="/logo retangular Velo Delivery.png" alt="Velo Delivery" width="120" height="24" loading="lazy" decoding="async" className="h-6 w-auto mb-2" />
          <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Powered by VELO DELIVERY</p>
        </a>
        <div className="flex gap-4 justify-center text-sm text-gray-500 mt-8 mb-4">
            <a href="/politicas" className="hover:underline">Política de Privacidade</a>
            <a href="/politicas" className="hover:underline">Trocas e Devoluções</a>
            <a href="/politicas" className="hover:underline">Política de Entrega</a>
        </div>
      </footer>

      {/* --- POPUP DE PROVA SOCIAL VISUAL --- */}
      <AnimatePresence>
          {socialProof.visible && (
              <motion.div 
                  initial={{ opacity: 0, y: 50, scale: 0.9 }} 
                  animate={{ opacity: 1, y: 0, scale: 1 }} 
                  exit={{ opacity: 0, y: 20, scale: 0.9 }} 
                  className="fixed bottom-28 left-4 right-4 md:left-auto md:right-auto w-[calc(100%-2rem)] max-w-104 mx-auto bg-white rounded-2xl shadow-2xl border-l-4 border-green-500 p-4 z-40 flex items-center gap-4"
              >
                  <div className="bg-green-100 p-2 rounded-full shrink-0">
                      <CheckCircle size={20} className="text-green-600" />
                  </div>
                  <div className="flex-1 overflow-hidden">
                      <p className="text-xs font-black text-slate-800 uppercase tracking-widest mb-0.5">Compra Verificada</p>
                      <p className="text-xs text-slate-500 font-bold truncate">
                          {socialProof.name} comprou <span className="text-slate-700">{socialProof.product}</span>
                      </p>
                  </div>
              </motion.div>
          )}
      </AnimatePresence>

      </>
   )}

      <nav aria-label="Navegação Principal do Aplicativo" className="fixed bottom-0 left-0 right-0 mx-auto w-full max-w-md bg-white border-t border-slate-100 pb-2 pt-2 z-50 flex justify-around items-end px-2 shadow-[0_-5px_15px_rgba(0,0,0,0.05)] rounded-t-3xl">
        {/* Tab 1: Pedidos */}
        <button aria-label="Ver Meus Pedidos" onClick={() => setShowLastOrders(true)} className="flex flex-col items-center justify-center gap-1 w-16 p-2 text-slate-400 hover:text-slate-800 transition-colors active:scale-95">
            <List size={22} aria-hidden="true" />
            <span className="text-[9px] font-black uppercase tracking-wider">Pedidos</span>
        </button>

        {/* Tab 2: Acompanhar (Apenas se houver pedido ativo) */}
        <AnimatePresence>
        {activeOrderId && (
            <motion.button aria-label="Acompanhar Entrega do Pedido Atual" initial={{ scale: 0, width: 0 }} animate={{ scale: 1, width: '4rem' }} exit={{ scale: 0, width: 0 }} onClick={() => navigate(`/track/${activeOrderId}`)} className="flex flex-col items-center justify-center gap-1 p-2 text-purple-600 hover:text-purple-800 transition-colors active:scale-95">
                <Truck size={22} className="animate-pulse" aria-hidden="true" />
                <span className="text-[9px] font-black uppercase tracking-wider">Acompanhar</span>
            </motion.button>
        )}
        </AnimatePresence>

        {/* Tab 3: Carrinho (Centro Flutuante Destacado) */}
        <div className="relative flex flex-col items-center justify-center -mt-8">
            <button 
                aria-label="Abrir Carrinho de Compras"
                onClick={() => setShowCheckout(true)} 
                className={`w-14 h-14 rounded-full flex items-center justify-center shadow-lg text-white ${currentTheme.primary} ${currentTheme.hoverPrimary} active:scale-95 transition-all border-4 border-white`}
            >
                <ShoppingCart size={24} aria-hidden="true" />
            </button>
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-800 mt-1">Carrinho</span>
            
            <AnimatePresence>
                {cart.length > 0 && (
                <motion.div aria-label={`${cart.length} itens no carrinho`} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="absolute top-0 right-0 bg-red-500 text-white text-[10px] font-black rounded-full w-5 h-5 flex items-center justify-center border-2 border-white shadow-sm z-60">
                    {cart.reduce((acc, item) => acc + (isWeightedProduct(item) ? 1 : Number(item.quantity)), 0)}
                </motion.div>
                )}
            </AnimatePresence>
        </div>

        {/* Tab 4: Prêmios VIP */}
        <button aria-label="Acessar Clube VIP e Prêmios" onClick={() => setShowVipArea(true)} className="relative flex flex-col items-center justify-center gap-1 w-16 p-2 text-slate-400 hover:text-slate-800 transition-colors active:scale-95">
            <Gift size={22} className={marketingSettings?.loyaltyActive ? "text-fuchsia-500" : ""} aria-hidden="true" />
            <span className="text-[9px] font-black uppercase tracking-wider">Prêmios</span>
            {marketingSettings?.influencerTiers?.length > 0 && (
              <span className="absolute top-2 right-3 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500 border border-white"></span>
              </span>
            )}
        </button>
      </nav>

      <AnimatePresence>
        {showCheckout && (
          <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm flex justify-center items-end sm:items-center z-100 p-0 sm:p-4">
            <motion.div initial={{y:"100%"}} animate={{y:0}} exit={{y:"100%"}} className="bg-white w-full max-w-md rounded-t-[2.5rem] sm:rounded-[2.5rem] p-6 pb-12 relative max-h-[90vh] overflow-y-auto custom-scrollbar shadow-2xl flex flex-col">
              <button onClick={() => setShowCheckout(false)} className="absolute top-6 right-6 text-slate-300 hover:text-red-500 transition-colors z-20"><X size={28}/></button>
              <h2 className="text-3xl font-black text-slate-900 mb-2 tracking-tighter italic pr-8">SEU PEDIDO</h2>
              {!isWaiterMode && storeSettings.freeShippingThreshold > 0 && (
                  <div className="mb-6 bg-slate-50 p-4 rounded-3xl border border-slate-100">
                      {(() => {
                          const currentTotal = cart.reduce((acc, i) => acc + (Number(i.price) * Number(i.quantity)), 0);
                          const goal = Number(storeSettings.freeShippingThreshold);
                          const missing = goal - currentTotal;
                          const progress = Math.min((currentTotal / goal) * 100, 100);

                          if (missing <= 0) {
                              return (
                                  <div className="flex items-center justify-center gap-2 text-green-600 font-black uppercase text-xs animate-bounce">
                                      <Crown size={16} /> Parabéns! Frete Grátis Conquistado!
                                  </div>
                              );
                          } else {
                              return (
                                  <>
                                      <p className="text-xs font-bold text-slate-500 mb-2 text-center">
                                          Faltam <span className="text-slate-900 font-black">R$ {missing.toFixed(2)}</span> para Frete Grátis
                                      </p>
                                      <div className="h-3 w-full bg-slate-200 rounded-full overflow-hidden">
                                          <div 
                                              style={{ width: `${progress}%` }}
                                              className={`h-full bg-linear-to-r ${currentTheme.gradientFrom} ${currentTheme.gradientTo} transition-all duration-500`}
                                          />
                                      </div>
                                  </>
                              );
                          }
                      })()}
                  </div>
              )}

              {cart.length === 0 ? <p className="text-center py-10 font-bold text-slate-500">Carrinho vazio.</p> : (
                <>
                  <div className="space-y-4 mb-8 mt-4">
                    {cart.map(item => (
                      <div key={item.cartItemId || item.id} className={`flex items-center justify-between p-4 rounded-2xl border ${item.isReward ? 'bg-teal-50 border-teal-200 shadow-sm' : 'bg-slate-50 border-slate-100'}`}>
                        <div className="flex items-center gap-3">
                            <img src={item.imageUrl} alt={item.name} width="48" height="48" loading="lazy" decoding="async" className={`w-12 h-12 object-contain rounded-lg p-1 ${item.isReward ? 'bg-teal-100' : 'bg-white'}`}/>
                            <div className={`text-sm font-bold ${item.isReward ? 'text-teal-800' : ''}`}>{item.name}</div>
                        </div>
                        {item.observation && (
                            <span className="block text-[10px] text-orange-600 font-bold leading-tight mt-1 bg-orange-50 p-1.5 rounded-md border border-orange-100">
                                Obs: {item.observation}
                            </span>
                        )}
                        <div className="flex items-center gap-2">
                            {item.isReward ? (
                                <span className="bg-teal-500 text-white px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest whitespace-nowrap">
                                    Grátis ({item.quantity}x)
                                </span>
                            ) : (
                                <>
                                    <button aria-label={`Diminuir quantidade de ${item.name}`} onClick={() => updateQuantity(item.id, isWeightedProduct(item) ? -(getWeightStepGrams(item) / 1000) : -1)} className="p-1"><Minus size={16}/></button><span className="text-xs whitespace-nowrap">{formatCartQuantity(item)}</span><button aria-label={`Aumentar quantidade de ${item.name}`} onClick={() => updateQuantity(item.id, isWeightedProduct(item) ? getWeightStepGrams(item) / 1000 : 1)} className="p-1"><Plus size={16}/></button>
                                    <button onClick={() => removeFromCart(item.id)} className="p-1 text-red-500"><Trash2 size={16}/></button>
                                </>
                            )}
                        </div>
                      </div>
                    ))}
                  </div> 
                  <p className="font-black text-xs text-slate-400 uppercase mt-8 ml-4 tracking-widest">Detalhes de Entrega:</p>
                  
                  {tableSession && (
                      <div className="bg-yellow-100 border border-yellow-300 p-4 rounded-2xl mb-4 mt-2 flex flex-col md:flex-row items-center justify-between gap-4 shadow-sm animate-pulse">
                          <p className="text-yellow-800 font-bold text-sm">
                              📍 Pedido vinculado à <strong className="font-black">Mesa {tableSession}</strong>. Não está no restaurante?
                          </p>
                          <button 
                              onClick={() => {
                                  localStorage.removeItem('veloTableSession');
                                  window.location.reload();
                              }}
                              className="bg-yellow-200 hover:bg-yellow-300 text-yellow-900 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all whitespace-nowrap active:scale-95"
                          >
                              Limpar Mesa
                          </button>
                      </div>
                  )}

                  <div className="mb-6">
                    {useSavedAddress && !tableSession && customer.deliveryMethod !== 'pickup' && !isWaiterMode ? (
                        <div className="bg-blue-50 p-6 rounded-4xl border border-blue-100 shadow-sm relative animate-in fade-in zoom-in-95">
                            <h3 className="text-2xl font-black text-blue-900 mb-2 tracking-tighter italic">Olá, {customer.name.split(' ')[0]}! 👋</h3>
                            <p className="text-sm font-bold text-blue-700 mb-5 leading-relaxed">
                                Entregar neste endereço?<br/>
                                <span className="font-black text-blue-900">{customer.street}, {customer.number}</span>
                                {customer.neighborhood && <span className="font-medium text-blue-800"> - {customer.neighborhood}</span>}
                            </p>
                            
                            <div className="flex gap-2">
                                <button 
                                    type="button" 
                                    onClick={() => {
                                        const el = document.getElementById('area-pagamento');
                                        if (el) {
                                            // Timeout para garantir que a DOM atualizou antes do scroll
                                            setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
                                        }
                                    }}
                                    className="flex-1 bg-blue-600 text-white text-xs font-black uppercase tracking-widest py-4 rounded-xl shadow-md active:scale-95 transition-all"
                                >
                                    ✅ Sim, Entregar Aqui
                                </button>
                                <button 
                                    type="button" 
                                    onClick={() => setUseSavedAddress(false)} 
                                    className="text-xs font-black uppercase tracking-widest text-slate-500 bg-white px-4 py-4 rounded-xl shadow-sm border border-slate-200 active:scale-95 transition-all"
                                >
                                    Alterar Dados
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="animate-in fade-in slide-in-from-top-2">
                            <input type="text" placeholder="Nome do Cliente" className="w-full p-5 bg-slate-50 rounded-4xl font-bold mb-3 shadow-inner border-none focus:ring-2 ring-blue-500 outline-none" value={customer.name} onChange={e => handleCustomerChange('name', e.target.value)} />
                            
                            {isWaiterMode ? (
                                <>
                                    <input type="tel" placeholder="WhatsApp (Opcional)" className="w-full p-5 bg-slate-50 rounded-4xl font-bold mb-3 shadow-inner border-none focus:ring-2 ring-blue-500 outline-none" value={customer.phone} onChange={e => handleCustomerChange('phone', e.target.value)} />
                                    <div className="bg-yellow-50 p-4 rounded-4xl border border-yellow-200 mb-3">
                                        <label className="text-xs font-black uppercase text-yellow-700 ml-2 mb-1 block">Número da Mesa *</label>
                                        <input type="number" placeholder="Ex: 12" className="w-full p-4 bg-white rounded-xl font-black text-xl text-center shadow-inner border-none outline-none focus:ring-2 ring-yellow-400" value={tableNumber} onChange={e => setTableNumber(e.target.value)} />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <input type="tel" placeholder="WhatsApp (DDD + Número)" className="w-full p-5 bg-slate-50 rounded-4xl font-bold mb-3 shadow-inner border-none focus:ring-2 ring-blue-500 outline-none" value={customer.phone} onChange={e => handleCustomerChange('phone', e.target.value)} />
                                    
                            {/* O Módulo de CPF foi movido para baixo para não sumir quando o cliente for recorrente */}

                                    {/* --- MÓDULO DE FLORICULTURA E PRESENTES --- */}
                                    {storeSettings?.storeNiche === 'floricultura' && (
                                        <div className="mb-5 p-5 bg-pink-50 border border-pink-200 rounded-3xl flex flex-col gap-4 shadow-sm animate-in fade-in zoom-in-95">
                                            <h3 className="text-sm font-black italic text-pink-800 flex items-center gap-2 uppercase tracking-widest">
                                                🎁 É para Presente?
                                            </h3>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                <input 
                                                    type="text" 
                                                    value={customer.recipientName || ''} 
                                                    onChange={(e) => handleCustomerChange('recipientName', e.target.value)} 
                                                    className="p-4 bg-white border-none rounded-2xl w-full shadow-inner focus:ring-2 focus:ring-pink-400 outline-none font-bold text-sm text-slate-700" 
                                                    placeholder="Nome de quem vai receber" 
                                                />
                                                <input 
                                                    type="tel" 
                                                    value={customer.recipientPhone || ''} 
                                                    onChange={(e) => handleCustomerChange('recipientPhone', e.target.value)} 
                                                    className="p-4 bg-white border-none rounded-2xl w-full shadow-inner focus:ring-2 focus:ring-pink-400 outline-none font-bold text-sm text-slate-700" 
                                                    placeholder="WhatsApp do Destinatário" 
                                                />
                                            </div>

                                            <textarea 
                                                value={customer.giftMessage || ''} 
                                                onChange={(e) => handleCustomerChange('giftMessage', e.target.value)} 
                                                className="p-4 bg-white border-none rounded-2xl w-full shadow-inner focus:ring-2 focus:ring-pink-400 outline-none font-bold text-sm text-slate-700 resize-none custom-scrollbar" 
                                                rows="2" 
                                                placeholder="Mensagem do Cartãozinho (Opcional)"
                                            ></textarea>

                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="flex flex-col gap-1">
                                                    <label className="text-[10px] font-bold text-pink-700 uppercase tracking-widest pl-2">Data da Entrega</label>
                                                    <input 
                                                        type="date" 
                                                        value={customer.scheduledDate || ''} 
                                                        onChange={(e) => handleCustomerChange('scheduledDate', e.target.value)} 
                                                        className="p-4 bg-white border-none rounded-2xl w-full shadow-inner focus:ring-2 focus:ring-pink-400 outline-none font-bold text-sm text-slate-700 text-center" 
                                                    />
                                                </div>
                                                <div className="flex flex-col gap-1">
                                                    <label className="text-[10px] font-bold text-pink-700 uppercase tracking-widest pl-2">Horário / Período</label>
                                                    <input 
                                                        type="time" 
                                                        value={customer.scheduledTime || ''} 
                                                        onChange={(e) => handleCustomerChange('scheduledTime', e.target.value)} 
                                                        className="p-4 bg-white border-none rounded-2xl w-full shadow-inner focus:ring-2 focus:ring-pink-400 outline-none font-bold text-sm text-slate-700 text-center" 
                                                    />
                                                </div>
                                            </div>

                                            <label className="flex items-center gap-3 mt-1 bg-white p-4 rounded-2xl cursor-pointer shadow-inner border border-pink-100">
                                                <input 
                                                    type="checkbox" 
                                                    checked={customer.isAnonymous || false} 
                                                    onChange={(e) => handleCustomerChange('isAnonymous', e.target.checked)} 
                                                    className="w-5 h-5 accent-pink-600 rounded cursor-pointer shrink-0" 
                                                />
                                                <span className="text-xs font-bold text-slate-600 leading-tight">
                                                    <span className="text-pink-700 font-black uppercase">Enviar como Anônimo 🤫</span> <br/> 
                                                    (Esconder meu nome na entrega)
                                                </span>
                                            </label>
                                        </div>
                                    )}
                                    {/* ------------------------------------------- */}

                                    {/* CONTROLE INTELIGENTE DE BOTÕES DE ENTREGA/RETIRADA */}
                                    {!tableSession && ((storeSettings?.deliveryEnabled !== false) || (storeSettings?.pickupEnabled !== false)) && (
                                        <div className="flex gap-2 mb-3 mt-2">
                                            {storeSettings?.deliveryEnabled !== false && (
                                               <button 
                                                    type="button"
                                                    onClick={() => handleCustomerChange('deliveryMethod', 'delivery')}
                                                    className={`flex-1 py-4 rounded-4xl font-black text-[10px] uppercase tracking-widest transition-all ${customer.deliveryMethod === 'delivery' ? 'bg-blue-600 text-white shadow-md' : 'bg-slate-50 text-slate-400 hover:bg-slate-100'}`}
                                                >
                                                    🛵 Entrega
                                                </button>
                                            )}
                                            {storeSettings?.pickupEnabled !== false && (
                                                <button 
                                                    type="button"
                                                    onClick={() => {
                                                        handleCustomerChange('deliveryMethod', 'pickup');
                                                    }}
                                                    className={`flex-1 py-4 rounded-4xl font-black text-[10px] uppercase tracking-widest transition-all ${customer.deliveryMethod === 'pickup' ? 'bg-blue-600 text-white shadow-md' : 'bg-slate-50 text-slate-400 hover:bg-slate-100'}`}
                                                >
                                                    🏪 Retirar na Loja
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    {!tableSession && customer.deliveryMethod !== 'pickup' && (
                                        <div className="animate-in fade-in slide-in-from-top-2">
                                            <div className="relative">
                                              <input type="tel" placeholder="CEP" maxLength="9" className="w-full p-5 bg-slate-50 rounded-4xl font-bold mb-3 shadow-inner border-none focus:ring-2 ring-blue-500 outline-none" value={customer.cep} onChange={e => handleCustomerChange('cep', e.target.value)} />
                                              {isCepLoading && <Loader2 className={`animate-spin absolute right-5 top-5 text-${currentTheme.ringColor}`}/>}
                                            </div>
                                            {customer.street && (
                                              <>
                                                  <input type="text" value={customer.street} disabled className="w-full p-5 bg-slate-200 text-slate-500 rounded-4xl mb-3 font-bold"/>
                                                  <input type="text" placeholder="Número / Complemento" className="w-full p-5 bg-slate-50 rounded-4xl font-bold mb-3 shadow-inner border-none focus:ring-2 ring-blue-500 outline-none" value={customer.number} onChange={e => handleCustomerChange('number', e.target.value)}/>
                                              </>
                                            )}
                                        </div>
                                    )}
                                </>
                            )}
                       </div>
                    )}
                  </div>

                  

                  {/* Fix Visual: Só exibe mensagens de erro ou taxa de CEP se o método de entrega for 'delivery' */}
                  {!isWaiterMode && !tableSession && customer.deliveryMethod === 'delivery' && cepError && <p className="text-red-500 text-xs font-bold text-center mb-4">{cepError}</p>}
                  {!isWaiterMode && !tableSession && customer.deliveryMethod === 'delivery' && deliveryAreaMessage && !cepError && <p className={`${currentTheme.text} text-xs font-bold text-center mb-4`}>{deliveryAreaMessage}</p>}

                  <p className="font-black text-xs text-slate-400 uppercase mt-8 ml-4 tracking-widest">Cupom de Desconto:</p>
                  <div className="flex gap-2 mt-2">
                    <input type="text" placeholder="Insira o código do cupom" className="flex-1 min-w-0 p-4 md:p-5 bg-slate-50 rounded-4xl font-bold shadow-inner border-none text-sm md:text-base" value={couponCode} onChange={e => setCouponCode(e.target.value)} />
                    <button onClick={applyCoupon} className={`${currentTheme.primary} text-white px-5 py-4 md:p-5 rounded-4xl font-black uppercase shadow-xl ${currentTheme.hoverPrimary} shrink-0 text-sm md:text-base`}>Aplicar</button>
                  </div>
                  {couponError && <p className={`text-xs font-bold text-center mt-2 ${appliedCoupon ? 'text-green-500' : 'text-red-500'}`}>{couponError}</p>}

                  {upsellProducts.length > 0 && (
                      <div className="mt-8 pt-6 border-t border-slate-100">
                          <p className="font-black text-xs text-slate-400 uppercase ml-4 tracking-widest mb-4">Que tal pedir também?</p>
                          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
      {upsellProducts.map(p => (
          <div key={p.id} className="shrink-0 w-36 bg-slate-50 rounded-2xl border border-slate-100 p-3 text-center relative">
              <img 
                  src={optimizeCloudinary(p.imageUrl, 200)} 
                  alt={p.name} 
                  width="112" 
                  height="112" 
                  loading="lazy" 
                  decoding="async" 
                  className="w-24 h-24 object-contain mx-auto mb-2 rounded-xl" 
                  onError={(e) => { 
                      e.target.onerror = null; 
                      e.target.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300' viewBox='0 0 300 300'%3E%3Crect width='300' height='300' fill='%23f8fafc'/%3E%3Cpath d='M150 120a30 30 0 1 0 0 60 30 30 0 0 0 0-60zm0 45a15 15 0 1 1 0-30 15 15 0 0 1 0 30zM120 105h60l15 15h30v75H75v-75h30l15-15z' fill='%23cbd5e1'/%3E%3C/svg%3E"; 
                  }}
              />
              <p className="font-bold text-sm leading-tight line-clamp-2 mb-1">{p.name}</p>
                                      <p className={`${currentTheme.text} font-black text-sm`}>
                                          R$ {Number(p.promotionalPrice) > 0 ? Number(p.promotionalPrice).toFixed(2) : Number(p.price).toFixed(2)}
                                      </p>
                                      <button onClick={() => addToCart(p, 1, true)} className={`absolute bottom-3 right-3 p-1.5 ${currentTheme.primary} text-white rounded-full`}><Plus size={16}/></button>
                                  </div>
                              ))}
                          </div>
                      </div>
                  )}

                  {storeId === 'csi' && !isWaiterMode && !tableSession && (
                    <section className="my-5 rounded-2xl border border-green-200 bg-green-50 p-4" aria-label="Preferências de ofertas pelo WhatsApp">
                      <p className="mb-3 text-sm font-black text-green-900">Receber novidades da Santa Isabel? (opcional)</p>
                      <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-800">
                        <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-green-700"
                          checked={csiMarketingOptIn}
                          onChange={event => { setCsiMarketingOptIn(event.target.checked); if (!event.target.checked) setCsiAdultConfirmed(false); }} />
                        <span>Quero receber ofertas e novidades da Conveniência Santa Isabel pelo WhatsApp. Posso cancelar a qualquer momento respondendo PARAR.</span>
                      </label>
                      {csiMarketingOptIn && (
                        <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm text-slate-800">
                          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-green-700"
                            checked={csiAdultConfirmed}
                            onChange={event => setCsiAdultConfirmed(event.target.checked)} />
                          <span>Confirmo que tenho 18 anos ou mais.</span>
                        </label>
                      )}
                      {csiMarketingOptIn && !csiAdultConfirmed && (
                        <p className="mt-2 text-xs font-medium text-amber-800">A autorização de promoções só será registrada após a confirmação de maioridade.</p>
                      )}
                    </section>
                  )}
                  {!isWaiterMode && (
                      <>
                          <p className="font-black text-xs text-slate-400 uppercase mt-4 ml-4 tracking-widest">Pagamento:</p>
                          <div id="area-pagamento">
                           <div className="grid grid-cols-2 gap-2 mt-2">
                             {(() => {
                                   const pmConfig = storeSettings.acceptedPayments || { online: true, pix: true, cardDelivery: true, cashDelivery: true, cardPickup: true, cashPickup: true };
                                    
                                    const hasVeloPayPix = storeSettings?.velopayStatus === 'active' || storeSettings?.velopayStatus === true;
                                    const hasVeloPayCredit = storeSettings?.velopayCreditStatus === 'active';
                                    const hasStripe = STRIPE_ENABLED && !!storeSettings?.stripeConnectId;
                                    const hasMP = !!marketingSettings?.integrations?.mercadopago?.accessToken;
                                    const hasMPPublicKey = !!marketingSettings?.integrations?.mercadopago?.publicKey;
                                    const hasGateway = hasStripe || hasMP;
                                    const isPickup = customer.deliveryMethod === 'pickup';

                                   // Para o cliente, não importa qual banco processa. Ofertamos opções claras.
                                    let allMethods =[
                                        { id: 'velo_credito', name: 'CARTÃO VELO (LIMITE)', icon: <div className="flex flex-col items-center gap-1"><CreditCard size={20}/><span className="bg-[#009EE3] text-white text-[7px] px-1.5 py-0.5 rounded-sm tracking-wider shadow-sm font-bold leading-none">MERCADO PAGO</span></div>, showIf: marketingSettings?.veloCardEnabled && hasMP && hasMPPublicKey && pmConfig.online !== false, isVeloCard: true },
                                        { id: 'binance_pay', name: 'CRIPTO (BINANCE)', icon: <Bitcoin size={24}/>, showIf: !!pmConfig.binance_pay, isCrypto: true },
                                        { id: 'velopay_pix', name: 'PIX (NA HORA)', icon: <QrCode size={24}/>, showIf: hasVeloPayPix && pmConfig.pix !== false, isPixHighlight: true },
                                        { id: 'pix', name: 'PIX (NA HORA)', icon: <QrCode size={24}/>, showIf: hasGateway && pmConfig.pix !== false && !hasVeloPayPix, isPixHighlight: true },
                                        { id: 'velopay_credit', name: 'CARTÃO (APP)', icon: <CreditCard size={20}/>, showIf: hasVeloPayCredit && pmConfig.online !== false, isPremium: true },
                                        { id: 'mp_transparent', name: 'CARTÃO (APP)', icon: <CreditCard size={20}/>, showIf: hasMP && hasMPPublicKey && pmConfig.online !== false && !hasVeloPayCredit, isPremium: true },
                                        { id: 'online', name: `CARTÃO (SITE)`, icon: <CreditCard size={20}/>, showIf: hasGateway && pmConfig.online !== false && !hasVeloPayCredit && !hasMPPublicKey },
                                        { id: 'voucherOnline', name: 'VALE REFEIÇÃO (SITE)', icon: <CreditCard size={20}/>, showIf: hasMP && pmConfig.voucherOnline === true, isPremium: true },
                                        { id: 'offline_credit_card', name: 'MÁQUINA NA ENTREGA', icon: <Truck size={20}/>, showIf: !isPickup && pmConfig.cardDelivery !== false },
                                        { id: 'voucherDelivery', name: 'VALE REFEIÇÃO NA ENTREGA', icon: <Truck size={20}/>, showIf: !isPickup && pmConfig.voucherDelivery === true },
                                        { id: 'dinheiro', name: 'DINHEIRO (ENTREGA)', icon: <Banknote size={20}/>, showIf: !isPickup && pmConfig.cashDelivery !== false },
                                        { id: 'cardPickup', name: 'CARTÃO NO BALCÃO', icon: <CreditCard size={20}/>, showIf: isPickup && pmConfig.cardPickup !== false },
                                        { id: 'voucherPickup', name: 'VALE REFEIÇÃO NO BALCÃO', icon: <CreditCard size={20}/>, showIf: isPickup && pmConfig.voucherPickup === true },
                                        { id: 'cashPickup', name: 'DINHEIRO NO BALCÃO', icon: <Banknote size={20}/>, showIf: isPickup && pmConfig.cashPickup !== false },
                                    ];

                                    return allMethods.filter(m => m.showIf).map(m => {
                                        // Regras de cores atrativas com base na escolha do Lojista/Cliente
                                        const isSelected = customer.payment === m.id;
                                        let btnClasses = 'border-transparent bg-slate-50 text-slate-400 hover:bg-slate-100'; 
                                        
                                        if (isSelected) {
                                            if (m.isPixHighlight) btnClasses = 'bg-emerald-500 border-emerald-500 text-white shadow-lg scale-[1.02] ring-2 ring-emerald-300 ring-offset-2';
                                            else if (m.isVeloCard) btnClasses = 'bg-slate-900 border-slate-900 text-white shadow-lg shadow-blue-500/50 scale-[1.02] ring-2 ring-slate-800';
                                            else if (m.isCrypto) btnClasses = 'bg-yellow-400 border-yellow-400 text-slate-900 shadow-lg scale-[1.02] ring-2 ring-yellow-200 ring-offset-2';
                                            else if (m.isPremium) btnClasses = 'bg-blue-600 border-blue-600 text-white shadow-md';
                                            else btnClasses = `${currentTheme.lightBg} ${currentTheme.border} ${currentTheme.text}`;
                                        } else {
                                            if (m.isPixHighlight) btnClasses = 'border-emerald-400 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 shadow-sm shadow-emerald-100';
                                            else if (m.isVeloCard) btnClasses = 'border-slate-800 bg-slate-900 text-blue-400 hover:text-white shadow-lg';
                                            else if (m.isCrypto) btnClasses = 'border-yellow-400 bg-yellow-50 text-yellow-800 hover:bg-yellow-100 shadow-sm shadow-yellow-100';
                                            else if (m.isPremium) btnClasses = 'border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100';
                                        }

                                        return (
                                            <button 
                                                key={m.id} 
                                                onClick={() => setCustomer({...customer, payment: m.id})} 
                                                className={`flex flex-col items-center justify-center p-3 rounded-2xl border-2 transition-all relative overflow-hidden ${btnClasses}`}
                                            >
                                                {/* Efeito de Brilho de Fundo */}
                                                {(m.isPremium || m.isPixHighlight) && <div className="absolute -top-6 -right-6 w-12 h-12 bg-white/20 rounded-full blur-md pointer-events-none"></div>}
                                                
                                                {/* Tarja de DESTAQUE MÁXIMO para o PIX */}
                                                {m.isPixHighlight && (
                                                    <div className={`absolute top-0 left-0 right-0 text-[8px] font-black uppercase tracking-widest py-0.5 text-center shadow-sm ${isSelected ? 'bg-emerald-400 text-emerald-900' : 'bg-emerald-500 text-white'}`}>
                                                        Mais Usado
                                                    </div>
                                                )}
                                                
                                                <div className={`${m.isPixHighlight ? 'mt-3' : ''} ${m.isPixHighlight && !isSelected ? 'text-emerald-600' : ''}`}>
                                                    {m.icon}
                                                </div> 
                                                <span className={`text-[9px] font-black uppercase mt-1 text-center leading-tight px-1 z-10 ${m.isPixHighlight && !isSelected ? 'text-emerald-800' : ''}`}>
                                                    {m.name}
                                                </span>
                                            </button>
                                        );
                                    });
                                })()}
                            </div>
                            {customer.payment === 'dinheiro' && (
                                <input type="text" placeholder="Troco para..." className="w-full p-5 bg-slate-50 rounded-4xl mt-3 font-bold" value={customer.changeFor} onChange={e => setCustomer({...customer, changeFor: e.target.value})} />
                            )}
                            
                            {/* --- INÍCIO: DIV ONDE O MERCADO PAGO BRICK VAI RENDERIZAR --- */}
                            {customer.payment === 'mp_transparent' && (
                                <div className="mt-4 w-full bg-slate-50 p-4 rounded-3xl border border-slate-200">
                                    <div id="cardPaymentBrick_container"></div>
                                    <div className="text-center text-slate-400 text-xs py-4 font-bold uppercase tracking-widest animate-pulse" id="mp_brick_loading">
                                        Carregando Ambiente Seguro...
                                    </div>
                                </div>
                            )}

                            {customer.payment === 'velo_credito' && (
                                <div className="mt-4 w-full bg-blue-50 p-6 rounded-3xl border border-blue-200 text-center animate-in fade-in zoom-in-95">
                                    <div className="w-12 h-12 bg-blue-600 text-white rounded-full flex items-center justify-center mx-auto mb-3 shadow-lg">
                                        <ShieldCheck size={24}/>
                                    </div>
                                    <h4 className="text-blue-900 font-black uppercase tracking-widest text-sm mb-1">Ambiente Seguro</h4>
                                    <p className="text-blue-700 text-xs font-bold leading-relaxed">
                                        Clique em <b>Confirmar Pedido</b> abaixo. Você será levado ao Mercado Pago para acessar sua conta e usar seu limite de crédito.
                                    </p>
                                </div>
                            )}
                            {/* --- FIM: DIV DO MERCADO PAGO BRICK --- */}

                          </div>
                      </>
                  )}

                  {/* --- MÓDULO DE RESGATE DE CASHBACK NO CHECKOUT --- */}
                      {marketingSettings?.gamification?.cashback && cashbackBalance > 0 && !isWaiterMode && (
                          <div className="w-full shrink-0 mt-6 mb-2 bg-emerald-50 border-2 border-emerald-200 p-4 rounded-3xl flex justify-between items-center shadow-sm transition-all">
                              <div className="flex flex-col">
                                  <span className="text-emerald-800 font-black text-xs uppercase tracking-widest flex items-center gap-1">
                                      <Wallet size={14} className="text-emerald-600" /> Seu Cashback
                                  </span>
                                  <span className="text-emerald-600 font-bold text-[10px] leading-tight mt-0.5">
                                      Saldo disponível: <b>R$ {cashbackBalance.toFixed(2)}</b>
                                  </span>
                              </div>
                              
                              <label className="relative inline-flex items-center cursor-pointer">
                                  <input 
                                      type="checkbox" 
                                      className="sr-only peer" 
                                      checked={useCashback}
                                      onChange={() => setUseCashback(!useCashback)}
                                  />
                                  <div className="w-11 h-6 bg-emerald-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-emerald-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600 shadow-inner"></div>
                              </label>
                          </div>
                      )}
                      {/* ----------------------------------------------- */}

                      {/* --- INÍCIO: MVP DE TOKENIZAÇÃO (SOLANA DEVNET) --- */}
                      {storeSettings?.isTokenMVPActive && !isWaiterMode && (
                          <div className="w-full shrink-0 my-4 bg-linear-to-r from-indigo-900 to-purple-900 border border-indigo-500/30 p-5 rounded-3xl flex flex-col shadow-lg shadow-indigo-900/20 relative overflow-hidden animate-in fade-in zoom-in-95">
                              <div className="absolute -right-10 -top-10 bg-purple-500 w-32 h-32 rounded-full blur-[50px] opacity-30 pointer-events-none"></div>
                              
                              <div className="flex items-center justify-between relative z-10">
                                  <div className="flex items-center gap-4">
                                      <div className="bg-indigo-500/20 p-3 rounded-2xl text-indigo-300 border border-indigo-400/20 shadow-inner shrink-0">
                                          <Bitcoin size={24} className="animate-pulse" />
                                      </div>
                                      <div className="flex flex-col">
                                          <span className="text-indigo-200 font-black text-[10px] uppercase tracking-widest mb-0.5 flex items-center gap-1">
                                              <Sparkles size={10} className="text-yellow-400"/> Web3 Cashback
                                          </span>
                                          <span className="text-white font-medium text-sm leading-tight">
                                              Você ganhará <strong className="text-yellow-400 font-black text-lg">{Math.floor(finalTotal)} $VFOOD</strong> nesta compra!
                                          </span>
                                      </div>
                                  </div>
                              </div>

                              {solanaBalance > 0 && (
                                  <div className="mt-4 pt-4 border-t border-indigo-500/30 flex items-center justify-between relative z-10">
                                      <div className="flex flex-col">
                                          <span className="text-indigo-200 font-bold text-[10px] uppercase tracking-widest">Usar Saldo (1 = R$ 1)</span>
                                          <span className="text-white font-black text-sm">💰 {solanaBalance} $VFOOD</span>
                                      </div>
                                      <label className="relative inline-flex items-center cursor-pointer">
                                          <input 
                                              type="checkbox" 
                                              className="sr-only peer" 
                                              checked={useSolanaTokens}
                                              onChange={() => setUseSolanaTokens(!useSolanaTokens)}
                                          />
                                          <div className="w-11 h-6 bg-indigo-950 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-indigo-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-500 shadow-inner"></div>
                                      </label>
                                  </div>
                              )}
                          </div>
                      )}
                      {/* --- FIM: MVP DE TOKENIZAÇÃO --- */}

                      <div className="w-full shrink-0 mt-2 p-6 bg-slate-900 rounded-[2.5rem] text-white shadow-xl">
                        {!isWaiterMode && (
                          <div className="flex justify-between text-sm opacity-60 font-bold mb-2">
                              <span>Frete</span>
                              <span className={(isFreeShipping || customer.deliveryMethod === 'pickup' || tableSession) ? "text-green-600 font-black" : ""}>
                                  {tableSession ? "GRÁTIS (Mesa)" : (customer.deliveryMethod === 'pickup' ? "GRÁTIS (Retirada)" : (shippingFee !== null ? (isFreeShipping ? "GRÁTIS" : `R$ ${shippingFee.toFixed(2)}`) : '--'))}
                              </span>
                          </div>
                      )}
                      {actualDiscountAmount > 0 && <div className="flex justify-between text-sm font-bold text-green-400 mb-2"><span>Desconto do Cupom</span><span>- R$ {actualDiscountAmount.toFixed(2)}</span></div>}
                      {useCashback && cashbackDiscount > 0 && <div className="flex justify-between text-sm font-bold text-emerald-400 mb-2"><span>Cashback (R$)</span><span>- R$ {cashbackDiscount.toFixed(2)}</span></div>}
                      {useSolanaTokens && solanaDiscount > 0 && <div className="flex justify-between text-sm font-bold text-indigo-400 mb-2"><span>Token $VFOOD</span><span>- R$ {solanaDiscount.toFixed(2)}</span></div>}
                      
                      <div className="flex justify-between text-xl font-black italic mt-2 border-t border-slate-700 pt-2"><span>TOTAL</span><span className={`${currentTheme.text} italic`}>R$ {finalTotal.toFixed(2)}</span></div>
                  </div>

                  {/* 🚀 ALERTA VISUAL DE BYPASS: UI UX para pagamento 100% Token */}
                  {finalTotal === 0 && solanaDiscount > 0 && (
                      <div className="w-full mt-4 bg-indigo-900 border border-indigo-500 text-indigo-100 p-4 rounded-3xl text-center shadow-lg animate-pulse">
                          <p className="font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2">
                              <Sparkles size={16} className="text-yellow-400"/> Pedido 100% com $VFOOD
                          </p>
                          <p className="text-[10px] font-bold mt-1">Nenhum cartão ou banco será acionado. O pedido será aprovado e enviado para a cozinha instantaneamente!</p>
                      </div>
                  )}

                  {/* Esconde o botão padrão se o MP Transparent estiver ativo, EXCETO se o Total for zerado pela Solana */}
                  {(customer.payment !== 'mp_transparent' || (finalTotal === 0 && solanaDiscount > 0)) && (
                      <button 
                          onClick={finalizeOrder} 
                          disabled={!isStoreOpenNow || isCepLoading || isFinalizing} 
                          className={`w-full py-6 rounded-4xl font-black mt-4 uppercase text-xl shadow-xl disabled:opacity-50 transition-all ${finalTotal === 0 && solanaDiscount > 0 ? 'bg-indigo-600 hover:bg-indigo-700 text-white border-2 border-indigo-400' : `${currentTheme.primary} text-white ${currentTheme.hoverPrimary}`}`}
                      >
                          {isFinalizing ? 'Processando...' : (isCepLoading ? 'Calculando...' : (finalTotal === 0 && solanaDiscount > 0 ? 'Resgatar Pedido Grátis' : 'Confirmar Pedido'))}
                      </button>
                  )}

                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Seleção de peso: valores em kg no carrinho e no pedido; entrada em g ou kg. */}
      {weightProduct && (
        <div className="fixed inset-0 z-[180] flex items-end justify-center bg-slate-900/80 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="Escolher peso do produto">
          <div className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl text-slate-800">
            <div className="flex items-start justify-between gap-2">
              <div><h2 className="text-xl font-black">{weightProduct.name}</h2><p className="text-sm text-slate-500">R$ {getPriceWithQuantityDiscount(weightProduct, 1).toFixed(2)} por kg</p></div>
              <button type="button" onClick={() => setWeightProduct(null)} aria-label="Fechar"><X size={24}/></button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-2 text-sm font-bold">Quantidade
                <input type="text" inputMode="decimal" className="mt-1 w-full rounded-xl border border-slate-200 p-3" value={weightInput} onChange={e => { setWeightInput(e.target.value); setWeightError(''); }} />
              </label>
              <label className="text-sm font-bold">Unidade
                <select className="mt-1 w-full rounded-xl border border-slate-200 p-3" value={weightInputUnit} onChange={e => { setWeightInputUnit(e.target.value); setWeightError(''); }}>
                  <option value="g">g</option><option value="kg">kg</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {[500, 1000, 1500].map(g => (
                <button type="button" key={g} className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold" onClick={() => { setWeightInput(String(g)); setWeightInputUnit('g'); setWeightError(''); }}>{formatWeight(g / 1000)}</button>
              ))}
            </div>
            <p className="text-xs text-slate-600">Mínimo: {formatWeight(getMinWeightGrams(weightProduct) / 1000)} · Incrementos de {getWeightStepGrams(weightProduct)} g · Estoque: {weightProduct.stock === undefined ? 'a confirmar' : formatWeight(Number(weightProduct.stock))}</p>
            {weightError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{weightError}</p>}
            <div className="flex items-center justify-between">
              <p className="font-bold">{(() => { const grams = gramsFromInput(weightInput, weightInputUnit); return Number.isFinite(grams) ? `Total: R$ ${(getPriceWithQuantityDiscount(weightProduct, grams / 1000) * grams / 1000).toFixed(2)}` : 'Peso inválido'; })()}</p>
              <button type="button" className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white" onClick={() => {
                const grams = gramsFromInput(weightInput, weightInputUnit);
                const existing = cart.find(i => i.id === weightProduct.id);
                const error = validateWeight(weightProduct, grams, Number(existing?.quantity || 0));
                if (error) { setWeightError(error); return; }
                addToCart(weightProduct, quantityKgFromGrams(grams), false, true);
                setWeightProduct(null);
              }}>Adicionar</button>
            </div>
          </div>
        </div>
      )}

      <AnimatePresence>
        {selectedProduct && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-110 flex justify-center items-end sm:items-center p-0 sm:p-4"
            onClick={() => {
                setSelectedProduct(null);
                window.history.pushState(null, '', '/');
            }}
          >
            <motion.div
              initial={{ y: "100%" }} 
              animate={{ y: 0 }} 
              exit={{ y: "100%" }} 
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              onClick={(e) => e.stopPropagation()} 
              className="bg-white w-full max-w-md rounded-t-[2.5rem] sm:rounded-[2.5rem] overflow-hidden shadow-2xl relative max-h-[90vh] flex flex-col"
            >
              <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
                  <button 
                    onClick={() => setIsFullscreenMedia(true)} 
                    className="bg-black/40 text-white p-2 rounded-full backdrop-blur-md hover:bg-black/60 transition-all shadow-lg"
                  >
                    <Maximize size={20} />
                  </button>
                  <button 
                    onClick={() => {
                        setSelectedProduct(null);
                        window.history.pushState(null, '', '/');
                    }} 
                    className="bg-black/40 text-white p-2 rounded-full backdrop-blur-md hover:bg-red-500 transition-all shadow-lg"
                  >
                    <X size={20} />
                  </button>
              </div>

              {/* TELA CHEIA (OVERLAY) */}
              <AnimatePresence>
                  {isFullscreenMedia && (
                      <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} className="fixed inset-0 z-999 bg-black flex items-center justify-center">
                          <button onClick={() => setIsFullscreenMedia(false)} className="absolute top-6 right-6 text-white bg-black/50 p-3 rounded-full z-50"><X size={24}/></button>
                          {selectedProduct.videoUrl ? (
                              <video src={selectedProduct.videoUrl} controls autoPlay playsInline className="w-full max-h-screen object-contain" />
                          ) : (
                              <img src={selectedProduct.imageUrl} className="w-full max-h-screen object-contain" />
                          )}
                      </motion.div>
                  )}
              </AnimatePresence>

              {/* CARROSSEL HÍBRIDO: VÍDEO (PRIORIDADE) + IMAGEM */}
              <div className="w-full h-64 bg-slate-50 relative shrink-0">
                <Carousel 
                    showArrows={false} 
                    showStatus={false} 
                    showThumbs={false} 
                    infiniteLoop={false} 
                    swipeable={true} 
                    emulateTouch={true}
                    showIndicators={!!selectedProduct.videoUrl}
                    className="h-full"
                    renderIndicator={renderAccessibleIndicator}
                >
                    {[
                        selectedProduct.videoUrl ? (
                            <div key="video-slide" className="w-full h-64">
                                <VeloProductVideo 
                                    videoUrl={selectedProduct.videoUrl} 
                                    thumbnailUrl={selectedProduct.imageUrl} 
                                    altText={selectedProduct.name} 
                                />
                            </div>
                        ) : null,
                        <div key="image-slide" className="w-full h-64">
                            <img 
                                src={selectedProduct.imageUrl} 
                                alt={selectedProduct.name} 
                                loading="eager"
                                className="w-full h-full object-cover" 
                            />
                        </div>
                    ].filter(Boolean)}
                </Carousel>

                {/* TAGS SOBREPOSTAS (Mantidas para não quebrar o layout) */}
                <div className="absolute bottom-4 left-4 z-20 pointer-events-none">
                    {selectedProduct.hasDiscount && selectedProduct.discountPercentage && (
                        <span className="bg-red-500 text-white text-xs font-black px-3 py-1 rounded-xl shadow-lg">
                            -{selectedProduct.discountPercentage}% OFF
                        </span>
                    )}
                </div>
                
                {selectedProduct.isChilled && (
                    <span className="absolute bottom-4 right-4 bg-cyan-100 text-cyan-800 text-xs font-black px-3 py-1 rounded-xl shadow-lg border border-cyan-200 z-20 pointer-events-none">
                        ❄️ Gelada
                    </span>
                )}
              </div>

              <div className="p-6 overflow-y-auto pb-32 custom-scrollbar flex-1">
                <div className="flex justify-between items-start gap-4 mb-2">
                    <h2 className="text-2xl font-black text-slate-900 leading-tight">{selectedProduct.name}{isWeightedProduct(selectedProduct) ? ' — preço por kg' : ''}</h2>
                    
                    {/* BOTOES DE AÇÃO: FAVORITAR E COMPARTILHAR */}
                    <div className="flex items-center gap-2 shrink-0 mt-1">
                        <button 
                            onClick={() => handleToggleLike(selectedProduct.id)}
                            className={`p-2.5 rounded-full transition-all border ${likedProducts.includes(selectedProduct.id) ? 'bg-red-50 border-red-200 text-red-500 shadow-sm scale-110' : 'bg-white border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-red-400'}`}
                        >
                            <FaHeart size={18} className={likedProducts.includes(selectedProduct.id) ? "fill-current" : ""} />
                        </button>
                        <button 
                            onClick={() => {
                                const prodUrl = `${window.location.origin}/p/${generateSlug(selectedProduct.name)}`;
                                if (navigator.share) {
                                    navigator.share({ title: selectedProduct.name, text: `Olha isso na ${storeSettings.name}!`, url: prodUrl });
                                } else {
                                    navigator.clipboard.writeText(prodUrl);
                                    alert("Link do produto copiado!");
                                }
                            }}
                            className="p-2.5 bg-white border border-slate-200 text-blue-600 rounded-full hover:bg-blue-50 transition-all shadow-sm"
                        >
                            <Share2 size={18} />
                        </button>
                    </div>
                </div>
                
                {/* --- AVALIAÇÕES (ESTRELAS) NO FRONTEND --- */}
                {selectedProduct.ratingValue > 0 && (
                    <div className="flex items-center gap-1.5 mb-4 bg-yellow-50/50 w-fit px-3 py-1.5 rounded-xl border border-yellow-100">
                        <div className="flex text-yellow-400">
                            <Star size={16} fill="currentColor" className="text-yellow-400" />
                        </div>
                        <span className="text-sm font-black text-slate-800">{Number(selectedProduct.ratingValue).toFixed(1)}</span>
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">({selectedProduct.reviewCount} Avaliações)</span>
                    </div>
                )}

                <p className="text-slate-500 text-sm mb-6 leading-relaxed">
                  {selectedProduct.description || "Sem descrição adicional detalhada."}
                </p>

                {/* --- BADGES DE INFORMAÇÃO (MARCA, EAN E TEMPOS) --- */}
                {(selectedProduct.brand || selectedProduct.gtin || selectedProduct.deliveryLeadTime || selectedProduct.prepTime || selectedProduct.calories || (selectedProduct.suitableForDiet && selectedProduct.suitableForDiet.length > 0)) && (
                  <div className="flex flex-wrap gap-2 mb-6 border-t border-slate-100 pt-5">
                    {selectedProduct.brand && (
                      <span className="flex items-center gap-1.5 bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider">
                        🏷️ Marca: {selectedProduct.brand}
                      </span>
                    )}
                    {selectedProduct.gtin && (
                      <span className="flex items-center gap-1.5 bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider">
                        🎫 EAN: {selectedProduct.gtin}
                      </span>
                    )}
                    {selectedProduct.deliveryLeadTime && (
                      <span className="flex items-center gap-1.5 bg-blue-50 text-blue-600 border border-blue-100 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider">
                        🛵 Entrega Média: {selectedProduct.deliveryLeadTime} min
                      </span>
                    )}
                    {selectedProduct.prepTime && (
                      <span className="flex items-center gap-1.5 bg-orange-50 text-orange-600 border border-orange-100 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider">
                        👨‍🍳 Prepara em {selectedProduct.prepTime} min
                      </span>
                    )}
                    {selectedProduct.calories && (
                      <span className="flex items-center gap-1.5 bg-rose-50 text-rose-600 border border-rose-100 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider">
                        🔥 {selectedProduct.calories} Kcal
                      </span>
                    )}
                    {selectedProduct.suitableForDiet && selectedProduct.suitableForDiet.map((dietUrl, index) => {
                       const dietLabels = {
                          'https://schema.org/VeganDiet': '🌿 Vegano',
                          'https://schema.org/VegetarianDiet': '🥗 Vegetariano',
                          'https://schema.org/GlutenFreeDiet': '🌾 Sem Glúten',
                          'https://schema.org/HalalDiet': '☪️ Halal',
                          'https://schema.org/KosherDiet': '✡️ Kosher'
                       };
                       return dietLabels[dietUrl] ? (
                         <span key={index} className="flex items-center gap-1 bg-green-50 text-green-700 border border-green-100 px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider">
                            {dietLabels[dietUrl]}
                         </span>
                       ) : null;
                    })}
                  </div>
                )}

                {selectedProduct.variations && selectedProduct.variations.length > 0 && (
                    <div className="border-t border-slate-100 pt-4 mt-4">
                        <h4 className="font-black text-slate-800 text-sm uppercase mb-3 flex items-center justify-between">
                            Escolha uma Opção <span className="bg-slate-800 text-white text-[10px] px-2 py-1 rounded-md">Obrigatório</span>
                        </h4>
                        <div className="grid grid-cols-2 gap-2">
                            {selectedProduct.variations.map((varOption, idx) => (
                                <label key={idx} className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${selectedVariation === varOption ? `border-${currentTheme.ringColor} ${currentTheme.lightBg}` : 'border-slate-100 bg-white hover:border-slate-200'}`}>
                                    <input 
                                        type="radio" 
                                        name="productVariation" 
                                        value={varOption}
                                        checked={selectedVariation === varOption}
                                        onChange={() => setSelectedVariation(varOption)}
                                        className={`${currentTheme.accent} w-4 h-4 cursor-pointer shrink-0`}
                                    />
                                    <span className={`text-sm font-bold leading-tight ${selectedVariation === varOption ? currentTheme.darkText : 'text-slate-600'}`}>{varOption}</span>
                                </label>
                            ))}
                        </div>
                    </div>
                )}

                {selectedProduct.complements && selectedProduct.complements.length > 0 && (
                    <div className="border-t border-slate-100 pt-4 mt-4 space-y-4">
                        {selectedProduct.complements.map(group => (
                            <div key={group.id} className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                                <div className="flex justify-between items-center mb-3">
                                    <h4 className="font-black text-slate-800 text-sm uppercase">{group.name}</h4>
                                    <span className={`text-[10px] font-black px-2 py-1 rounded-md uppercase tracking-wider ${group.isRequired ? 'bg-slate-800 text-white' : 'bg-slate-200 text-slate-500'}`}>
                                        {group.isRequired ? 'Obrigatório' : 'Opcional'} • Máx: {group.maxSelections}
                                    </span>
                                </div>
                               <div className="space-y-2">
                                    {group.options.map((opt, i) => {
                                        const selectedOpt = (selectedOptions[group.id] || []).find(o => o.name === opt.name);
                                        const qty = selectedOpt ? (selectedOpt.quantity || 1) : 0;
                                        const isSelected = qty > 0;

                                        return (
                                            <div key={i} onClick={() => group.maxSelections === 1 && handleOptionToggle(group, opt)} className={`flex justify-between items-center p-3 rounded-xl border-2 transition-all ${isSelected ? `${currentTheme.border} ${currentTheme.lightBg}/50` : 'border-transparent bg-white hover:border-slate-200 cursor-pointer'}`}>
                                                <div className="flex items-center gap-3">
                                                    {group.maxSelections === 1 ? (
                                                        <input 
                                                            type="radio" 
                                                            checked={isSelected}
                                                            readOnly
                                                            className={`${currentTheme.accent} w-4 h-4 cursor-pointer pointer-events-none`}
                                                        />
                                                    ) : (
                                                        <div className="flex items-center gap-3 bg-white p-1 rounded-lg border border-slate-200 shadow-sm" onClick={(e) => e.stopPropagation()}>
                                                            <button type="button" onClick={() => handleOptionQuantityChange(group, opt, -1)} className={`w-7 h-7 flex items-center justify-center rounded-md font-black transition-all ${qty > 0 ? 'text-red-500 hover:bg-red-50' : 'text-slate-300'}`}>-</button>
                                                            <span className="font-black text-slate-700 w-4 text-center text-sm">{qty}</span>
                                                            <button type="button" onClick={() => handleOptionQuantityChange(group, opt, 1)} className="w-7 h-7 flex items-center justify-center rounded-md font-black text-blue-600 hover:bg-blue-50 transition-all">+</button>
                                                        </div>
                                                    )}
                                                    <div className="flex flex-col">
                                                        <span className={`text-sm font-bold ${isSelected ? `${currentTheme.darkText}` : 'text-slate-600'}`}>
                                                            {opt.name}
                                                        </span>
                                                    </div>
                                                </div>
                                                {opt.price > 0 && <span className={`text-xs font-black ${isSelected ? `${currentTheme.text}` : 'text-slate-400'}`}>+ R$ {Number(opt.price).toFixed(2)}</span>}
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {selectedProduct.removables && selectedProduct.removables.length > 0 && (
                    <div className="border-t border-slate-100 pt-4 mt-4">
                        <h4 className="font-black text-slate-800 text-sm uppercase mb-3 flex items-center justify-between">
                            Deseja Remover Algo? <span className="bg-slate-200 text-slate-500 text-[10px] px-2 py-1 rounded-md">Opcional</span>
                        </h4>
                        <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                            {selectedProduct.removables.map((itemToRemove, idx) => {
                                const isSelected = selectedRemovals.includes(itemToRemove);
                                return (
                                    <label key={idx} className={`flex justify-between items-center p-3 rounded-xl border-2 cursor-pointer transition-all ${isSelected ? `border-red-400 bg-red-50/50` : 'border-transparent bg-white hover:border-slate-200'}`}>
                                        <div className="flex items-center gap-3">
                                            <input 
                                                type="checkbox" 
                                                checked={isSelected}
                                                onChange={(e) => {
                                                    if (e.target.checked) setSelectedRemovals([...selectedRemovals, itemToRemove]);
                                                    else setSelectedRemovals(selectedRemovals.filter(i => i !== itemToRemove));
                                                }}
                                                className="accent-red-500 w-5 h-5 cursor-pointer rounded"
                                            />
                                            <span className={`text-sm font-bold ${isSelected ? 'text-red-500 line-through' : 'text-slate-600'}`}>Remover {itemToRemove}</span>
                                        </div>
                                    </label>
                                )
                            })}
                        </div>
                    </div>
                )}

                <div className="mt-4 pt-4 border-t border-slate-100">
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2 block">Alguma observação extra?</label>
                    <textarea 
                        rows="2" 
                        placeholder={
                                            storeSettings?.storeNiche === 'floricultura' ? "Ex: Cuidado com a embalagem, deixar na portaria..." :
                                            storeSettings?.storeNiche === 'default' || storeSettings?.storeNiche === 'drinks' ? "Ex: Enviar itens bem gelados, cuidado com produtos frágeis..." :
                                            storeSettings?.storeNiche === 'farmacia' ? "Ex: Enviar nota fiscal, embalagem discreta..." :
                                            "Ex: Maionese à parte, sem cebola..."
                                        } 
                        className={`w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium outline-none focus:ring-2 ring-${currentTheme.ringColor} transition-all`}
                        value={itemObservation}
                        onChange={(e) => setItemObservation(e.target.value)}
                    ></textarea>
                </div>
              </div>

              <div className="absolute bottom-0 left-0 right-0 bg-white border-t border-slate-100 p-4 flex items-center justify-between gap-4 z-20">
                 <div className="flex flex-col pl-2">
                    <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest leading-none mb-1">Total do Item</span>
                    <span className={`text-2xl font-black ${currentTheme.text} italic leading-none`}>R$ {calculateModalTotal().toFixed(2)}</span>
                 </div>
                 
                 <button 
                    onClick={handleAddCustomToCart} 
                    className={`flex-1 ${currentTheme.primary} text-white py-4 rounded-2xl font-black uppercase tracking-widest shadow-xl ${currentTheme.shadow.replace('100', '200')} ${currentTheme.hoverPrimary} transition-all flex items-center justify-center gap-2`}
                 >
                    <ShoppingCart size={20} /> Adicionar
                 </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
{/* --- ÁREA VIP & MISSÕES --- */}
      <AnimatePresence>
        {showVipArea && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm flex justify-center items-end sm:items-center z-150 p-0 sm:p-4">
            <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} className="bg-white w-full max-w-md rounded-t-[2.5rem] sm:rounded-[2.5rem] p-6 pb-12 shadow-2xl relative max-h-[90vh] overflow-y-auto custom-scrollbar">
              <button onClick={() => setShowVipArea(false)} className="absolute top-6 right-6 text-white bg-black/20 hover:bg-red-500 rounded-full p-1 transition-colors z-20"><X size={20} /></button>
              
             <div className="bg-linear-to-br from-yellow-300 to-yellow-500 p-6 rounded-3xl text-center mb-6 shadow-xl shadow-yellow-200 relative overflow-hidden">
                  <Crown size={48} className="mx-auto text-slate-900 mb-2 relative z-10" fill="currentColor" />
                  <h2 className="text-3xl font-black italic uppercase text-slate-900 leading-none relative z-10">Clube VIP</h2>
                  <p className="text-slate-800 font-bold mt-2 relative z-10">Você possui <span className="text-2xl font-black bg-slate-900 text-yellow-400 px-3 py-1 rounded-xl mx-1 shadow-inner">{loyaltyPoints}</span> pontos!</p>
                  
                  {/* TIER VIP PROGRESS */}
                  {marketingSettings?.gamification?.tiers && (
                      <div className="mt-6 pt-4 border-t border-yellow-600/20 relative z-10 text-left">
                          <div className="flex justify-between items-end mb-2">
                              <span className={`font-black uppercase tracking-widest text-[10px] ${userTier.bg} ${userTier.color} px-2 py-1 rounded-md`}>Nível {userTier.name}</span>
                              {userTier.missing > 0 && <span className="text-[10px] font-bold text-yellow-900 uppercase">Faltam R$ {userTier.missing.toFixed(2)} p/ {userTier.next}</span>}
                          </div>
                          <div className="w-full bg-yellow-600/30 h-2 rounded-full overflow-hidden">
                              <div className="bg-slate-900 h-full rounded-full transition-all" style={{ width: `${userTier.progress}%` }}></div>
                          </div>
                      </div>
                  )}
              </div>
              {/* --- NOVA CARTEIRA DE CASHBACK --- */}
              {marketingSettings?.gamification?.cashback && (
                  <div className="bg-linear-to-br from-emerald-500 to-teal-700 p-6 rounded-3xl text-center mb-6 shadow-xl shadow-teal-200/50 relative overflow-hidden animate-in fade-in zoom-in">
                      <div className="absolute -top-10 -left-10 opacity-10 pointer-events-none">
                          <Wallet size={120} />
                      </div>
                      <Wallet size={40} className="mx-auto text-emerald-100 mb-2 relative z-10" />
                      <h2 className="text-2xl font-black italic uppercase text-white leading-none relative z-10">Sua Carteira</h2>
                      <p className="text-teal-100 font-bold mt-2 relative z-10">
                          Saldo disponível: <span className="text-2xl font-black bg-slate-900 text-emerald-400 px-3 py-1 rounded-xl mx-1 shadow-inner">R$ {cashbackBalance.toFixed(2)}</span>
                      </p>
                      <div className="mt-4 pt-3 border-t border-teal-500/30 relative z-10">
                          <p className="text-[10px] font-black uppercase tracking-widest text-teal-100">
                              {cashbackBalance > 0 ? '✨ Use este saldo no seu próximo pedido!' : 'Faça pedidos para ganhar dinheiro de volta!'}
                          </p>
                      </div>
                  </div>
              )}

              {/* --- NOVO: CARTÃO VELO (BUY NOW, PAY LATER) --- */}
              {marketingSettings?.veloCardEnabled && (
                  <div className="bg-linear-to-tr from-slate-900 via-slate-800 to-black p-6 rounded-3xl mb-6 shadow-2xl relative overflow-hidden animate-in fade-in zoom-in border border-slate-700">
                      {/* Efeitos Visuais Premium (Holográfico e Brilho) */}
                      <div className="absolute -top-16 -right-16 w-40 h-40 bg-blue-500 rounded-full blur-[70px] opacity-30 pointer-events-none"></div>
                      <div className="absolute bottom-0 left-0 w-full h-1/2 bg-linear-to-t from-blue-900/20 to-transparent pointer-events-none"></div>
                      <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, white 1px, transparent 0)', backgroundSize: '12px 12px' }}></div>

                      {/* Header do Cartão */}
                      <div className="relative z-10 flex justify-between items-start mb-6">
                          <div className="flex flex-col">
                              <h2 className="text-2xl font-black italic uppercase text-white leading-none tracking-tighter flex items-center gap-2">
                                  <CreditCard size={20} className="text-blue-400" /> Cartão Velo
                              </h2>
                              <p className="text-[10px] font-bold text-blue-400 uppercase tracking-widest mt-1">Mercado Crédito</p>
                          </div>
                          
                          {/* Chip Virtual Premium */}
                          <div className="w-10 h-8 bg-linear-to-br from-yellow-200 via-yellow-400 to-yellow-600 rounded-md flex items-center justify-center shadow-[0_0_10px_rgba(250,204,21,0.3)] opacity-90 border border-yellow-700">
                              <div className="w-7 h-5 border border-yellow-800/40 rounded-sm grid grid-cols-2 gap-px opacity-60">
                                  <div className="border-r border-b border-yellow-800/40"></div>
                                  <div className="border-b border-yellow-800/40"></div>
                                  <div className="border-r border-yellow-800/40"></div>
                                  <div></div>
                              </div>
                          </div>
                      </div>

                      {/* Copy */}
                      <div className="relative z-10 mb-6">
                          <p className="text-slate-300 text-sm font-medium leading-relaxed">
                              Compre agora e pague depois. Use seu limite pré-aprovado de forma rápida e segura.
                          </p>
                      </div>

                      {/* CTA */}
                      <button 
                          onClick={() => {
                              // Fecha a área VIP, seleciona o Mercado Pago Transparente e abre o Carrinho
                              setShowVipArea(false);
                              setCustomer(prev => ({ ...prev, payment: 'velo_credito' }));
                              setShowCheckout(true);
                              
                              setTimeout(() => {
                                  const el = document.getElementById('area-pagamento');
                                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              }, 300);
                          }}
                          className="w-full relative z-10 bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white py-4 rounded-xl font-black uppercase text-[11px] tracking-widest shadow-lg shadow-blue-900/50 transition-all active:scale-95 flex items-center justify-center gap-2 border border-blue-500/50"
                      >
                          <Zap size={16} className="text-yellow-300" />
                          Usar Meu Limite Velo
                      </button>
                  </div>
              )}

              {/* MÓDULOS DE GAMIFICAÇÃO */}
              <div className="grid grid-cols-2 gap-4 mb-6">
                  {/* BADGES (SELOS) */}
                  {marketingSettings?.gamification?.badges && (
                      <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex flex-col items-center text-center">
                          <Medal size={24} className="text-purple-500 mb-2"/>
                          <h4 className="font-black text-slate-800 text-xs uppercase mb-2">Minhas Conquistas</h4>
                          <div className="flex flex-wrap justify-center gap-1">
                              {userBadges.length > 0 ? userBadges.map((b, i) => (
                                  <span key={i} className="bg-white border border-slate-200 text-[10px] px-2 py-1 rounded-lg font-bold shadow-sm" title={b.name}>{b.icon}</span>
                              )) : <span className="text-[9px] text-slate-400 font-bold">Faça pedidos para ganhar.</span>}
                          </div>
                      </div>
                  )}

                  {/* REFERRAL (INDIQUE E GANHE) */}
                  {marketingSettings?.gamification?.referral && (
                      <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 flex flex-col items-center text-center justify-center">
                          <Share2 size={24} className="text-blue-600 mb-2"/>
                          <h4 className="font-black text-blue-900 text-xs uppercase mb-1">Indique Amigos</h4>
                          <button 
                              onClick={() => {
                                  const refLink = `${window.location.origin}/?ref=${customer.phone || 'GUEST'}`;
                                  navigator.clipboard.writeText(refLink);
                                  alert("✅ Link de indicação copiado! Envie para seus amigos.");
                              }} 
                              className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 hover:bg-blue-700 active:scale-95 shadow-sm mt-1"
                          >
                              <Copy size={12}/> Copiar Link
                          </button>
                      </div>
                  )}
              </div>

              {/* MÓDULO: PAGUE COM SEGUIDORES (INSTAGRAM/TIKTOK) */}
             {marketingSettings?.influencerTiers && marketingSettings.influencerTiers.length > 0 && (
                  <div className="mb-6 bg-linear-to-br from-fuchsia-600 via-purple-600 to-indigo-700 p-6 rounded-4xl shadow-xl text-white relative overflow-hidden animate-in fade-in zoom-in-95">
                      <div className="absolute -top-10 -right-10 opacity-10 pointer-events-none">
                          <Camera size={150} />
                      </div>

                      <div className="relative z-10">
                          <h3 className="text-xl font-black italic uppercase tracking-tighter flex items-center gap-2 mb-1">
                              <Camera size={24} className="text-pink-300" />
                              Sua audiência vale prêmios!
                          </h3>
                          <div className="text-xs font-medium text-purple-100 mb-6 leading-relaxed">
                              Troque sua influência por mimos. Poste um Story no Instagram ou TikTok marcando <b>{storeSettings.instagramUrl ? storeSettings.instagramUrl.split('.com/')[1] : "nossa loja"}</b> e resgate na hora!
                              <div className="mt-3 bg-purple-900/40 p-2 rounded-lg border border-purple-500/30">
                                  <span className="text-[10px] font-black uppercase text-pink-300">⚠️ Regra:</span>
                                  <span className="text-[10px] font-bold ml-1">O post precisa ser referente ao seu pedido atual.</span>
                              </div>
                          </div>

                          <div className="space-y-3 mb-6">
                              {marketingSettings.influencerTiers
                                  .sort((a, b) => a.followers - b.followers)
                                  .map((tier, idx) => (
                                  <div key={idx} className="flex items-center justify-between bg-white/10 border border-white/20 backdrop-blur-sm p-3 rounded-2xl">
                                      <div className="flex flex-col">
                                          <span className="text-[10px] font-black uppercase tracking-widest text-pink-300">
                                              + de {tier.followers.toLocaleString('pt-BR')} seguidores
                                          </span>
                                          <span className="font-bold text-sm">🎁 {tier.reward}</span>
                                      </div>
                                  </div>
                              ))}
                          </div>

                          {/* BOTÃO QUE ABRE O MODAL PARA ENVIAR O PRINT */}
                          <button 
                              onClick={() => {
                                  // Reutilizamos a estrutura de modal das outras missões!
                                  setMissionModal({ 
                                      isOpen: true, 
                                      type: 'post_influencer', 
                                      title: 'Print do Story / TikTok', 
                                      points: 0, // Zero porque o prêmio não é pontos, é o brinde físico
                                      customReward: true // Flag para o modal saber que a mensagem muda
                                  });
                                  setShowVipArea(false); // Fecha a área VIP para abrir o modal
                              }}
                              className="w-full bg-white text-purple-700 py-4 rounded-2xl font-black uppercase text-xs tracking-widest shadow-lg hover:bg-slate-50 transition-all active:scale-95 flex items-center justify-center gap-2"
                          >
                              Enviar Meu Print <UploadCloud size={16} />
                          </button>
                          
                          <div className="mt-4 p-3 bg-white/10 rounded-xl border border-white/20 text-center">
                              <p className="text-[10px] text-white font-bold leading-relaxed">
                                  Após enviar o print, retire seu brinde no balcão da loja ou resgate no seu próximo pedido.
                              </p>
                              <p className="text-[8px] text-purple-200 mt-1 uppercase tracking-widest">
                                  *Seu perfil precisa ser aberto para verificação.
                              </p>
                          </div>
                      </div>
                  </div>
              )}

              <h3 className="font-black text-slate-400 uppercase tracking-widest text-xs mb-4 pl-2">Missões de Cashback Automático</h3>
              
              <div className="space-y-4">
                  {/* Missão Automatizada: Google (DESTAQUE) */}
                  <div className="bg-linear-to-r from-blue-50 to-indigo-50 border-2 border-blue-200 p-5 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center hover:border-blue-400 transition-all shadow-sm relative overflow-hidden">
                      <div className="absolute top-0 right-0 bg-blue-500 text-white text-[9px] font-black uppercase px-3 py-1 rounded-bl-xl shadow-sm">
                          Autoverificável
                      </div>
                      <div className="flex-1 pr-4 z-10">
                          <h4 className="font-black text-blue-900 text-lg flex items-center gap-2">
                              <FaGoogle className="text-blue-600"/> Avaliação no Google
                          </h4>
                          <p className="text-xs font-bold text-blue-700/80 leading-tight mt-1">
                              Avalie nosso delivery com 5 estrelas no Google e receba o cashback na hora! O sistema verifica seu clique automaticamente.
                          </p>
                      </div>
                      <button 
                          onClick={() => {
                              // Dispara o fluxo de autoverificação (Opcionalmente abrindo o link com a flag de webhook)
                              const googleLink = storeSettings.googleReviewUrl || '#';
                              window.open(`${googleLink}?ref=velo_mission_auto`, '_blank');
                              alert("Ao postar sua avaliação, o sistema processará seu bônus via WhatsApp!");
                          }} 
                          className="mt-4 md:mt-0 w-full md:w-auto bg-blue-600 text-white px-6 py-4 rounded-xl font-black text-xs uppercase tracking-widest shadow-lg hover:bg-blue-700 active:scale-95 transition-all z-10 flex items-center justify-center gap-2"
                      >
                          Resgatar R$ 5,00
                      </button>
                  </div>
                  
                  {/* Missão 2: Avaliar Produto do App */}
                  <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl flex justify-between items-center hover:border-green-400 transition-all">
                      <div className="flex-1 pr-2">
                          <h4 className="font-black text-slate-800 text-sm">Avaliar Último Pedido</h4>
                          <p className="text-[10px] font-bold text-slate-500 leading-tight mt-1">Classifique sua experiência no app.</p>
                      </div>
                      <button 
                          onClick={() => {
                              if (pendingReviewOrder) {
                                  setShowVipArea(false);
                                  setShowReviewPopup(true);
                              } else {
                                  alert("Você não possui pedidos recentes pendentes de avaliação no momento.");
                              }
                          }} 
                          className={`${pendingReviewOrder ? 'bg-green-500 text-white shadow-md active:scale-95' : 'bg-slate-200 text-slate-400 cursor-not-allowed'} px-4 py-2 rounded-xl font-black text-xs uppercase transition-all`}
                      >
                          + R$ 2,00
                      </button>
                  </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- MODAL DA MISSÃO (UPLOAD DE COMPROVANTE) --- */}
      <AnimatePresence>
        {missionModal.isOpen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/90 backdrop-blur-md flex items-center justify-center z-200 p-4">
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="bg-white w-full max-w-sm rounded-[3rem] p-8 relative shadow-2xl">
              <button onClick={() => { setMissionModal({ isOpen: false }); setProofFile(null); }} className="absolute top-6 right-6 text-slate-300 hover:text-slate-900"><X size={24} /></button>
              
              <h2 className="text-2xl font-black italic tracking-tighter uppercase text-slate-900 mb-2">{missionModal.title}</h2>
              {missionModal.customReward ? (
                  <p className="text-xs font-bold text-slate-500 mb-6 bg-purple-50 p-3 rounded-xl border border-purple-100">
                      Tire um Print (Screenshot) do seu <b>Story ou TikTok</b> onde você marcou a nossa loja e mostre também a quantidade de seguidores que você tem. Anexe a imagem abaixo para a equipe validar seu brinde!
                  </p>
              ) : (
                  <p className="text-xs font-bold text-slate-500 mb-6 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      Para ganhar os <strong className="text-yellow-600">{missionModal.points} pontos</strong>, clique no botão abaixo para ir até a página, faça a ação, tire um Print (Screenshot) e envie aqui para validação.
                  </p>
              )}

              <div className="space-y-3 mb-6">
                  {storeSettings.googleReviewUrl && missionModal.type.includes('google') && (
                      <a href={storeSettings.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="w-full flex justify-center items-center gap-2 bg-blue-600 text-white p-4 rounded-2xl font-black text-xs uppercase shadow-lg active:scale-95">
                          <ExternalLink size={16}/> Abrir Página do Google
                      </a>
                  )}
                  <button onClick={() => { 
                      // 1. Puxa os dados dinâmicos da loja e do cliente
                      const lojaNome = storeSettings.name || 'loja';
                      let produtoNome = 'meu pedido';
                      
                      // 2. Tenta descobrir o que ele comprou por último
                      if (lastOrders && lastOrders.length > 0 && lastOrders[0].items && lastOrders[0].items.length > 0) {
                          produtoNome = lastOrders[0].items[0].name;
                      }

                      // 3. Define a característica com base no nicho
                      const isDrink = ['default', 'drinks'].includes(storeSettings.storeNiche);
                      const qualidade = isDrink ? 'trincando de gelada' : 'super rápido e quentinho';

                      // 4. Cria um banco de templates de alta conversão para o Google alternar
                      const templates = [
                          `Excelente atendimento! Pedi ${produtoNome} na ${lojaNome} e chegou ${qualidade}. Recomendo muito! ⭐️⭐️⭐️⭐️⭐️`,
                          `A ${lojaNome} é top! O pedido de ${produtoNome} chegou muito rápido e o atendimento foi excelente. Já virei cliente fiel!`,
                          `Melhor delivery da região! Pedi ${produtoNome} e fiquei impressionado com a agilidade. Recomendo a ${lojaNome} pra todo mundo!`,
                          `Atendimento excepcional na ${lojaNome}. O ${produtoNome} veio perfeito e a entrega foi super rápida. Recomendo demais!`
                      ];
                      
                      // 5. Sorteia um dos textos aleatoriamente para nunca repetir
                      const reviewDinamico = templates[Math.floor(Math.random() * templates.length)];
                      
                      navigator.clipboard.writeText(reviewDinamico); 
                      alert("Texto inteligente copiado! Cole no Google para ganhar seus pontos e nos ajudar. 🚀"); 
                  }} className="w-full flex justify-center items-center gap-2 bg-slate-100 text-slate-700 p-4 rounded-2xl font-black text-xs uppercase hover:bg-slate-200">
                      Copiar Texto Sugerido
                  </button>
                  {missionModal.type === 'google_photo' && lastOrders.length > 0 && lastOrders[0].items[0]?.imageUrl && (
                      <button onClick={() => window.open(lastOrders[0].items[0].imageUrl, '_blank')} className="w-full flex justify-center items-center gap-2 bg-purple-100 text-purple-700 p-4 rounded-2xl font-black text-xs uppercase hover:bg-purple-200">
                          <ImageIcon size={16}/> Ver Foto do Último Pedido
                      </button>
                  )}
              </div>

              <div className="border-t border-slate-100 pt-6">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 block text-center">Enviar Comprovante (Print)</label>
                  <input type="file" accept="image/*" onChange={(e) => setProofFile(e.target.files[0])} className="hidden" id="proof-upload" />
                  <label htmlFor="proof-upload" className="w-full p-4 bg-slate-50 rounded-2xl flex flex-col items-center justify-center gap-2 font-bold text-slate-600 cursor-pointer border-2 border-dashed border-slate-200 hover:border-blue-400 transition-all">
                      <UploadCloud size={24} className={proofFile ? 'text-green-500' : 'text-slate-400'} />
                      <span className="text-xs text-center">{proofFile ? '✅ Arquivo Selecionado' : 'Toque para anexar o Print'}</span>
                  </label>
              </div>
              
              <button onClick={submitMissionProof} disabled={uploadingProof || !proofFile} className={`w-full py-5 rounded-2xl font-black uppercase tracking-widest text-sm shadow-xl mt-4 transition-all ${proofFile ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-400'}`}>
                  {uploadingProof ? 'Enviando...' : 'Solicitar Pontos'}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- INÍCIO: MODAL VELO INSTAFUN (CÂMERA E RESULTADO OTIMIZADO) --- */}
      <AnimatePresence>
        {showInstaFun && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/95 backdrop-blur-md flex items-center justify-center z-500 p-4">
            <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} className="bg-slate-900 w-full max-w-sm rounded-[3rem] p-6 relative shadow-2xl overflow-hidden border border-slate-700 flex flex-col max-h-[90vh] custom-scrollbar overflow-y-auto">
              
              <button 
                  onClick={() => { setShowInstaFun(false); stopInstaFunCamera(); }} 
                  className="absolute top-6 right-6 p-2 bg-slate-800 rounded-full text-slate-400 hover:text-white z-20 transition-colors"
              >
                  <X size={20} />
              </button>

              <div className="text-center mb-4 mt-2 relative z-10">
                  <h2 className="text-3xl font-black italic uppercase text-white flex items-center justify-center gap-2">
                      <Camera className="text-pink-500"/> InstaFun
                  </h2>
              </div>

              {/* MÁGICA DE CONVERSÃO: O ALERTA DO PRÊMIO SEMPRE VISÍVEL */}
              <div className="bg-linear-to-r from-yellow-400 to-orange-500 p-1 rounded-2xl shadow-[0_0_20px_rgba(250,204,21,0.2)] animate-pulse mb-6 relative z-10">
                  <div className="bg-slate-900 rounded-xl p-3 text-center">
                      <p className="text-[10px] font-black text-yellow-500 uppercase tracking-widest mb-1 flex items-center justify-center gap-1">
                          <Gift size={12}/> Participe e Concorra
                      </p>
                      <p className="text-sm font-black text-white uppercase leading-tight">
                          {marketingSettings?.gamification?.instaFun?.prize || 'Prêmio Surpresa'}
                      </p>
                  </div>
              </div>

              {instaFunStep === 'camera' && (
                  <div className="flex flex-col items-center animate-in fade-in">
                      <p className="text-xs font-bold text-slate-400 mb-4 text-center">Enquadre seu rosto para criar sua foto com Inteligência Artificial.</p>
                      
                      <div className="relative w-full aspect-3/4 bg-slate-800 rounded-3xl overflow-hidden border-4 border-pink-500/30 shadow-[0_0_30px_rgba(236,72,153,0.2)] mb-6">
                          {/* Feed ao vivo da câmera */}
                          <video 
                              ref={videoRef} 
                              autoPlay 
                              playsInline 
                              muted 
                              className="w-full h-full object-cover scale-[1.2]" 
                          />
                          {/* Elemento oculto para desenhar a foto */}
                          <canvas ref={canvasRef} className="hidden"></canvas>
                          
                          {/* Guia de Rosto (Overlay) */}
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                              <div className="w-40 h-56 border-2 border-dashed border-white/50 rounded-[4rem]"></div>
                          </div>
                          <div className="absolute bottom-4 left-0 right-0 text-center pointer-events-none">
                              <span className="bg-black/50 backdrop-blur-md text-white px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">
                                  Sorria para ganhar!
                              </span>
                          </div>
                      </div>

                      <button 
                          onClick={takeInstaFunPhoto}
                          className="w-16 h-16 rounded-full bg-white border-4 border-slate-300 shadow-xl flex items-center justify-center hover:scale-95 transition-transform"
                      >
                          <div className="w-12 h-12 rounded-full bg-pink-500 animate-pulse"></div>
                      </button>
                  </div>
              )}

              {instaFunStep === 'loading' && (
                  <div className="flex flex-col items-center justify-center py-10 animate-in fade-in">
                      <div className="relative">
                          <Loader2 className="animate-spin text-pink-500 mb-6" size={64} />
                          <div className="absolute inset-0 bg-pink-500 blur-xl opacity-20 rounded-full"></div>
                      </div>
                      <h3 className="font-black uppercase tracking-widest text-white mb-2">Processando com IA...</h3>
                      <p className="text-xs font-bold text-slate-400 text-center px-4">
                          Preparando sua foto para você postar e concorrer!
                      </p>
                  </div>
              )}

              {instaFunStep === 'result' && (
                  <div className="flex flex-col items-center animate-in zoom-in-95">
                      <div className="w-full aspect-3/4 rounded-3xl overflow-hidden shadow-2xl mb-6 relative border border-slate-700">
                          <img src={instaFunImage} alt="Resultado IA" className="w-full h-full object-cover" />
                      </div>

                      <div className="w-full space-y-3">
                          <div className="bg-pink-900/30 border border-pink-500/30 p-4 rounded-2xl text-center mb-2">
                              <p className="text-[10px] font-bold text-pink-200">
                                  ⚠️ Último passo: Compartilhe essa imagem nos seus Stories e marque nosso Instagram para validar sua participação no sorteio!
                              </p>
                          </div>

                          <button 
                              onClick={handleShareInstaFun}
                              className="w-full bg-linear-to-r from-pink-600 to-purple-600 text-white py-4 rounded-2xl font-black uppercase tracking-widest shadow-[0_0_20px_rgba(219,39,119,0.4)] hover:opacity-90 active:scale-95 transition-all flex items-center justify-center gap-2"
                          >
                              <Share2 size={18} /> Postar e Concorrer
                          </button>
                          
                          <button 
                              onClick={() => {
                                  setShowInstaFun(false);
                                  stopInstaFunCamera();
                                  alert(`Combinado! Lembre-se de mandar o print dos seus Stories no nosso WhatsApp caso você seja o ganhador do prêmio: ${marketingSettings?.gamification?.instaFun?.prize}`);
                              }}
                              className="w-full bg-transparent text-slate-400 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:text-white active:scale-95 transition-all flex items-center justify-center gap-2"
                          >
                              Já postei! Fechar
                          </button>
                      </div>
                  </div>
              )}

            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* --- FIM: MODAL VELO INSTAFUN --- */}

      {/* --- POP-UP AVALIAÇÃO INTERNA (AUTOMÁTICA 10 PTS) --- */}
      <AnimatePresence>
        {showReviewPopup && pendingReviewOrder && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/90 backdrop-blur-md flex items-center justify-center z-250 p-4">
            <motion.div initial={{ scale: 0.8, y: 50 }} animate={{ scale: 1, y: 0 }} className="bg-white w-full max-w-sm rounded-[3rem] p-8 relative shadow-2xl text-center">
              <button onClick={() => { setShowReviewPopup(false); sessionStorage.setItem(`review_skipped_${pendingReviewOrder.id}`, 'true'); }} className="absolute top-6 right-6 text-slate-300 hover:text-slate-900"><X size={24} /></button>
              
              <div className="bg-yellow-100 text-yellow-600 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4">
                 <Star size={40} fill="currentColor" />
              </div>
              
              <h2 className="text-2xl font-black italic tracking-tighter uppercase mb-2 text-slate-900">Ganhe 10 Pontos!</h2>
              <p className="text-sm font-bold text-slate-500 mb-6">Como foi o seu último pedido? Avalie agora e credite os pontos na hora.</p>
              
              <div className="flex justify-center gap-2 mb-8">
                  {[1, 2, 3, 4, 5].map((star) => (
                      <button key={star} onClick={() => setReviewRating(star)} className="transition-transform hover:scale-110 active:scale-95">
                          <Star size={40} className={star <= reviewRating ? 'text-yellow-400' : 'text-slate-200'} fill={star <= reviewRating ? "currentColor" : "none"} />
                      </button>
                  ))}
              </div>
              
              <button onClick={submitInternalReview} className="w-full bg-green-500 text-white py-5 rounded-2xl font-black uppercase tracking-widest hover:bg-green-600 transition-all shadow-xl shadow-green-200 active:scale-95">
                  Confirmar & Ganhar
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- MODO GARÇOM LOGIN --- */}
      <AnimatePresence>
        {showWaiterLogin && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center z-200 p-4">
            <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} className="bg-white w-full max-w-sm rounded-[3rem] p-8 relative shadow-2xl text-center">
              <button onClick={() => setShowWaiterLogin(false)} className="absolute top-6 right-6 text-slate-300 hover:text-slate-900"><X size={24}/></button>
              
              <div className="bg-yellow-100 text-yellow-600 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
                 <Utensils size={40} />
              </div>
              
              <h2 className="text-2xl font-black italic tracking-tighter uppercase mb-2">Acesso Garçom</h2>
              <p className="text-sm font-bold text-slate-500 mb-6">Identifique-se e insira o PIN da loja.</p>
              
              <input 
                type="text" 
                placeholder="Seu Nome (Ex: João)" 
                className="w-full p-4 bg-slate-50 rounded-xl font-bold text-center mb-3 outline-none focus:ring-2 ring-yellow-400"
                value={waiterName}
                onChange={e => setWaiterName(e.target.value)}
              />

              <input 
                type="password" 
                placeholder="PIN da Loja" 
                className="w-full p-4 bg-slate-50 rounded-xl font-black text-center text-2xl tracking-[0.5em] mb-4 outline-none focus:ring-2 ring-yellow-400"
                value={waiterPin}
                onChange={e => setWaiterPin(e.target.value)}
              />
              
              <button 
                onClick={() => {
                  const correctPin = storeSettings?.waiterPin || '1234';
                  if (!waiterName) return alert("Digite seu nome para identificar a venda!");
                  if (waiterPin === correctPin) {
                    setIsWaiterMode(true);
                    setShowWaiterLogin(false);
                    setWaiterPin('');
                    alert(`✅ Bem-vindo(a), ${waiterName}! O Modo Garçom está ativado.`);
                  } else {
                    alert("❌ PIN Incorreto.");
                    setWaiterPin('');
                  }
                }} 
                className="w-full bg-slate-900 text-white py-5 rounded-2xl font-black uppercase tracking-widest hover:bg-slate-800 transition-all shadow-xl active:scale-95"
              >
                Entrar no Salão
              </button>

             {isWaiterMode && (
                  <button 
                    onClick={() => {
                      setIsWaiterMode(false);
                      setShowWaiterLogin(false);
                      alert("Modo Garçom desativado. O sistema voltou para o Delivery normal.");
                    }} 
                    className="w-full mt-3 py-3 text-red-500 font-bold uppercase text-xs tracking-widest"
                  >
                    Desativar Garçom
                  </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- MODAL DA ROLETA PÓS-CHECKOUT --- */}
      <AnimatePresence>
        {showRoulette && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/95 backdrop-blur-md flex items-center justify-center z-300 p-4">
            <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="bg-white w-full max-w-sm rounded-[3rem] p-8 text-center relative shadow-2xl overflow-hidden">
              <h2 className="text-3xl font-black italic uppercase text-slate-900 mb-2">Gire e Ganhe!</h2>
              <p className="text-slate-500 font-bold mb-8 text-sm">Você finalizou seu pedido e ganhou uma chance na nossa roleta.</p>

              <div className="relative w-64 h-64 mx-auto mb-8">
                  {/* Seta indicadora centralizada no topo */}
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 -mt-4 z-20 text-red-500 drop-shadow-md">
                      <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L20 20L12 16L4 20L12 2Z"/></svg>
                  </div>
                  
                  {/* Disco da Roleta com Conic Gradient (Fatias perfeitas via CSS) */}
                  <motion.div 
                      className="w-full h-full rounded-full border-8 border-slate-900 shadow-inner relative overflow-hidden"
                      style={{
                          background: `conic-gradient(
                              ${dynamicRouletteSlices.map((slice, i) => {
                                  const step = 360 / dynamicRouletteSlices.length;
                                  return `${slice.color} ${i * step}deg ${(i + 1) * step}deg`;
                              }).join(', ')}
                          )`
                      }}
                      animate={{ rotate: isSpinning ? rouletteRotation : (rouletteRotation > 0 ? rouletteRotation : 0) }}
                      transition={{ duration: 3, ease: "circOut" }}
                  >
                      {dynamicRouletteSlices.map((slice, index) => {
                          const step = 360 / dynamicRouletteSlices.length;
                          // A rotação posiciona o texto no centro exato da fatia.
                          const rotation = (index * step) + (step / 2); 
                          return (
                              <div key={index} className="absolute top-0 left-0 w-full h-full text-center origin-center" style={{ transform: `rotate(${rotation}deg)` }}>
                                  <div className="w-full h-1/2 flex justify-center pt-3">
                                      <span className="font-black text-[10px] uppercase text-white drop-shadow-md max-w-15 leading-tight wrap-break-word">
                                          {slice.label}
                                      </span>
                                  </div>
                              </div>
                          );
                      })}
                      {/* Centro Fixo da Roleta */}
                      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-14 h-14 bg-slate-900 rounded-full z-10 border-4 border-white flex items-center justify-center shadow-lg">
                          <Gift size={24} className="text-yellow-400" />
                      </div>
                  </motion.div>
              </div>

              {rouletteResult ? (
                  <div className="animate-in zoom-in">
                      <p className="text-lg font-black text-slate-900 uppercase mb-4">
                         {rouletteResult === "Nada 😭" || rouletteResult === "Tente na Próxima" ? "Ah, que pena! Tente na próxima." : `🎉 Você ganhou: ${rouletteResult}`}
                      </p>
                      <button onClick={closeRouletteAndRedirect} className="w-full bg-blue-600 text-white py-5 rounded-2xl font-black uppercase tracking-widest shadow-xl hover:bg-blue-700 active:scale-95 transition-all">
                          Continuar para o Pedido
                      </button>
                  </div>
              ) : (
                  <button onClick={spinRoulette} disabled={isSpinning} className={`w-full py-5 rounded-2xl font-black uppercase tracking-widest shadow-xl transition-all ${isSpinning ? 'bg-slate-200 text-slate-400' : 'bg-green-500 text-white hover:bg-green-600 active:scale-95'}`}>
                      {isSpinning ? 'Girando...' : 'Girar Roleta Agora'}
                  </button>
              )}
              
              {!isSpinning && !rouletteResult && (
                  <button onClick={closeRouletteAndRedirect} className="w-full mt-4 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-600">
                      Pular
                  </button>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =========================================
          MODAL BINANCE PAY (QR CODE E CHECKOUT)
          ========================================= */}
      <AnimatePresence>
        {binanceResult && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/95 backdrop-blur-md z-600 flex items-center justify-center p-4">
              <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-[3rem] p-8 sm:p-10 relative text-center shadow-2xl flex flex-col items-center">
                  <button onClick={() => { setBinanceResult(null); window.location.href = `/track/${activeOrderId}`; }} className="absolute top-6 right-6 text-slate-500 hover:text-white transition-colors"><X size={24}/></button>
                  
                  <div className="w-16 h-16 bg-yellow-500/10 text-yellow-500 rounded-full flex items-center justify-center mb-4 border border-yellow-500/20">
                    <Bitcoin size={32} />
                  </div>
                  <h2 className="text-2xl font-black italic uppercase text-white mb-2">Binance Pay</h2>
                  <p className="text-slate-400 font-bold mb-6 text-xs leading-relaxed">Escaneie o QR Code com o aplicativo da Binance para concluir o pagamento em Criptomoedas.</p>

                  <div className="bg-white p-3 rounded-3xl border-4 border-yellow-500 shadow-[0_0_30px_rgba(234,179,8,0.2)] mb-6 w-48 h-48 sm:w-56 sm:h-56">
                      <img src={binanceResult.qrcodeLink} alt="QR Code Binance Pay" className="w-full h-full object-contain rounded-2xl" />
                  </div>
                  
                  <a href={binanceResult.checkoutUrl} target="_blank" rel="noopener noreferrer" className="w-full bg-yellow-500 text-slate-900 py-4 rounded-2xl font-black uppercase tracking-widest shadow-xl hover:bg-yellow-400 active:scale-95 transition-all text-xs mb-4 flex items-center justify-center gap-2">
                      <Bitcoin size={18} /> Pagar no App Binance
                  </a>

                  <button onClick={() => {
                      setBinanceResult(null);
                      window.location.href = `/track/${activeOrderId}`;
                  }} className="text-[10px] font-black uppercase text-slate-500 hover:text-white tracking-widest underline transition-colors">
                      Já realizei o pagamento
                  </button>
              </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- MODAL DA IA DE RETENÇÃO (SMART RETENTION) --- */}
      <AnimatePresence>
        {showSmartOffer && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/90 backdrop-blur-md flex items-center justify-center z-400 p-4">
            <motion.div initial={{ scale: 0.8, y: 50 }} animate={{ scale: 1, y: 0 }} className="bg-white w-full max-w-md rounded-[3rem] p-8 text-center relative shadow-2xl overflow-hidden border-4 border-rose-500">
              <button onClick={closeSmartOffer} className="absolute top-6 right-6 text-slate-400 hover:text-slate-900"><X size={24} /></button>
              
              <div className="bg-rose-100 text-rose-600 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce">
                 <Gift size={40} />
              </div>
              
              <h2 className="text-3xl font-black italic tracking-tighter uppercase mb-2 text-slate-900">Espere!</h2>
              <p className="text-sm font-bold text-slate-500 mb-6">Você esqueceu itens no carrinho. Preparamos um presente para você fechar agora:</p>
              
              <div className="bg-rose-50 border border-rose-200 p-6 rounded-3xl mb-6">
                 <p className="text-[10px] font-black uppercase tracking-widest text-rose-400 mb-1">Cupom Exclusivo</p>
                 <p className="text-3xl font-black text-rose-600 uppercase tracking-widest">{marketingSettings?.exitIntentCoupon || 'VOLTA10'}</p>
                 <p className="text-xs text-rose-500 font-bold mt-2">{marketingSettings?.exitIntentMessage || 'Ganhe um desconto especial finalizando hoje!'}</p>
              </div>
              
              <button 
                onClick={() => {
                    setCouponCode(marketingSettings?.exitIntentCoupon || 'VOLTA10');
                    acceptSmartOffer();
                    setShowCheckout(true);
                }} 
                className="w-full bg-rose-600 text-white py-5 rounded-2xl font-black uppercase tracking-widest shadow-xl hover:bg-rose-700 active:scale-95 transition-all flex items-center justify-center gap-2"
              >
                  <ShoppingCart size={18}/> Aplicar Cupom e Finalizar
              </button>
              <button onClick={closeSmartOffer} className="w-full mt-4 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-600">
                  Não, quero perder o desconto
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      </div>

    </div>
  );
}