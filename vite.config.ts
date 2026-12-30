/// <reference types="vitest/config" />
import { resolve } from 'node:path';
import { build, defineConfig, type InlineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { brandManifest, brandNameFromEnv, brandPlugin, businessFolder, loadBrand } from './brand/brand.ts';

// Name, icons, colours and feature switches come from brand/<name>/ (CM-070); BRAND picks the folder.
const brandName = brandNameFromEnv();
const brand = loadBrand(brandName);

/** Builds the portal for businesses into this build's folder, once that is complete. Whoever builds the client gets both. */
function businessPortal(): Plugin {
  let folder = '';
  let inherited: InlineConfig = {};
  return {
    name: 'business-portal',
    apply: 'build',
    configResolved(config) {
      folder = resolve(config.root, config.build.outDir, businessFolder);
      inherited = { mode: config.mode, logLevel: config.logLevel };
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler(error) {
        if (error === undefined) {
          await build({ ...inherited, configFile: resolve(import.meta.dirname, 'vite.business.config.ts'), build: { outDir: folder, emptyOutDir: true } });
        }
      },
    },
  };
}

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
        // The portal for businesses is another app with a worker of its own, which this one leaves alone.
        globIgnores: ['**/node_modules/**/*', `${businessFolder}/**`],
        // Hash routes (`/#/l/{id}`) all load index.html; API paths (one origin, PLAN.md D9)
        // and the pages one signs in on (accounts-v1.md) never do.
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/accounts\//, ...(brand.business === undefined ? [] : [/^\/business(\/|$)/])],
        // It would delete the portal's cache: it looks for this worker's address in the names, and the portal's begins with it.
        // What a new version no longer has goes without it.
        cleanupOutdatedCaches: false,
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
    ...(brand.business === undefined ? [] : [businessPortal()]),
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
