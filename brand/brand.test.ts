import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';
import { brandManifest, brandNameFromEnv, brandNames, brandPlugin, brandProblems, businessPublicDir, loadBrand } from './brand.ts';

describe('brand folders', () => {
  it.each(brandNames())('brand/%s is complete', (name) => {
    expect(() => loadBrand(name)).not.toThrow();
  });

  it('BRAND picks the folder; without it the default brand is built', () => {
    expect(brandNameFromEnv({})).toBe('default');
    expect(brandNameFromEnv({ BRAND: '' })).toBe('default');
    expect(brandNameFromEnv({ BRAND: 'sample' })).toBe('sample');
    expect(() => loadBrand('nope')).toThrow('there is no folder brand/nope (brands: default, domako, sample)');
    expect(() => loadBrand('../brand/sample')).toThrow('there is no folder');
  });

  it('names every problem in a brand file', () => {
    const sample = loadBrand('sample');
    expect(brandProblems(sample)).toEqual([]);
    expect(
      brandProblems({
        ...sample,
        name: ' ',
        language: 'not a tag',
        supportUrl: 'javascript:alert(1)',
        maskableIcons: 'yes',
        colors: { ...sample.colors, splash: 'white', dark: { primary: { main: '#ffffff' }, secondary: '#000000' } },
        features: { inventory: 'no', scan: true, recognition: true, stores: true, sections: true },
      }),
    ).toEqual([
      'name must be a non-empty text',
      'language must be a language tag like en or pt-BR',
      'supportUrl must be an https: or mailto: address, or null',
      'maskableIcons must be true or false',
      'colors.splash must be a colour like #1976d2',
      'colors.dark.primary.light must be a colour like #1976d2',
      'colors.dark.primary.dark must be a colour like #1976d2',
      'features has an unknown key sections',
      'features.inventory must be true or false',
    ]);
    expect(brandProblems(null)).toContain('brand must be an object');
  });

  it('lets Android crop the icons only of a brand that says they are made for it', () => {
    const purposes = (name: string) => brandManifest(loadBrand(name)).icons.map((icon) => icon.purpose);
    expect(purposes('domako')).toEqual(['any maskable', 'any maskable']);
    expect(purposes('default')).toEqual([undefined, undefined]);
  });

  it('takes name, short name and icon of the portal for businesses, which a brand need not have', () => {
    const brand = loadBrand('default');
    expect(brandProblems({ ...brand, business: undefined })).toEqual([]);
    expect(brandProblems({ ...brand, business: { name: '', shortName: 'Biz', icon: '../public', colour: 'red' } })).toEqual([
      'business has an unknown key colour',
      'business.name must be a non-empty text',
      'business.icon must be the name of a folder in the brand, other than public',
    ]);
    expect(brandProblems({ ...brand, business: { name: 'Biz', shortName: 'Biz', icon: 'public' } })).toHaveLength(1);
    expect(brandProblems({ ...brand, features: { ...brand.features, inventory: false, recognition: false } })).toEqual(['business needs features.inventory']);
  });

  it('gives the portal a manifest, a title and icons of its own', () => {
    const brand = loadBrand('default');
    const [family, portal] = [brandManifest(brand), brandManifest(brand, 'business')];
    expect(portal).toMatchObject({ name: brand.business?.name, short_name: brand.business?.shortName, start_url: '.', scope: '.' });
    expect(portal).not.toHaveProperty('description');
    expect(portal.name).not.toBe(family.name);
    const plugin = brandPlugin('default', brand, 'business');
    const hook = plugin.transformIndexHtml as unknown as { handler: (html: string) => string };
    expect(hook.handler('%BRAND_NAME%')).toBe(portal.name);
    const config = plugin.config as unknown as () => { readonly publicDir: string };
    expect(config().publicDir).toBe(businessPublicDir('default', { name: '', shortName: '', icon: 'business' }));
    expect(() => brandManifest(loadBrand('sample'), 'business')).toThrow('has no "business"');
  });

  it('escapes brand texts in index.html and refuses an unknown place', () => {
    const plugin = brandPlugin('sample', { ...loadBrand('sample'), name: 'A & "B" <C>' });
    const hook = plugin.transformIndexHtml as unknown as { handler: (html: string) => string };
    expect(hook.handler('<title>%BRAND_NAME%</title>')).toBe('<title>A &amp; &quot;B&quot; &lt;C&gt;</title>');
    expect(() => hook.handler('%BRAND_NOPE%')).toThrow('unknown place %BRAND_NOPE%');
  });
});

describe('lint rule against hard-coded product names', () => {
  const eslint = new ESLint();
  const lint = async (code: string) => {
    const [result] = await eslint.lintText(code, { filePath: 'src/screens/Example.tsx' });
    return result.messages.map((message) => message.ruleId);
  };
  // The first run loads the configuration and its plugins, which can take longer than one test may.
  beforeAll(() => lint(''), 60_000);

  it.each([
    'export const Title = () => <h1>Check-me</h1>;',
    "export const title = 'Welcome to check-me';",
    'export const title = (n: number) => `Check-me: ${n}`;',
    'export const Title = () => <h1 title="Samplo Lists" />;',
    "export const title = 'Checkme lists';",
    'export const Title = () => <h1>Domako</h1>;',
  ])('fails on %s', async (code) => {
    expect(await lint(code)).toContain('no-restricted-syntax');
  });

  it('leaves storage keys alone', async () => {
    expect(await lint("export const key = 'checkme.lastListId';")).toEqual([]);
  });
});
