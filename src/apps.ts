// The two apps of one origin (PLAN.md D35): this one at `/`, and the portal for businesses (src/business/) if the brand has one.
import { brand } from './brand';

export const familyPath = '/';
export const portalPath = '/business/';

/** The portal, by its name; null when this build has none. */
export const portal: { readonly name: string; readonly path: string } | null =
  brand.business === undefined ? null : { name: brand.business.name, path: portalPath };
