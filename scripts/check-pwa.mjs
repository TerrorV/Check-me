// Checks that `npm run build` produced an installable app (CM-035): a web manifest that index.html
// links, and a service worker that precaches the app shell so the app starts offline.
// Usage: node scripts/check-pwa.mjs [distDir]   (default dist). Exits 1 with the reasons on failure.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const problems = [];
const read = (file) => {
  const path = join(dist, file);
  if (!existsSync(path)) {
    problems.push(`${path} is missing`);
    return null;
  }
  return readFileSync(path, 'utf8');
};

const html = read('index.html');
if (html !== null && !html.includes('rel="manifest" href="/manifest.webmanifest"')) {
  problems.push('index.html does not link /manifest.webmanifest');
}

// The barcode reader (src/scan/fallbackDetector.ts) is downloaded when a scan needs it (CM-061): the
// scripts index.html loads must not contain it, nor may the service worker precache its 1 MB of WebAssembly.
const eager = html === null ? [] : [...html.matchAll(/(?:src|href)="\/([^"]+\.js)"/g)].map((m) => m[1]);
for (const file of eager) {
  if (read(file)?.includes('zxing_reader')) {
    problems.push(`${file} contains the barcode reader; load it with import()`);
  }
}

const manifestText = read('manifest.webmanifest');
const icons = [];
if (manifestText !== null) {
  const manifest = JSON.parse(manifestText);
  for (const key of ['name', 'short_name', 'start_url', 'display']) {
    if (typeof manifest[key] !== 'string' || manifest[key] === '') {
      problems.push(`manifest has no ${key}`);
    }
  }
  for (const size of ['192x192', '512x512']) {
    const icon = (manifest.icons ?? []).find((x) => x.sizes === size);
    if (icon === undefined) {
      problems.push(`manifest has no ${size} icon`);
    } else {
      icons.push(icon.src);
    }
  }
}

const sw = read('sw.js');
if (sw !== null) {
  const precached = new Set([...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]));
  const scripts = html === null ? [] : [...html.matchAll(/<script[^>]* src="\/([^"]+)"/g)].map((m) => m[1]);
  const styles = html === null ? [] : [...html.matchAll(/<link rel="stylesheet"[^>]* href="\/([^"]+)"/g)].map((m) => m[1]);
  if (scripts.length === 0) {
    problems.push('index.html loads no script');
  }
  for (const url of ['index.html', 'manifest.webmanifest', ...scripts, ...styles, ...icons]) {
    if (!precached.has(url)) {
      problems.push(`sw.js does not precache ${url}`);
    }
  }
  // The languages (src/i18n/load.ts) load on demand, and switching works offline (CM-076).
  const languages = readdirSync(join(dist, 'assets')).filter((file) => /^language-.*\.js$/.test(file));
  if (languages.length < 2) {
    problems.push('there are no chunks per language');
  }
  for (const url of languages.map((file) => `assets/${file}`)) {
    if (!precached.has(url)) {
      problems.push(`sw.js does not precache ${url}`);
    }
    if (eager.includes(url)) {
      problems.push(`index.html loads ${url}; load it with import()`);
    }
  }
  for (const url of precached) {
    if (url.endsWith('.wasm')) {
      problems.push(`sw.js precaches ${url}`);
    }
  }
  if (!sw.includes('NavigationRoute')) {
    problems.push('sw.js has no navigation fallback to index.html');
  }
  // Signing in leaves the app for a page of the server; the worker must let that through (CM-097).
  if (!sw.includes('/^\\/accounts\\//')) {
    problems.push('sw.js answers /accounts/ with the app');
  }
}

if (problems.length > 0) {
  console.error(`check-pwa: ${problems.join('; ')}`);
  process.exit(1);
}
console.log(`check-pwa: OK (${dist}: manifest, sw.js precaching the app shell)`);
