import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import { reactRefresh } from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import { brandNames, loadBrand } from './brand/brand.ts';
import { noHardCodedText } from './eslint/noHardCodedText.ts';

// Product names come from brand/<name>/brand.json (CM-070), never from the source: the names of every
// brand, and "Checkme" as a word on screen. Keys such as 'checkme.lastListId' are not names: renaming
// them would lose what browsers have stored.
const escapeRegex = (text) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
const names = new Set(
  brandNames().flatMap((folder) => {
    const { name, shortName, business } = loadBrand(folder);
    return [name, shortName, ...(business === undefined ? [] : [business.name, business.shortName])];
  }),
);
const productNames = [`/${[...names].map(escapeRegex).join('|')}/i`, '/\\bCheckme\\b/'];
const hardCodedBrand = productNames.flatMap((pattern) =>
  [`Literal[value=${pattern}]`, `TemplateElement[value.raw=${pattern}]`, `JSXText[value=${pattern}]`].map((selector) => ({
    selector,
    message: 'Hard-coded product name: use `brand` from src/brand.ts.',
  })),
);

export default defineConfig([
  globalIgnores(['dist', 'coverage']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite(),
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', ...hardCodedBrand] },
  },
  {
    // Texts come from src/i18n/ (CM-076, CM-077).
    files: ['src/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    plugins: { local: { rules: { 'no-hard-coded-text': noHardCodedText } } },
    rules: { 'local/no-hard-coded-text': 'error' },
  },
  {
    files: ['eslint.config.js', 'scripts/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
]);
