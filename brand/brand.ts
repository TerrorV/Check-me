// Build-time side of the brand folders (CM-070): reads and checks `brand/<name>/`, and hands it to Vite.
// Used by vite.config.ts, eslint.config.js and scripts/check-brand.mjs; the app itself uses src/brand.ts.
// Node runs this file as is (type stripping), so only erasable TypeScript here.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { colorsOf } from './colors.ts';
import type { Brand, BrandApp, BrandBusiness } from './types.ts';

const brandsDir = import.meta.dirname;
export const defaultBrandName = 'default';

/** Where the portal for businesses is, in the address and in the built client (accounts-v1.md, "The second app"). */
export const businessFolder = 'business';

/** Files every app of a brand has; they are served from the app's root as they are. */
const icons = [
  { file: 'logo192.png', size: 192 },
  { file: 'logo512.png', size: 512 },
] as const;
/** Those of the first app; of the site there is one `robots.txt`. */
const otherFiles = ['favicon.ico', 'robots.txt'] as const;
const otherBusinessFiles = ['favicon.ico'] as const;

/** The folder names under `brand/`. */
export function brandNames(): string[] {
  return readdirSync(brandsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

export function brandPublicDir(name: string): string {
  return join(brandsDir, name, 'public');
}

/** The same for the portal for businesses. */
export function businessPublicDir(name: string, { icon }: BrandBusiness): string {
  return join(brandsDir, name, icon);
}

/** Problems with a parsed `brand.json`; empty when it is a `Brand`. */
export function brandProblems(value: unknown): string[] {
  const problems: string[] = [];

  const object = (x: unknown, path: string, keys: readonly string[]): Record<string, unknown> => {
    if (typeof x !== 'object' || x === null || Array.isArray(x)) {
      problems.push(`${path} must be an object`);
      return {};
    }
    for (const key of Object.keys(x)) {
      if (!keys.includes(key)) {
        problems.push(`${path} has an unknown key ${key}`);
      }
    }
    return x as Record<string, unknown>;
  };
  const text = (x: unknown, path: string): void => {
    if (typeof x !== 'string' || x.trim() === '') {
      problems.push(`${path} must be a non-empty text`);
    }
  };
  const hex = (x: unknown, path: string): void => {
    if (typeof x !== 'string' || !/^#[0-9a-f]{6}$/i.test(x)) {
      problems.push(`${path} must be a colour like #1976d2`);
    }
  };
  const palette = (x: unknown, path: string): void => {
    const colors = object(x, path, ['primary', 'secondary']);
    for (const key of ['primary', 'secondary']) {
      const color = colors[key];
      if (typeof color === 'object' && color !== null) {
        const shades = object(color, `${path}.${key}`, ['main', 'light', 'dark']);
        for (const shade of ['main', 'light', 'dark']) {
          hex(shades[shade], `${path}.${key}.${shade}`);
        }
      } else {
        hex(color, `${path}.${key}`);
      }
    }
  };
  const appColors = (x: unknown, path: string): void => {
    const colors = object(x, path, ['statusBar', 'splash', 'light', 'dark']);
    hex(colors.statusBar, `${path}.statusBar`);
    hex(colors.splash, `${path}.splash`);
    palette(colors.light, `${path}.light`);
    if (colors.dark !== null) {
      palette(colors.dark, `${path}.dark`);
    }
  };

  const brand = object(value, 'brand', ['name', 'shortName', 'description', 'language', 'supportUrl', 'maskableIcons', 'colors', 'features', 'business']);
  text(brand.name, 'name');
  text(brand.shortName, 'shortName');
  text(brand.description, 'description');
  try {
    if (Intl.getCanonicalLocales(brand.language as string).length !== 1) {
      throw new RangeError();
    }
  } catch {
    problems.push('language must be a language tag like en or pt-BR');
  }
  if (brand.supportUrl !== null && !(typeof brand.supportUrl === 'string' && /^(https:\/\/|mailto:)\S+$/.test(brand.supportUrl))) {
    problems.push('supportUrl must be an https: or mailto: address, or null');
  }

  if (brand.maskableIcons !== undefined && typeof brand.maskableIcons !== 'boolean') {
    problems.push('maskableIcons must be true or false');
  }

  appColors(brand.colors, 'colors');

  const features = object(brand.features, 'features', ['inventory', 'scan', 'recognition', 'stores']);
  for (const key of ['inventory', 'scan', 'recognition', 'stores']) {
    if (typeof features[key] !== 'boolean') {
      problems.push(`features.${key} must be true or false`);
    }
  }
  // Photos are recognised by InventoryService, whose address is entered in the inventory section.
  if (features.inventory === false && features.recognition === true) {
    problems.push('features.recognition needs features.inventory');
  }

  if (brand.business !== undefined) {
    const business = object(brand.business, 'business', ['name', 'shortName', 'icon', 'colors']);
    text(business.name, 'business.name');
    text(business.shortName, 'business.shortName');
    if (typeof business.icon !== 'string' || !/^[a-z][a-z0-9-]*$/.test(business.icon) || business.icon === 'public') {
      problems.push('business.icon must be the name of a folder in the brand, other than public');
    }
    if (business.colors !== undefined) {
      appColors(business.colors, 'business.colors');
    }
    if (features.inventory === false) {
      problems.push('business needs features.inventory');
    }
  }
  return problems;
}

/** What is missing or wrong in a folder with icons, which the messages call `label`. */
function fileProblems(folder: string, label: string, others: readonly string[]): string[] {
  const problems: string[] = [];
  for (const file of [...icons.map((icon) => icon.file), ...others]) {
    if (!existsSync(join(folder, file))) {
      problems.push(`${label}/${file} is missing`);
    }
  }
  for (const { file, size } of icons) {
    const path = join(folder, file);
    if (existsSync(path)) {
      const png = readFileSync(path);
      // PNG: 8 signature bytes, then the IHDR chunk with width and height at 16 and 20.
      const isPng = png.length > 24 && png.toString('latin1', 1, 4) === 'PNG';
      if (!isPng || png.readUInt32BE(16) !== size || png.readUInt32BE(20) !== size) {
        problems.push(`${label}/${file} must be a ${size}x${size} PNG`);
      }
    }
  }
  return problems;
}

/** Reads `brand/<name>/`; throws with every problem found. */
export function loadBrand(name: string): Brand {
  if (!brandNames().includes(name)) {
    throw new Error(`BRAND=${name}: there is no folder brand/${name} (brands: ${brandNames().join(', ')})`);
  }
  const value: unknown = JSON.parse(readFileSync(join(brandsDir, name, 'brand.json'), 'utf8'));
  const problems = [...brandProblems(value), ...fileProblems(brandPublicDir(name), 'public', otherFiles)];
  const { business } = value as Partial<Brand>;
  if (problems.length === 0 && business !== undefined) {
    problems.push(...fileProblems(businessPublicDir(name, business), business.icon, otherBusinessFiles));
  }
  if (problems.length > 0) {
    throw new Error(`brand/${name}: ${problems.join('; ')}`);
  }
  return value as Brand;
}

/** The brand the build is for: `BRAND=<name>`, else the default one. */
export function brandNameFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  return env.BRAND === undefined || env.BRAND === '' ? defaultBrandName : env.BRAND;
}

/** The business part of a brand that is known to have one: only then is the portal built. */
export function businessOf(brand: Brand): BrandBusiness {
  if (brand.business === undefined) {
    throw new Error(`${brand.name} has no "business" in its brand.json, so there is no portal to build`);
  }
  return brand.business;
}

/** The web manifest (vite-plugin-pwa). The icon files are those of the app. */
export function brandManifest(brand: Brand, app: BrandApp = 'family') {
  const { name, shortName } = app === 'business' ? businessOf(brand) : brand;
  const { statusBar, splash } = colorsOf(brand, app);
  return {
    name,
    short_name: shortName,
    ...(app === 'family' && { description: brand.description }),
    lang: brand.language,
    start_url: '.',
    scope: '.',
    display: 'standalone' as const,
    theme_color: statusBar,
    background_color: splash,
    icons: icons.map(({ file, size }) => ({
      src: file,
      sizes: `${size}x${size}`,
      type: 'image/png',
      ...(brand.maskableIcons === true ? { purpose: 'any maskable' } : {}),
    })),
  };
}

export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/** Fills index.html's `%BRAND_…%` places, serves the app's icons and gives the app `__BRAND__` (src/brand.ts) and the switches. */
export function brandPlugin(name: string, brand: Brand, app: BrandApp = 'family'): Plugin {
  const places: Record<string, string> = {
    NAME: app === 'business' ? businessOf(brand).name : brand.name,
    DESCRIPTION: brand.description,
    LANGUAGE: brand.language,
    STATUS_BAR: colorsOf(brand, app).statusBar,
  };
  return {
    name: 'brand',
    config: () => ({
      publicDir: app === 'business' ? businessPublicDir(name, businessOf(brand)) : brandPublicDir(name),
      // Each switch is a constant of its own: the bundler then drops the code of a feature that is off,
      // with its lazy chunks (CM-071).
      define: {
        __BRAND__: JSON.stringify(brand),
        __FEATURE_INVENTORY__: JSON.stringify(brand.features.inventory),
        __FEATURE_SCAN__: JSON.stringify(brand.features.scan),
        __FEATURE_RECOGNITION__: JSON.stringify(brand.features.recognition),
        __FEATURE_STORES__: JSON.stringify(brand.features.stores),
      },
    }),
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html.replace(/%BRAND_([A-Z_]+)%/g, (place, key: string) => {
          const value = places[key];
          if (value === undefined) {
            throw new Error(`index.html: unknown place ${place}`);
          }
          return escapeHtml(value);
        }),
    },
  };
}
