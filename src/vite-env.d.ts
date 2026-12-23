/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/vanillajs" />

/** The build's brand (brand/brand.ts); use `brand` from src/brand.ts instead. */
declare const __BRAND__: import('../brand/types').Brand;

/**
 * The brand's feature switches (brand.json `features`), constants so that a build leaves out what is off.
 * Test them where the feature is used, not through `brand.features`.
 */
declare const __FEATURE_INVENTORY__: boolean;
declare const __FEATURE_SCAN__: boolean;
declare const __FEATURE_RECOGNITION__: boolean;
declare const __FEATURE_STORES__: boolean;

interface ImportMetaEnv {
  /** Origin of the Checkme API, e.g. https://localhost:5001. Empty means same origin. */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
