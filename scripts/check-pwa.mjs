// Checks that `npm run build` produced an installable app (CM-035): a web manifest that index.html
// links, and a service worker that precaches the app shell so the app starts offline.
// The portal for businesses in `business/` is a second one, with a service worker of its own (CM-135).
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

/** One of the two apps: the first in the folder itself, the portal for businesses in `business/`. Gives its service worker. */
function checkApp(folder) {
  const base = `/${folder}`;
  const html = read(`${folder}index.html`);
  if (html !== null && !html.includes(`rel="manifest" href="${base}manifest.webmanifest"`)) {
    problems.push(`${folder}index.html does not link ${base}manifest.webmanifest`);
  }

  // The barcode reader (src/scan/fallbackDetector.ts) is downloaded when a scan needs it (CM-061): the
  // scripts index.html loads must not contain it, nor may the service worker precache its 1 MB of WebAssembly.
  const linked = (pattern) => (html === null ? [] : [...html.matchAll(pattern)].map((m) => m[1]).filter((url) => url.startsWith(base)).map((url) => url.slice(base.length)));
  const eager = linked(/(?:src|href)="([^"]+\.js)"/g);
  for (const file of eager) {
    if (read(`${folder}${file}`)?.includes('zxing_reader')) {
      problems.push(`${folder}${file} contains the barcode reader; load it with import()`);
    }
  }

  const manifestText = read(`${folder}manifest.webmanifest`);
  const icons = [];
  if (manifestText !== null) {
    const manifest = JSON.parse(manifestText);
    for (const key of ['name', 'short_name', 'start_url', 'display']) {
      if (typeof manifest[key] !== 'string' || manifest[key] === '') {
        problems.push(`${folder}manifest has no ${key}`);
      }
    }
    for (const size of ['192x192', '512x512']) {
      const icon = (manifest.icons ?? []).find((x) => x.sizes === size);
      if (icon === undefined) {
        problems.push(`${folder}manifest has no ${size} icon`);
      } else {
        icons.push(icon.src);
      }
    }
  }

  const sw = read(`${folder}sw.js`);
  if (sw !== null) {
    const precached = new Set([...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]));
    const scripts = linked(/<script[^>]* src="([^"]+)"/g);
    const styles = linked(/<link rel="stylesheet"[^>]* href="([^"]+)"/g);
    if (scripts.length === 0) {
      problems.push(`${folder}index.html loads no script`);
    }
    for (const url of ['index.html', 'manifest.webmanifest', ...scripts, ...styles, ...icons]) {
      if (!precached.has(url)) {
        problems.push(`${folder}sw.js does not precache ${url}`);
      }
    }
    // The languages (src/i18n/load.ts) load on demand, and switching works offline (CM-076).
    const languages = readdirSync(join(dist, folder, 'assets')).filter((file) => /^language-.*\.js$/.test(file));
    if (languages.length < 2) {
      problems.push(`${folder}there are no chunks per language`);
    }
    for (const url of languages.map((file) => `assets/${file}`)) {
      if (!precached.has(url)) {
        problems.push(`${folder}sw.js does not precache ${url}`);
      }
      if (eager.includes(url)) {
        problems.push(`${folder}index.html loads ${url}; load it with import()`);
      }
    }
    for (const url of precached) {
      if (url.endsWith('.wasm')) {
        problems.push(`${folder}sw.js precaches ${url}`);
      }
    }
    if (!sw.includes('NavigationRoute')) {
      problems.push(`${folder}sw.js has no navigation fallback to index.html`);
    }
    // Each worker keeps to its own app: Workbox finds "outdated" caches by the address, and the portal's begins with that of
    // the first app, which would then delete it (CM-135).
    if (sw.includes('cleanupOutdatedCaches')) {
      problems.push(`${folder}sw.js deletes the caches of the other app`);
    }
  }
  return sw;
}

const sw = checkApp('');
// Signing in leaves the app for a page of the server; the worker must let that through (CM-097).
if (!sw?.includes('/^\\/accounts\\//')) {
  problems.push('sw.js answers /accounts/ with the app');
}
const hasPortal = existsSync(join(dist, 'business'));
if (hasPortal) {
  checkApp('business/');
  if (!sw?.includes('/^\\/business(\\/|$)/')) {
    problems.push('sw.js answers /business/ with the first app');
  }
  if (/url:"business\//.test(sw ?? '')) {
    problems.push('sw.js precaches the portal for businesses');
  }
}

if (problems.length > 0) {
  console.error(`check-pwa: ${problems.join('; ')}`);
  process.exit(1);
}
console.log(`check-pwa: OK (${dist}${hasPortal ? ' and its business/' : ''}: manifest, sw.js precaching the app shell)`);
