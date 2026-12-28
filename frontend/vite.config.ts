/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** Önceki bir dağıtımdan tarayıcıda kalmış Workbox sw.js önbelleğini temizleyip kaldırır. */
function eskiPwaSwTemizle(): Plugin {
  return {
    name: 'eski-pwa-sw-temizle',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: [
          "self.addEventListener('install', () => { self.skipWaiting(); });",
          "self.addEventListener('activate', (event) => {",
          '  event.waitUntil((async () => {',
          '    const keys = await caches.keys();',
          '    await Promise.all(keys.map((k) => caches.delete(k)));',
          '    await self.registration.unregister();',
          "    const clients = await self.clients.matchAll({ type: 'window' });",
          '    for (const c of clients) { c.navigate(c.url); }',
          '  })());',
          '});',
        ].join('\n'),
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      ...(env.VITE_USE_MOCKS === 'true' ? [eskiPwaSwTemizle()] : []),
      VitePWA({
        // Sahte veri servisi (MSW) açıkken aynı "/" kapsamında iki Service Worker çakışmasın
        disable: env.VITE_USE_MOCKS === 'true',
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'favicon.svg', 'favicon-16x16.png', 'favicon-32x32.png', 'favicon-48x48.png', 'icons/apple-touch-icon.png'],
        manifest: {
          name: 'Korteks – Öğrenci Platformu',
          short_name: 'Korteks',
          description: 'PSG, Pusula ve OBS tek panelde; yapay zekâ destekli öğrenci asistanı.',
          lang: 'tr',
          start_url: '/',
          display: 'standalone',
          background_color: '#C8F3FF',
          theme_color: '#FF5C23',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Service worker yalnızca uygulama kabuğunu önbellekler; API yanıtları burada tutulmaz.
          // Çevrimdışı gösterim için sorgu sonuçları ayrıca IndexedDB'de en fazla 7 gün tutulur
          // ve çıkışta silinir (src/app/onbellek.ts).
          navigateFallbackDenylist: [/^\/api\//],
          globIgnores: ['**/mockServiceWorker.js'],
          // Tarayıcı bildirimine tıklanınca ilgili sayfayı açan işleyici (FG-13)
          importScripts: ['/bildirim-sw.js'],
        },
      }),
    ],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
              { name: 'mui', test: /node_modules[\\/](@mui|@emotion|@popperjs)[\\/]/ },
              { name: 'data', test: /node_modules[\\/](@tanstack|zustand|dayjs|zod|react-hook-form|@hookform)[\\/]/ },
            ],
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: env.VITE_PROXY_TARGET || 'http://localhost:8000',
          changeOrigin: true,
          // FastAPI sunucusu kapalıyken istemciye JSON gövdeli 503 döner; istemci bunu
          // "Sunucuya şu an ulaşılamıyor" olarak gösterir ve yeniden dener.
          configure: (proxy) => {
            proxy.on('error', (_err, _req, res) => {
              if ('writeHead' in res && !res.headersSent) {
                res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ detail: 'API sunucusuna ulaşılamıyor.' }));
              }
            });
          },
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      exclude: ['e2e/**', 'node_modules/**'],
    },
  };
});
