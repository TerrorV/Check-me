/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // Installable app (CM-035): the service worker precaches the app shell so the app starts
    // offline; lists and unsent changes live in IndexedDB. A new version waits for the user's
    // "Reload" (src/pwa/). main.tsx registers the worker; in `npm run dev` there is none.
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'Check-me',
        short_name: 'Check-me',
        description: 'Check-me: shared checklists',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        theme_color: '#000000',
        background_color: '#ffffff',
        icons: [
          { src: 'logo192.png', sizes: '192x192', type: 'image/png' },
          { src: 'logo512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        // The plugin adds manifest.webmanifest and the manifest icons itself.
        globPatterns: ['**/*.{js,css,html,ico,svg}'],
        // Hash routes (`/#/l/{id}`) all load index.html; API paths (one origin, PLAN.md D9) never do.
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
