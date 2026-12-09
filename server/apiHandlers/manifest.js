import { storeLogoUrl, VELO_DEFAULT_ICON, brandedIconUrl } from '../../src/utils/storeBranding.js';

const DOMAIN_MAP = Object.freeze({
    'convenienciasantaisabel.com.br': 'csi',
    'csi.com.br': 'csi',
    'encantolilas.app.br': 'encantolilas',
    'macanudorex.com.br': 'macanudorex',
    'filial.convenienciasantaisabel.com.br': 'filialsantaisabel',
    'coelhoscuca.com.br': 'coelhoscuca',
    'monteverde.mercadomv.com.br': 'mercadomonteverde',
    'sacogrande.mercadomv.com.br': 'mercadomonteverdesacogrande',
});
const BLOCKED_HOSTS = new Set(['ngconveniencia.com.br', 'ng.velodelivery.com.br', 'ngconveniencia.velodelivery.com.br']);
const PLATFORM_HOSTS = new Set(['velodelivery.com.br', 'app.velodelivery.com.br']);
const profileCache = new Map();
const CACHE_MS = 60_000;

function resolveStoreId(host) {
    if (Object.hasOwn(DOMAIN_MAP, host)) return DOMAIN_MAP[host];
    if (host.endsWith('.velodelivery.com.br')) return host.slice(0, -'.velodelivery.com.br'.length).split('.').pop();
    if (host.endsWith('.vercel.app')) return (process.env.VERCEL_ENV === 'preview' && process.env.PREVIEW_STORE_ID) || host.split('.')[0];
    return host.split('.')[0];
}

// Use the already initialized Admin SDK of api/index.js. Never expose store documents,
// credentials or private integration fields in a public response.
async function readPublicProfile(storeId) {
    const cached = profileCache.get(storeId);
    if (cached && cached.expires > Date.now()) return cached.profile;
    const { default: admin } = await import('firebase-admin');
    const snap = await admin.firestore().collection('stores').doc(storeId).get();
    const data = snap.exists ? snap.data() : null;
    const profile = data ? {
        name: data.name, shortName: data.shortName,
        customColor: data.customColor, primaryColor: data.primaryColor,
        storeLogoUrl: data.storeLogoUrl, logoUrl: data.logoUrl,
    } : null;
    if (profileCache.size >= 256) profileCache.delete(profileCache.keys().next().value);
    profileCache.set(storeId, { profile, expires: Date.now() + CACHE_MS });
    return profile;
}

const fallbackIcons = () => [192, 512].map(size => ({
    src: '/velo-pwa-v1-' + size + '.png', sizes: size + 'x' + size, type: 'image/png', purpose: 'any'
}));

function manifestIcons(profile, storeId, origin) {
    const logo = storeLogoUrl(profile, storeId, origin);
    if (logo === VELO_DEFAULT_ICON || logo === new URL(VELO_DEFAULT_ICON, origin).href) return fallbackIcons();
    const icon192 = brandedIconUrl(profile, storeId, origin, 192);
    const icon512 = brandedIconUrl(profile, storeId, origin, 512);
    // Only declare exact PNG sizes when the delivery URL actually transforms them.
    // A valid configured logo must never compete with a Velo fallback icon.
    if (icon192 !== icon512) return [
        { src: icon192, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: icon512, sizes: '512x512', type: 'image/png', purpose: 'any' },
    ];
    return [{ src: logo, sizes: 'any', purpose: 'any' }];
}

export default async function handler(req, res, readProfile = readPublicProfile) {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim().toLowerCase();
    if (!/^[a-z0-9.-]+(?::[0-9]+)?$/.test(rawHost)) return res.status(400).json({ error: 'Host inválido.' });
    const origin = 'https://' + rawHost;
    const host = new URL(origin).hostname.replace(/^www\./, '');
    if (BLOCKED_HOSTS.has(host)) return res.status(410).json({ error: 'Loja indisponível.' });
    const asset = req.query?.asset || new URL(req.url || '/manifest.json', origin).searchParams.get('asset');
    const hub = host === 'mercadomv.com.br';
    const platform = PLATFORM_HOSTS.has(host);
    const storeId = resolveStoreId(host);
    if (!/^[a-z0-9-]{1,100}$/.test(storeId)) return res.status(400).json({ error: 'Loja inválida.' });

    res.setHeader('Vary', 'Host, X-Forwarded-Host');
    res.setHeader('Cache-Control', 'private, max-age=60, must-revalidate');
    let profile = null;
    if (!hub && !platform) {
        try {
            profile = await readProfile(storeId);
        } catch (error) {
            // Do not let a transient database error publish and cache Velo identity as a store app.
            console.warn('[PWA] Falha ao ler identidade pública da loja', storeId, error?.code || 'unknown');
            res.setHeader('Cache-Control', 'no-store');
            return res.status(503).json({ error: 'Identidade da loja temporariamente indisponível.' });
        }
    }
    const name = profile?.name || (hub ? 'Mercado MV | Escolha sua unidade' : 'Velo Delivery');
    const shortName = String(profile?.shortName || (hub ? 'Mercado MV' : profile?.name || 'Velo')).slice(0, 20);
    const color = profile?.customColor || profile?.primaryColor;
    const themeColor = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#2563eb';

    if (asset === 'favicon' || asset === 'apple') {
        const href = hub ? '/mercadomv-icon.svg' : brandedIconUrl(profile, storeId, origin, asset === 'apple' ? 192 : 64);
        res.setHeader('Location', href);
        return res.status(302).end();
    }
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    return res.status(200).json({
        name, short_name: shortName, id: '/', start_url: '/', scope: '/', display: 'standalone',
        theme_color: themeColor, background_color: '#ffffff',
        icons: hub ? [{src:'/mercadomv-icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}] : manifestIcons(profile, storeId, origin),
    });
}
