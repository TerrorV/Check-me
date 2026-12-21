/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vanillajs" />

/** The build's brand (brand/brand.ts); use `brand` from src/brand.ts instead. */
declare const __BRAND__: import('../brand/types').Brand;

interface ImportMetaEnv {
  /** Origin of the Checkme API, e.g. https://localhost:5001. Empty means same origin. */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
