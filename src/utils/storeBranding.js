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

export function applyStoreBranding(profile, storeId) {
  const href = storeLogoUrl(profile, storeId, window.location.origin);
  for (const [id, rel] of [['dynamic-favicon','icon'],['dynamic-apple-icon','apple-touch-icon']]) {
    let link = document.getElementById(id);
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = rel;
      document.head.appendChild(link);
    }
    link.href = href;
  }
  const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  if (appleTitle) appleTitle.content = profile?.name || 'Velo Delivery';
}
