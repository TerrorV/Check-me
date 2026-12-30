// Draws a brand's icon files from its SVG source (CM-074): brand/<name>/icon.svg becomes logo192.png,
// logo512.png and favicon.ico in brand/<name>/public/. Run it after changing the SVG and commit the result;
// builds and check.sh only use the committed files. A brand with a portal for businesses (CM-135) has a second source,
// brand/<name>/<business.icon>.svg, whose files go into the folder of that name. Needs Playwright's Chromium (scripts/e2e.sh installs it).
// Usage: node scripts/make-icons.mjs <brand>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { chromium } from '@playwright/test';
import { brandNames } from '../brand/brand.ts';

const name = process.argv[2];
if (name === undefined || !brandNames().includes(name)) {
  console.error(`usage: node scripts/make-icons.mjs <brand>   (brands: ${brandNames().join(', ')})`);
  process.exit(2);
}
const folder = join(import.meta.dirname, '../brand', name);
const { business } = JSON.parse(readFileSync(join(folder, 'brand.json'), 'utf8'));
const sources = [
  { source: join(folder, 'icon.svg'), target: join(folder, 'public') },
  ...(business === undefined ? [] : [{ source: join(folder, `${business.icon}.svg`), target: join(folder, business.icon) }]),
].filter(({ source }) => existsSync(source)); // a brand can have icons from elsewhere
if (sources.length === 0) {
  console.error(`make-icons: ${folder} has no SVG to draw from`);
  process.exit(1);
}

const browser = await chromium.launch();
const page = await browser.newPage();

let svg = '';

/** The SVG as a PNG of size x size; `zoom` enlarges it around the centre, `radius` rounds the corners (share of the size). */
async function draw(size, { zoom = 1, radius = 0 } = {}) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>body{margin:0}div{width:${size}px;height:${size}px;overflow:hidden;border-radius:${radius * 100}%}` +
      `img{display:block;width:100%;height:100%;transform:scale(${zoom})}</style><div><img src="${svg}"></div>`,
  );
  await page.locator('img').evaluate((img) => img.decode());
  return page.screenshot({ omitBackground: true });
}

/** An .ico file with PNG images inside. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4); // colour planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

for (const { source, target } of sources) {
  svg = `data:image/svg+xml;base64,${readFileSync(source).toString('base64')}`;
  mkdirSync(target, { recursive: true });
  for (const size of [192, 512]) {
    writeFileSync(join(target, `logo${size}.png`), await draw(size));
  }
  // No mask crops a favicon: without most of the margin the picture stays readable in a browser tab.
  const favicons = [];
  for (const size of [16, 32, 48]) {
    favicons.push({ size, png: await draw(size, { zoom: 1.25, radius: 0.2 }) });
  }
  writeFileSync(join(target, 'favicon.ico'), ico(favicons));
  console.log(`make-icons: ${basename(source)} -> logo192.png, logo512.png and favicon.ico in ${target}`);
}
await browser.close();
