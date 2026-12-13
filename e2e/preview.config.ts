import { defineConfig } from 'vite';

// `vite preview` config for scripts/e2e.sh: serves the built client and proxies /api to the API,
// so client and API share one origin as in production (PLAN.md D9). No CORS is involved.
const outDir = process.env.CHECKME_E2E_DIST;
const api = process.env.CHECKME_E2E_API;
if (outDir === undefined || api === undefined) {
  throw new Error('CHECKME_E2E_DIST and CHECKME_E2E_API must be set; run scripts/e2e.sh');
}

export default defineConfig({
  build: { outDir },
  preview: {
    host: '127.0.0.1',
    strictPort: true,
    proxy: { '/api': { target: api } },
  },
});
