import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'الحاوي — مشويات على الفحم',
        short_name: 'الحاوي',
        description: 'اطلب مشويات الحاوي أونلاين وتابع طلبك لحد ما يوصلك.',
        lang: 'ar',
        dir: 'rtl',
        start_url: '/?source=pwa',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f8f3eb',
        theme_color: '#23150f',
        categories: ['food', 'shopping'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'المنيو', short_name: 'المنيو', url: '/menu?source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'العروض', short_name: 'العروض', url: '/offers?source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'السلة', short_name: 'السلة', url: '/cart?source=pwa', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // App shell only; the 2.5 MB of photos are cached as they are viewed.
        globPatterns: ['**/*.{js,css,html,svg}', 'icons/*.png', 'assets/tajawal-arabic-*.woff2', 'assets/tajawal-latin-[0-9]*.woff2'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/admin/, /^\/static\//, /^\/media\//, /^\/robots\.txt$/, /^\/sitemap\.xml$/],
        importScripts: ['/push-sw.js'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        runtimeCaching: [
          {
            // Public menu data only (the function is copied into sw.js, so the pattern lives inline).
            // Orders, coupons, staff (manage) and auth endpoints are never cached.
            urlPattern: ({ request, url }) => request.method === 'GET' && /^\/api\/(settings|categories|products|branches|delivery-zones)\//.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'menu-data',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 80, maxAgeSeconds: 7 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ request, url }) => request.destination === 'image' && !url.pathname.startsWith('/admin'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: { maxEntries: 150, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8000',
      '/media': 'http://localhost:8000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    restoreMocks: true,
  },
});
