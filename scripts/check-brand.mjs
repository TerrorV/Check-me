// Checks that a build carries one brand (CM-070): its name, description, language, colours and icons are
// in the output, and no other brand's name or icons are. And it carries the brand's features only
// (CM-071): the chunks, code and texts of a feature that is switched off are not in the output, in any language (CM-076).
// The portal for businesses (CM-135) is in `business/`, for a brand that has one: with its own name and icons, and none of the
// first app's code and texts for lists and stores. Those for the stock are not in its start (CM-136).
// Usage: node scripts/check-brand.mjs <distDir> <brand>   Exits 1 with the reasons on failure.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brandManifest, brandNames, brandPublicDir, businessFolder, businessPublicDir, escapeHtml, loadBrand } from '../brand/brand.ts';
import { colorsOf } from '../brand/colors.ts';

const [dist, name] = process.argv.slice(2);
if (dist === undefined || name === undefined) {
  console.error('usage: node scripts/check-brand.mjs <distDir> <brand>');
  process.exit(2);
}

const brand = loadBrand(name);
const others = brandNames().filter((x) => x !== name);
const problems = [];
const inPortal = (file) => file.startsWith(join(dist, businessFolder) + sep);
const allFiles = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name));
/** Those of the first app; the portal's are looked at further down. */
const files = allFiles.filter((file) => !inPortal(file));
const allTextFiles = allFiles
  .filter((file) => /\.(html|js|css|webmanifest|txt)$/.test(file))
  .map((file) => ({ file, text: readFileSync(file, 'utf8') }));
const textFiles = allTextFiles.filter(({ file }) => !inPortal(file));

/** The page and the manifest of one of the two apps. Gives the page. */
function checkPage(app, folder, title) {
  const page = readFileSync(join(dist, folder, 'index.html'), 'utf8');
  for (const part of [
    `<title>${escapeHtml(title)}</title>`,
    `<html lang="${escapeHtml(brand.language)}">`,
    ...(app === 'family' ? [`<meta name="description" content="${escapeHtml(brand.description)}" />`] : []),
    `<meta name="theme-color" content="${colorsOf(brand, app).statusBar}" />`,
  ]) {
    if (!page.includes(part)) {
      problems.push(`${join(folder, 'index.html')} has no ${part}`);
    }
  }
  const manifest = JSON.parse(readFileSync(join(dist, folder, 'manifest.webmanifest'), 'utf8'));
  for (const [key, value] of Object.entries(brandManifest(brand, app))) {
    if (JSON.stringify(manifest[key]) !== JSON.stringify(value)) {
      problems.push(`${join(folder, 'manifest')} ${key} is ${JSON.stringify(manifest[key])}, not ${JSON.stringify(value)}`);
    }
  }
  return page;
}
const html = checkPage('family', '', brand.name);

// The app's own scripts: product name and theme colours.
const scripts = textFiles.filter(({ file }) => file.endsWith('.js')).map(({ text }) => text);
const main = (color) => (typeof color === 'string' ? color : color.main);
const themeColors = ({ light, dark }) =>
  [light, dark].filter((palette) => palette !== null).flatMap((palette) => [main(palette.primary), main(palette.secondary)]);
for (const value of [brand.name, ...themeColors(brand.colors)]) {
  if (!scripts.some((text) => text.includes(value))) {
    problems.push(`no script contains ${value}`);
  }
}

// What each feature puts into a build: its lazy chunks, and texts only its code has. They must be there with the
// switch on (else this list is out of date) and absent with it off.
const featureParts = {
  inventory: { chunks: [/InventorySection-.*\.js$/, /InsightsScreen-.*\.js$/, /PricesCard-.*\.js$/, /CostOfMaking-.*\.js$/, /BatchCost-.*\.js$/, /InventoryLines-.*\.js$/, /QuestionsSwitch-.*\.js$/, /ForecastScreen-.*\.js$/], texts: ['X-Api-Key', 'checkme.inventory.settings', '#/inventory'] },
  scan: { chunks: [/fallbackDetector-.*\.js$/, /zxing_reader-.*\.wasm$/], texts: ['checkme.knownBarcodes', 'qr_code'] },
  recognition: { chunks: [/PhotoTask-.*\.js$/, /RecognitionSettingsScreen-.*\.js$/], texts: ['X-Admin-Key', '/api/recognition/settings', 'checkme-receipts'] },
  stores: { chunks: [/StoresSection-.*\.js$/], texts: ['checkme-stores', '/api/v2/stores', '#/stores', '#\\/s\\/', 'checkme.listStores'] },
};

// Every language is a chunk of its own with the texts of the features that are on: src/i18n/<feature>/<language>.ts.
const catalogues = join(import.meta.dirname, '../src/i18n');
const catalogueTexts = async (folder, language) => {
  const { texts } = await import(pathToFileURL(join(catalogues, folder, `${language}.ts`)).href);
  return Object.values(texts).flatMap((message) => (typeof message === 'string' ? [message] : Object.values(message)));
};
const languages = readdirSync(join(catalogues, 'core')).map((file) => file.replace(/\.ts$/, ''));
// Quotes may be escaped in the output, so texts with quotes are not looked for.
const plain = (text) => !/['"`\\]/.test(text);
for (const language of languages) {
  const chunk = textFiles.find(({ file }) => new RegExp(`/language-${language}-[^/]*\\.js$`).test(file))?.text;
  if (chunk === undefined) {
    problems.push(`there is no file language-${language}-*.js`);
    continue;
  }
  const core = [...(await catalogueTexts('shared', language)), ...(await catalogueTexts('core', language))];
  for (const text of core.filter(plain)) {
    if (!chunk.includes(text)) {
      problems.push(`language-${language} has no "${text}"`);
    }
  }
  const features = Object.keys(featureParts);
  const used = new Set(core);
  for (const feature of features.filter((x) => brand.features[x])) {
    (await catalogueTexts(feature, language)).forEach((text) => used.add(text));
  }
  const household = await catalogueTexts('household', language);
  for (const feature of features) {
    // A single word can be part of another text, and so can "Try again"; two features can also have the same one.
    const isUsed = (text) => [...used, ...household].some((other) => other.includes(text));
    const wanted = (text) => plain(text) && text.includes(' ') && (brand.features[feature] || !isUsed(text));
    for (const text of (await catalogueTexts(feature, language)).filter(wanted)) {
      if (brand.features[feature] ? !chunk.includes(text) : scripts.some((script) => script.includes(text))) {
        problems.push(`${feature} is ${brand.features[feature] ? 'on, but there is no' : 'off, but there is a'} text "${text}" (${language})`);
      }
    }
  }
  // Some texts load with their page, and nothing that a start loads has them: those of "Insights" with that page of the
  // inventory (CM-127), those of the household with its page (CM-135). Those of the portal's pages are in no file here.
  const atStart = textFiles.filter(({ file }) => html.includes(basename(file)) || /\/language-[^/]*\.js$/.test(file)).map(({ text }) => text);
  const insights = await catalogueTexts('insights', language);
  for (const [folder, isWanted, others] of [['insights', brand.features.inventory, []], ['household', true, []], ...['stock', 'day', 'money'].map((page) => [page, false, [...insights, ...household]])]) {
    for (const text of (await catalogueTexts(folder, language)).filter((x) => plain(x) && x.includes(' ') && ![...used, ...others].some((other) => other.includes(x)))) {
      if (scripts.some((script) => script.includes(text)) !== isWanted) {
        problems.push(`there is ${isWanted ? 'no' : 'a'} text "${text}" of ${folder} (${language})`);
      } else if (atStart.some((script) => script.includes(text))) {
        problems.push(`the start loads the text "${text}" of ${folder} (${language})`);
      }
    }
  }
}

for (const [feature, { chunks, texts }] of Object.entries(featureParts)) {
  const on = brand.features[feature];
  for (const chunk of chunks) {
    if (files.some((file) => chunk.test(file)) !== on) {
      problems.push(`${feature} is ${on ? 'on, but there is no' : 'off, but there is a'} file ${chunk}`);
    }
  }
  for (const text of texts) {
    if (scripts.some((script) => script.includes(text)) !== on) {
      problems.push(`${feature} is ${on ? 'on, but no script contains' : 'off, but a script contains'} ${text}`);
    }
  }
}

// What only the first app may have: its calls, its pages and what it keeps for lists, stores and the inventory. The client of
// the inventory and the scanner are the portal's too (CM-136), and so are photos of receipts and the calls by which what is to
// be bought gets onto a list (CM-138).
const familyOnly = ['/api/v2/stores', 'checkme.inventory.settings', '#/stores', 'checkme.lastListId', 'checkme.knownBarcodes'];
const portalFiles = allTextFiles.filter(({ file }) => inPortal(file));
if (brand.business === undefined) {
  if (portalFiles.length > 0) {
    problems.push('the brand has no "business", but there is a portal');
  }
} else {
  checkPage('business', businessFolder, brand.business.name);
  const portalScripts = portalFiles.filter(({ file }) => file.endsWith('.js'));
  for (const value of [brand.business.name, ...themeColors(colorsOf(brand, 'business'))]) {
    if (!portalScripts.some(({ text }) => text.includes(value))) {
      problems.push(`no script of the portal contains ${value}`);
    }
  }
  for (const word of familyOnly) {
    if (portalScripts.some(({ text }) => text.includes(word))) {
      problems.push(`the portal contains ${word}`);
    } else if (brand.features.stores && brand.features.scan && !scripts.some((text) => text.includes(word))) {
      problems.push(`${word} is not in the first app either: this list is out of date`);
    }
  }
  if (!brand.features.recognition && portalScripts.some(({ file }) => /ScanReceipt-/.test(file))) {
    problems.push('recognition is off, but the portal has a file ScanReceipt-*.js');
  }
  for (const language of languages) {
    const chunk = portalScripts.find(({ file }) => new RegExp(`/language-${language}-[^/]*\\.js$`).test(file))?.text ?? '';
    const own = await catalogueTexts('business', language);
    const theirs = [...own, ...(await catalogueTexts('shared', language)), ...(await catalogueTexts('household', language))];
    for (const text of [...own, ...(await catalogueTexts('shared', language))].filter(plain)) {
      if (!chunk.includes(text)) {
        problems.push(`the portal's language-${language} has no "${text}"`);
      }
    }
    for (const text of own.filter((x) => plain(x) && x.includes(' ') && x.length > 20)) {
      if (scripts.some((script) => script.includes(text))) {
        problems.push(`the first app has the portal's text "${text}" (${language})`);
      }
    }
    // Selling and making have the texts of the inventory, and of the scanner where there is one: with their pages, not with
    // the start; so do the day, money, and photos where they can be read. The page and every language are what a start loads.
    const portalPage = readFileSync(join(dist, businessFolder, 'index.html'), 'utf8');
    const portalStart = portalScripts.filter(({ file }) => portalPage.includes(basename(file)) || /\/language-[^/]*\.js$/.test(file));
    const later = ['inventory', 'insights', 'stock', 'day', 'money', ...['scan', 'recognition'].filter((x) => brand.features[x])];
    const laterTexts = (await Promise.all(later.map((folder) => catalogueTexts(folder, language)))).flat();
    const isTheirs = (text) => theirs.some((other) => other.includes(text));
    for (const text of laterTexts.filter((x) => plain(x) && x.includes(' ') && !isTheirs(x))) {
      if (!portalScripts.some((script) => script.text.includes(text))) {
        problems.push(`the portal has no text "${text}" (${language})`);
      } else if (portalStart.some((script) => script.text.includes(text))) {
        problems.push(`the portal's start loads the text "${text}" (${language})`);
      }
    }
    const others = (await Promise.all(['core', ...Object.keys(featureParts)].filter((x) => !later.includes(x)).map((folder) => catalogueTexts(folder, language)))).flat();
    for (const text of others.filter((x) => plain(x) && x.includes(' ') && !isTheirs(x) && !laterTexts.some((other) => other.includes(x)))) {
      if (portalScripts.some((script) => script.text.includes(text))) {
        problems.push(`the portal has the first app's text "${text}" (${language})`);
      }
    }
  }
  for (const file of readdirSync(businessPublicDir(name, brand.business))) {
    const icon = readFileSync(join(businessPublicDir(name, brand.business), file));
    if (!readFileSync(join(dist, businessFolder, file)).equals(icon)) {
      problems.push(`${businessFolder}/${file} is not the one in brand/${name}/${brand.business.icon}`);
    }
    if (icon.equals(readFileSync(join(brandPublicDir(name), file)))) {
      problems.push(`${businessFolder}/${file} is the icon of the first app`);
    }
  }
}

for (const file of readdirSync(brandPublicDir(name))) {
  const built = readFileSync(join(dist, file));
  if (!built.equals(readFileSync(join(brandPublicDir(name), file)))) {
    problems.push(`${file} is not the one in brand/${name}/public`);
  }
  for (const other of others) {
    if (/\.(png|ico)$/.test(file) && built.equals(readFileSync(join(brandPublicDir(other), file)))) {
      problems.push(`${file} is the icon of brand ${other}`);
    }
  }
}

for (const other of others) {
  const { name: otherName, shortName, business } = loadBrand(other);
  for (const word of new Set([otherName, shortName, ...(business === undefined ? [] : [business.name, business.shortName])])) {
    for (const { file, text } of allTextFiles) {
      if (text.includes(word)) {
        problems.push(`${file} contains "${word}", the name of brand ${other}`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`check-brand: ${problems.join('; ')}`);
  process.exit(1);
}
console.log(`check-brand: OK (${dist}: only brand ${name}, "${brand.name}")`);
