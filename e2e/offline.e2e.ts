/// <reference lib="dom" />
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { setOffline, test } from './offline.ts';

// CM-108: offline.ts keeps every request from the server, also while a page reloads. Measured with the page below in
// Chromium 159: with `context.setOffline(true)` alone the server got a request in 27 of 400 reloads (the first test failed
// 20 times in 20), with `context.route()` alone in 1 of 400.

/** Sends without a pause, also when it is going away. The service worker answers its reloads, as that of the app does. */
const html = `<!doctype html><title>sender</title><script>
  const send = () => fetch('/api/send', { method: 'POST' }).then((x) => x.ok, () => false);
  const loop = async () => { for (;;) { await send(); await new Promise((next) => setTimeout(next, 1)); } };
  for (let i = 0; i < 3; i++) void loop();
  addEventListener('pagehide', () => void send());
</script>`;
const worker = `
  addEventListener('install', () => skipWaiting());
  addEventListener('activate', (event) => event.waitUntil(clients.claim()));
  addEventListener('fetch', (event) => {
    if (event.request.mode === 'navigate') {
      event.respondWith(new Response(${JSON.stringify(html)}, { headers: { 'content-type': 'text/html' } }));
    }
  });`;

/** Opens the page above on a server of its own; `arrived` counts all that this server is asked for. */
async function openSender(page: Page): Promise<{ readonly arrived: () => number; readonly close: () => void }> {
  let count = 0;
  const server = createServer((request, response) => {
    count += 1;
    const isWorker = request.url === '/sw.js';
    response.setHeader('content-type', isWorker ? 'text/javascript' : 'text/html');
    response.end(isWorker ? worker : html);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // from now on the service worker serves the page
  return {
    arrived: () => count,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}

async function nothingArrives(page: Page, reloads: number, goOffline: (context: BrowserContext) => Promise<void>): Promise<void> {
  const { arrived, close } = await openSender(page);
  try {
    const online = arrived();
    await expect.poll(arrived).toBeGreaterThan(online + 10);

    await goOffline(page.context());
    await page.waitForTimeout(100); // what had arrived by then is counted
    const before = arrived();
    for (let i = 1; i <= reloads; i++) {
      await page.reload();
      await page.waitForTimeout(30);
      expect(arrived() - before, `requests that arrived by reload ${i}`).toBe(0);
    }

    await setOffline(page.context(), false);
    await expect.poll(arrived).toBeGreaterThan(before + 10);
  } finally {
    close();
  }
}

test('offline, no request arrives during 100 reloads', async ({ page }) => {
  await nothingArrives(page, 100, (context) => setOffline(context, true));
});

test('offline, no request arrives even when the browser lets all of them through', async ({ page }) => {
  await nothingArrives(page, 10, async (context) => {
    await setOffline(context, true);
    await context.setOffline(false); // only the browser's own offline mode
    expect(await page.evaluate(() => navigator.onLine)).toBe(true);
  });
});
