// The portal for businesses (CM-135, PLAN.md D35): the second app of this repository, in src/business/. The build of the
// first one (vite.config.ts) builds it too, into `business/` of the same folder; the gateway serves both.
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { brandManifest, brandNameFromEnv, brandPlugin, businessFolder, loadBrand } from './brand/brand.ts';

const brandName = brandNameFromEnv();
const brand = loadBrand(brandName);

export default defineConfig({
  root: resolve(import.meta.dirname, 'src/business'),
  base: `/${businessFolder}/`,
  envDir: import.meta.dirname,
  cacheDir: resolve(import.meta.dirname, 'node_modules/.vite-business'),
  server: { fs: { allow: [import.meta.dirname] } },
  build: { outDir: resolve(import.meta.dirname, 'dist', businessFolder), emptyOutDir: true },
  plugins: [
    react(),
    brandPlugin(brandName, brand, 'business'),
    // Installed by itself, with its own name and icon; its worker sees to `/business/` only.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: brandManifest(brand, 'business'),
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,svg}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: false, // see vite.config.ts
        // The barcode reader for browsers without one, kept from the first scan on, as in vite.config.ts. In a cache of its own:
        // each app has its file.
        runtimeCaching: brand.features.scan
          ? [
              {
                urlPattern: /\/business\/assets\/zxing_reader-[^/]+\.wasm$/,
                handler: 'CacheFirst',
                options: { cacheName: 'business-barcode-reader', expiration: { maxEntries: 1 } },
              },
            ]
          : [],
      },
    }),
  ],
});
