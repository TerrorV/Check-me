// The shape of `brand/<name>/brand.json` (CM-070, PLAN.md D15). Read and checked by brand/brand.ts at
// build time; the app gets the chosen brand through src/brand.ts.

/** `#rrggbb`, or the three shades MUI uses; from a single colour MUI works out the lighter and darker one. */
export type BrandColor = string | { readonly main: string; readonly light: string; readonly dark: string };

export interface BrandPalette {
  readonly primary: BrandColor;
  readonly secondary: BrandColor;
}

export interface BrandColors {
  /** Browser and status bar around the installed app (`theme_color`), and in dark mode the app bar. */
  readonly statusBar: string;
  /** Background of the start screen of the installed app (`background_color`). */
  readonly splash: string;
  readonly light: BrandPalette;
  /** Used when the device asks for dark mode; null keeps the app light everywhere. */
  readonly dark: BrandPalette | null;
}

/** The two apps of a build: the one for everybody, and the portal for businesses. */
export type BrandApp = 'family' | 'business';

export interface BrandFeatures {
  /** The inventory section (`#/inventory`). */
  readonly inventory: boolean;
  /** Barcode scanning. */
  readonly scan: boolean;
  /** Photo recognition; needs `inventory`. */
  readonly recognition: boolean;
  /** Stores with their sections (`#/stores`). */
  readonly stores: boolean;
}

/** The second app, the portal for small businesses at `/business/` (PLAN.md D35). */
export interface BrandBusiness {
  /** Its name: page title, installed app, and what the first app calls it. */
  readonly name: string;
  /** Name under the installed app's icon. */
  readonly shortName: string;
  /** Folder beside `public/` with its icons, `logo192.png`, `logo512.png` and `favicon.ico`; drawn from `<icon>.svg`. */
  readonly icon: string;
  /** Its own colours, all of them (CM-144); without them it has the brand's. Ask `colorsOf` (brand/colors.ts). */
  readonly colors?: BrandColors;
}

export interface Brand {
  /** Product name: page title, installed app, app bar. */
  readonly name: string;
  /** Name under the installed app's icon. */
  readonly shortName: string;
  readonly description: string;
  /** Default language, a BCP 47 tag such as `en`. */
  readonly language: string;
  /** `https:` or `mailto:` address behind the app bar's Help button; null shows no button. */
  readonly supportUrl: string | null;
  /**
   * True when the logos fill the square and keep their picture inside the middle circle (80 % of the width),
   * so Android may crop them to its icon shape. Without it Android puts the logo on a white plate.
   */
  readonly maskableIcons?: boolean;
  readonly colors: BrandColors;
  readonly features: BrandFeatures;
  /** Without it the build has no portal for businesses. Needs `features.inventory`: a business has its stock there. */
  readonly business?: BrandBusiness;
}
