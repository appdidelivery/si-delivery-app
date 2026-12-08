import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const buildVersion = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || 'local-dev';

export default defineConfig({
  base: '/',
  define: {
    __VELO_BUILD_VERSION__: JSON.stringify(buildVersion),
  },
  
  // 👇 A MÁGICA ENTRA AQUI: Força o Vite a usar apenas UMA versão do React
  // e resolve a Tela Branca (ReactCurrentBatchConfig undefined)
  resolve: {
    dedupe: ['react', 'react-dom'],
  },

  plugins: [
    react(),
    VitePWA({
      injectRegister: 'inline',
      registerType: 'autoUpdate',
      includeAssets: ['Logo Vero Delivery.png'],
      // O manifesto único é servido por /manifest.json conforme o host da loja.
      manifest: false,
      workbox: {
        // Não precacheia HTML: o painel precisa sempre receber o shell mais novo após deploy.
        globPatterns: ['**/*.{js,css,ico,png,svg,webp,jpg,jpeg}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        // No HTML is precached, so Workbox must not register a precached navigation fallback.
        navigateFallback: null,
        maximumFileSizeToCacheInBytes: 5000000
      }
    })
  ],
  build: {
    target: 'esnext',
    cssCodeSplit: true
    // Removemos o manualChunks agressivo que separou o React e causou a tela branca.
    // O Vite fará a otimização de forma automática e segura agora.
  }
});