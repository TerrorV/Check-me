/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { brandManifest, brandNameFromEnv, brandPlugin, loadBrand } from './brand/brand.ts';

// Name, icons, colours and feature switches come from brand/<name>/ (CM-070); BRAND picks the folder.
const brandName = brandNameFromEnv();
const brand = loadBrand(brandName);

export default defineConfig({
  plugins: [
    react(),
    brandPlugin(brandName, brand),
    // Installable app (CM-035): the service worker precaches the app shell so the app starts
    // offline; lists and unsent changes live in IndexedDB. A new version waits for the user's
    // "Reload" (src/pwa/). main.tsx registers the worker; in `npm run dev` there is none.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: brandManifest(brand),
      workbox: {
        // The plugin adds manifest.webmanifest and the manifest icons itself.
        globPatterns: ['**/*.{js,css,html,ico,svg}'],
        // Hash routes (`/#/l/{id}`) all load index.html; API paths (one origin, PLAN.md D9)
        // and the pages one signs in on (accounts-v1.md) never do.
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/accounts\//],
        cleanupOutdatedCaches: true,
        // The barcode reader's WebAssembly file (about 1 MB, src/scan/) is not precached: only browsers
        // without BarcodeDetector need it. It is kept from the first scan on, so scanning then works offline.
        runtimeCaching: brand.features.scan
          ? [
              {
                urlPattern: /\/assets\/zxing_reader-[^/]+\.wasm$/,
                handler: 'CacheFirst',
                options: { cacheName: 'barcode-reader', expiration: { maxEntries: 1 } },
              },
            ]
          : [],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // They only end a test that hangs. On a busy machine the longest tests came close to the default 5 s.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
