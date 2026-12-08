import { storeLogoUrl, VELO_DEFAULT_ICON } from '../../src/utils/storeBranding.js';

const DOMAIN_MAP = {
    "convenienciasantaisabel.com.br": "csi",
    "csi.com.br": "csi",
    "encantolilas.app.br": "encantolilas",
    "macanudorex.com.br": "macanudorex",    "filial.convenienciasantaisabel.com.br": "filialsantaisabel",
    "coelhoscuca.com.br": "coelhoscuca",
    "monteverde.mercadomv.com.br": "mercadomonteverde",
    "sacogrande.mercadomv.com.br": "mercadomonteverdesacogrande",
};

const resolveStoreId = (host) => {
    const cleanHost = (host || '').toLowerCase().trim().replace(/^www\./, '');
    if (DOMAIN_MAP[cleanHost]) return DOMAIN_MAP[cleanHost];
    if (cleanHost.endsWith('.velodelivery.com.br')) return cleanHost.replace('.velodelivery.com.br', '').split('.').pop();
    if (cleanHost.endsWith('.vercel.app')) return cleanHost.split('.')[0];
    return cleanHost.split('.')[0] || 'main-app';
};

const normalizeLogoUrl = (rawLogo, host, size, storeId) => {
    const absolute = new URL(storeLogoUrl({storeLogoUrl:rawLogo}, storeId, `https://${host}`), `https://${host}`).href;
    if (new URL(absolute).hostname === 'res.cloudinary.com' && absolute.includes('/upload/')) {
        return absolute.replace('/upload/', `/upload/c_pad,w_${size},h_${size},b_white,f_png,q_auto/`);
    }
    return absolute;
};

export default async function handler(req, res) {
    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const cleanHost = host.toLowerCase().trim().replace(/^www\./, '');
    if (['ngconveniencia.com.br', 'ng.velodelivery.com.br', 'ngconveniencia.velodelivery.com.br'].includes(cleanHost)) {
        return res.status(410).json({error:'Loja indisponível.'});
    }
    const storeId = resolveStoreId(host);

    const isMarketHub = host.toLowerCase().replace(/^www\./, '') === 'mercadomv.com.br';
    let name = isMarketHub ? 'Mercado MV | Escolha sua unidade' : 'Velo Delivery';
    let shortName = isMarketHub ? 'Mercado MV' : 'Velo';
    let themeColor = '#2563eb';
    let logo192 = null;
    let logo512 = null;

    try {
        const projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'zetesteapp';
        const apiKey = process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '';
        const authParam = apiKey ? `?key=${apiKey}` : '';
        const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/stores/${storeId}${authParam}`;
        const response = await fetch(url);

        if (response.ok) {
            const data = await response.json();
            const fields = data.fields || {};
            name = fields.name?.stringValue || name;
            shortName = (fields.shortName?.stringValue || name).slice(0, 20);
            themeColor = fields.customColor?.stringValue || fields.primaryColor?.stringValue || themeColor;
            if (!/^#[0-9a-f]{6}$/i.test(themeColor)) themeColor = '#2563eb';
            const rawLogo = fields.storeLogoUrl?.stringValue || fields.logoUrl?.stringValue;
            logo192 = normalizeLogoUrl(rawLogo, host, 192, storeId);
            logo512 = normalizeLogoUrl(rawLogo, host, 512, storeId);
        }
    } catch (error) {
        // Fallback seguro: mantém o manifest válido mesmo se o Firebase estiver indisponível.
    }

    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=60, must-revalidate');
    res.setHeader('Vary', 'Host');
    return res.status(200).json({
        name,
        short_name: shortName,
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: themeColor,
        background_color: '#ffffff',
        icons: [
            { src: '/velo-pwa-v1-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/velo-pwa-v1-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            // Prefer branded icons when Cloudinary can guarantee the exact PNG dimensions.
            ...(logo192 && logo512 && new URL(logo192).hostname === 'res.cloudinary.com' && logo192 !== logo512
                ? [{src:logo192,sizes:'192x192',type:'image/png',purpose:'any'}, {src:logo512,sizes:'512x512',type:'image/png',purpose:'any'}]
                : logo192 && logo192 !== new URL(VELO_DEFAULT_ICON,`https://${host}`).href
                    ? [{src:logo192,purpose:'any'}] : [])
        ]
    });
}
