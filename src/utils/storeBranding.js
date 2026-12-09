// Neutral defaults: never use a logo belonging to another tenant.
export const VELO_DEFAULT_ICON = '/Logo%20Vero%20Delivery.png';

export function storeLogoUrl(profile, storeId, origin = 'https://app.velodelivery.com.br') {
  const raw = String(profile?.storeLogoUrl || profile?.logoUrl || '').trim();
  if (!raw) return VELO_DEFAULT_ICON;
  try {
    const url = new URL(raw, origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return VELO_DEFAULT_ICON;
    // Legacy CSI artwork was bundled in the shared public folder.
    if (storeId !== 'csi' && /\/(logo-loja\.png|favicon\.ico|apple-touch-icon\.png)$/i.test(url.pathname) && url.origin === new URL(origin).origin) return VELO_DEFAULT_ICON;
    return url.href;
  } catch {
    return VELO_DEFAULT_ICON;
  }
}

// Store uploads use Cloudinary. Request a real square PNG without cropping the logo.
export function brandedIconUrl(profile, storeId, origin, size) {
  const logo = storeLogoUrl(profile, storeId, origin);
  if (logo === VELO_DEFAULT_ICON) return logo;
  const url = new URL(logo, origin);
  if (url.hostname === 'res.cloudinary.com' && url.pathname.includes('/image/upload/')) {
    url.pathname = url.pathname.replace('/image/upload/', '/image/upload/c_pad,w_' + size + ',h_' + size + ',b_white,f_png,q_auto/');
    return url.href;
  }
  return logo;
}

export function applyStoreBranding(profile, storeId) {
  for (const [id, rel] of [['dynamic-favicon','icon'],['dynamic-apple-icon','apple-touch-icon']]) {
    let link = document.getElementById(id);
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = rel;
      document.head.appendChild(link);
    }
    const size = rel === 'apple-touch-icon' ? 192 : 64;
    const href = brandedIconUrl(profile, storeId, window.location.origin, size);
    // Before the tenant profile arrives, use the public host-specific icon instead
    // of overriding the favicon with the platform brand.
    link.href = href === VELO_DEFAULT_ICON
      ? '/manifest.json?asset=' + (rel === 'icon' ? 'favicon' : 'apple') + '&v=20261209'
      : href;
  }
  const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitle) appleTitle.content = profile?.name || 'Velo Delivery';
}


const nicheColors = { default:'#2563eb', burger:'#ea580c', pizza:'#e11d48', oriental:'#0f172a', natural:'#16a34a', sweet:'#9333ea', drinks:'#f59e0b', floricultura:'#db2777', market:'#16a34a', restaurant:'#b45309' };
const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const safeHex = value => /^#[0-9a-f]{6}$/i.test(String(value || '').trim()) ? String(value).trim() : null;
const rgb = color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
const luminance = color => rgb(color).map(v => {const s=v/255;return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[0.2126,0.7152,0.0722][i],0);
const shade = (color,factor) => '#'+rgb(color).map(v=>Math.round(v*factor).toString(16).padStart(2,'0')).join('');
// WCAG AA for white text on either end of the gradient and colored text on white.
function readableColor(color) {
  let result=color;
  for(let i=0;i<20 && 1.05/(luminance(result)+0.05)<4.5;i++) result=shade(result,0.9);
  return result;
}
export function storeInstallTheme(profile = {}) {
  const niche=fold(profile.storeNiche).trim();
  const signal=[profile.storeNiche,profile.seoCategory,profile.name].map(fold).join(' ');
  let title='Sua loja favorita, sempre à mão!';
  if (/\bacai\b/.test(signal)) title='Seu açaí favorito, sempre à mão!';
  else if (/\b(burger|hamburguer\w*)\b/.test(signal)) title='Seu próximo burger está aqui!';
  else if (/\b(pizza\w*)\b/.test(signal)) title='Sua pizza favorita, sempre à mão!';
  else if (/\b(floricultura|flores)\b/.test(signal)) title='Flores para surpreender, a um toque!';
  else if (/\b(conveniencia|drinks|bebidas|adega)\b/.test(signal)) title='Sua conveniência a um toque!';
  else if (/\b(mercado|supermercado|market|mercearia)\b/.test(signal)) title='Suas compras com mais praticidade!';
  else if (/\b(sweet|sorveteria|doces|confeitaria)\b/.test(signal)) title='Seus doces favoritos, sempre à mão!';
  else if (/\b(oriental|sushi|japones)\b/.test(signal)) title='Seu próximo pedido está a um toque!';
  else if (/\b(natural|saudavel)\b/.test(signal)) title='Mais praticidade para sua rotina!';
  else if (/\b(restaurante|restaurant|lanches)\b/.test(signal)) title='Seu próximo pedido, a um toque!';
  const preset = nicheColors[niche] || (/\bacai\b/.test(signal)?nicheColors.sweet:nicheColors.default);
  const accent = (profile.useCustomTheme ? safeHex(profile.customColor) : null) || (nicheColors[niche] || safeHex(profile.primaryColor) || preset);
  const base = readableColor(accent);
  return { title, accent, base, end:shade(base,0.72) };
}
