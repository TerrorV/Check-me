// The shape of `brand/<name>/brand.json` (CM-070, PLAN.md D15). Read and checked by brand/brand.ts at
// build time; the app gets the chosen brand through src/brand.ts.

/** `#rrggbb`, or the three shades MUI uses; from a single colour MUI works out the lighter and darker one. */
export type BrandColor = string | { readonly main: string; readonly light: string; readonly dark: string };

export interface BrandPalette {
  readonly primary: BrandColor;
  readonly secondary: BrandColor;
}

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
  readonly colors: {
    /** Browser and status bar around the installed app (`theme_color`). */
    readonly statusBar: string;
    /** Background of the start screen of the installed app (`background_color`). */
    readonly splash: string;
    readonly light: BrandPalette;
    /** Used when the device asks for dark mode; null keeps the app light everywhere. */
    readonly dark: BrandPalette | null;
  };
  readonly features: BrandFeatures;
}
