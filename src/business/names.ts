import { brand } from '../brand';

/** This app's name. A brand without one builds no portal (vite.config.ts), so the brand's own is never seen here. */
export const portalName = brand.business?.name ?? brand.name;

/** The name of the app for the household. */
export const familyName = brand.name;
