// Fail closed: signup must never be enabled on a preview connected to the live database.
export function signupConfig(env, host) {
  if (env.VELO_SELF_SIGNUP_ENABLED !== 'true' || env.VELO_DATA_ISOLATION_VERIFIED !== 'true') return null;
  if (!env.VELO_SIGNUP_TURNSTILE_SITE_KEY || !env.VELO_SIGNUP_TURNSTILE_SECRET ||
      String(env.VELO_SIGNUP_RATE_SECRET || '').length < 32 || !env.FIREBASE_PROJECT_ID) return null;
  let origin;
  try { origin = new URL(env.VELO_SIGNUP_ORIGIN); } catch { return null; }
  if (origin.protocol !== 'https:' || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash ||
      String(host || '').toLowerCase() !== origin.host.toLowerCase()) return null;
  const live = 'zetesteapp';
  if (env.VERCEL_ENV === 'production') {
    if (origin.origin !== 'https://app.velodelivery.com.br' || env.FIREBASE_PROJECT_ID !== live) return null;
  } else if (env.VERCEL_ENV === 'preview') {
    if (!env.VELO_SIGNUP_STAGING_PROJECT_ID || env.VELO_SIGNUP_STAGING_PROJECT_ID === live ||
        env.FIREBASE_PROJECT_ID !== env.VELO_SIGNUP_STAGING_PROJECT_ID ||
        env.VITE_VELO_STAGING_FIREBASE_PROJECT_ID !== env.FIREBASE_PROJECT_ID ||
        env.VITE_VELO_STAGING_FIREBASE !== 'true' ||
        origin.hostname === 'app.velodelivery.com.br') return null;
  } else return null;
  return { origin: origin.origin, hostname: origin.hostname, siteKey: env.VELO_SIGNUP_TURNSTILE_SITE_KEY };
}
