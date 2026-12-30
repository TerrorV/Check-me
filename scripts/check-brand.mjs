// Checks that a build carries one brand (CM-070): its name, description, language, colours and icons are
// in the output, and no other brand's name or icons are. And it carries the brand's features only
// (CM-071): the chunks, code and texts of a feature that is switched off are not in the output, in any language (CM-076).
// Usage: node scripts/check-brand.mjs <distDir> <brand>   Exits 1 with the reasons on failure.
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brandManifest, brandNames, brandPublicDir, escapeHtml, loadBrand } from '../brand/brand.ts';

const [dist, name] = process.argv.slice(2);
if (dist === undefined || name === undefined) {
  console.error('usage: node scripts/check-brand.mjs <distDir> <brand>');
  process.exit(2);
}

const brand = loadBrand(name);
const others = brandNames().filter((x) => x !== name);
const problems = [];
const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name));
const textFiles = files
  .filter((file) => /\.(html|js|css|webmanifest|txt)$/.test(file))
  .map((file) => ({ file, text: readFileSync(file, 'utf8') }));

const html = readFileSync(join(dist, 'index.html'), 'utf8');
for (const part of [
  `<title>${escapeHtml(brand.name)}</title>`,
  `<html lang="${escapeHtml(brand.language)}">`,
  `<meta name="description" content="${escapeHtml(brand.description)}" />`,
  `<meta name="theme-color" content="${brand.colors.statusBar}" />`,
]) {
  if (!html.includes(part)) {
    problems.push(`index.html has no ${part}`);
  }
}

const manifest = JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8'));
for (const [key, value] of Object.entries(brandManifest(brand))) {
  if (JSON.stringify(manifest[key]) !== JSON.stringify(value)) {
    problems.push(`manifest ${key} is ${JSON.stringify(manifest[key])}, not ${JSON.stringify(value)}`);
  }
}

// The app's own scripts: product name and theme colours.
const scripts = textFiles.filter(({ file }) => file.endsWith('.js')).map(({ text }) => text);
const main = (color) => (typeof color === 'string' ? color : color.main);
const palettes = [brand.colors.light, brand.colors.dark].filter((palette) => palette !== null);
for (const value of [brand.name, ...palettes.flatMap((palette) => [main(palette.primary), main(palette.secondary)])]) {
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
for (const language of languages) {
  const chunk = textFiles.find(({ file }) => new RegExp(`/language-${language}-[^/]*\\.js$`).test(file))?.text;
  if (chunk === undefined) {
    problems.push(`there is no file language-${language}-*.js`);
    continue;
  }
  const core = await catalogueTexts('core', language);
  // Quotes may be escaped in the output, so texts with quotes are not looked for.
  const plain = (text) => !/['"`\\]/.test(text);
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
  for (const feature of features) {
    // A single word can be part of another text, and so can "Try again"; two features can also have the same one.
    const isUsed = (text) => [...used].some((other) => other.includes(text));
    const wanted = (text) => plain(text) && text.includes(' ') && (brand.features[feature] || !isUsed(text));
    for (const text of (await catalogueTexts(feature, language)).filter(wanted)) {
      if (brand.features[feature] ? !chunk.includes(text) : scripts.some((script) => script.includes(text))) {
        problems.push(`${feature} is ${brand.features[feature] ? 'on, but there is no' : 'off, but there is a'} text "${text}" (${language})`);
      }
    }
  }
  // The texts of "Insights" load with that page of the inventory: nothing that a start loads has them (CM-127).
  const atStart = textFiles.filter(({ file }) => html.includes(basename(file)) || /\/language-[^/]*\.js$/.test(file)).map(({ text }) => text);
  for (const text of (await catalogueTexts('insights', language)).filter((x) => plain(x) && x.includes(' ') && ![...used].some((other) => other.includes(x)))) {
    if (scripts.some((script) => script.includes(text)) !== brand.features.inventory) {
      problems.push(`inventory is ${brand.features.inventory ? 'on, but there is no' : 'off, but there is a'} text "${text}" (${language})`);
    } else if (atStart.some((script) => script.includes(text))) {
      problems.push(`the start loads the text "${text}" of "Insights" (${language})`);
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
  const { name: otherName, shortName } = loadBrand(other);
  for (const word of new Set([otherName, shortName])) {
    for (const { file, text } of textFiles) {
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
