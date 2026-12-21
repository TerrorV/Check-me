import type { Brand } from '../brand/types';

/** The brand this build is for (`BRAND=<name>`, folder `brand/<name>/`); put in by brandPlugin at build time. */
export const brand: Brand = __BRAND__;
