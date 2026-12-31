// Which colours an app of a brand has (CM-144). Without Node's modules: the build (brand/brand.ts) and the app (src/theme.ts) both use it.
import type { Brand, BrandApp, BrandColors } from './types.ts';

/** Those of the portal where the brand gives it some of its own, else the brand's. */
export function colorsOf(brand: Brand, app: BrandApp): BrandColors {
  return (app === 'business' ? brand.business?.colors : undefined) ?? brand.colors;
}
