/// <reference lib="dom" />
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, createHousehold, openLists, origin, person, signIn } from './accountPages.ts';
import { plainJpeg } from './cameraPhoto.ts';
import { writePhotoVideo } from './fakeCamera.ts';
import { textProblems } from './textProblems.ts';

// CM-121: the buttons open the camera in the app at once; barcodes in it: scanCamera.e2e.ts. A generated video of 2592 by 1944 is Chromium's camera; the
// photo goes through the real gateway and InventoryService to RecognitionService, whose fake engine takes
// everything that is bought for a cart with two products, one of them a guess, and sees "Sample milk" in two places of
// every shelf. At 360 px in every language.
// CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory || !features.recognition, 'this brand has photo recognition switched off');
test.skip(!process.env.CHECKME_E2E_RECOGNITION, 'InventoryService or RecognitionService is not checked out');

test.use({
  launchOptions: [
    async ({ browserName }, use) => {
      expect(browserName).toBe('chromium');
      const dir = mkdtempSync(join(tmpdir(), 'checkme-camera.'));
      const video = join(dir, 'receipt.y4m');
      writePhotoVideo(video);
      await use({
        args: [
          '--use-fake-ui-for-media-stream', // allows the camera; headless Chromium refuses it without
          '--use-fake-device-for-media-stream',
          `--use-file-for-fake-video-capture=${video}`,
        ],
      });
      rmSync(dir, { recursive: true, force: true });
    },
    { scope: 'worker' },
  ],
});

const languages = {
  en: {
    bought: 'Scan',
    photoOnly: 'Scan a receipt or cart',
    shelf: 'Find on the shelf',
    picture: 'Camera picture',
    take: 'Take a photo',
    choose: 'Choose a photo',
    another: 'Another photo',
    privacy: 'What happens to the photo',
    close: 'Close',
    check: 'Is this right?',
    confirm: 'Confirm (1)',
    fromCamera: 'Photo from the camera',
  },
  bg: {
    bought: 'Сканирай',
    photoOnly: 'Сканирай бон или количка',
    shelf: 'Намери на рафта',
    picture: 'Картина от камерата',
    take: 'Направи снимка',
    choose: 'Избери снимка',
    another: 'Друга снимка',
    privacy: 'Какво става със снимката',
    close: 'Затвори',
    check: 'Така ли е?',
    confirm: 'Потвърди (1)',
    fromCamera: 'Снимка от камерата',
  },
  es: {
    bought: 'Escanear',
    photoOnly: 'Escanear ticket o carrito',
    shelf: 'Buscar en el estante',
    picture: 'Imagen de la cámara',
    take: 'Hacer una foto',
    choose: 'Elegir una foto',
    another: 'Otra foto',
    privacy: 'Qué pasa con la foto',
    close: 'Cerrar',
    check: '¿Es correcto?',
    confirm: 'Confirmar (1)',
    fromCamera: 'Foto de la cámara',
  },
} as const;
type Words = (typeof languages)[keyof typeof languages];

/** A household's list with one item, in this language. */
async function openList(page: Page, language: string): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await signIn(page, person('Cam'));
  await createHousehold(page, 'Home');
  await openLists(page);
  await button(page, 'New list').click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Groceries');
  await button(page, 'Create').click();
  await page.getByLabel('Add or search').fill('Sample tea');
  await page.getByLabel('Add or search').press('Enter');
  await expect(page.getByRole('checkbox', { name: 'Sample tea' })).not.toBeChecked();
  await page.evaluate((chosen) => localStorage.setItem('checkme.language', chosen), language);
  await page.reload();
}

interface Watched {
  /** Every camera stream the page has opened, to see that none stays open. */
  readonly streams: MediaStream[];
  /** Of every photo that was sent; Playwright does not show a body with a file in it. */
  readonly photos: { mode: unknown; width: number; height: number }[];
}
const watch = (page: Page) =>
  page.addInitScript(() => {
    const { streams, photos }: Watched = { streams: [], photos: [] };
    Object.assign(window, { streams, photos });
    const send = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'POST' && request.url.endsWith('/api/recognition')) {
        const body = await request.clone().formData();
        const { width, height } = await createImageBitmap(body.get('image') as File);
        photos.push({ mode: body.get('mode'), width, height });
      }
      return send(request);
    };
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await open(constraints);
      streams.push(stream);
      return stream;
    };
  });
const openStreams = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { streams } = window as unknown as Watched;
    return streams.filter((stream) => stream.getTracks().some((track) => track.readyState === 'live')).length;
  });

for (const [language, t] of Object.entries(languages) as [string, Words][]) {
  test(`one tap opens the camera, and the shutter leads to what was bought in ${language}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    await watch(page);
    const fits = async (step: string): Promise<void> => {
      const shots = process.env.CHECKME_E2E_SHOTS;
      if (shots !== undefined) {
        await page.waitForTimeout(400); // animations
        await page.screenshot({ path: `${shots}/${language}-camera-${step}.png` });
      }
      await expect(async () => expect(await textProblems(page)).toEqual([])).toPass({ timeout: 3_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${step}: wider than the screen`).toBe(360);
    };
    let checks = 0;
    page.on('request', (request) => {
      checks += request.url().endsWith('/api/capabilities') ? 1 : 0;
    });
    await openList(page, language);

    await button(page, t.bought).click();
    const camera = page.getByRole('dialog', { name: features.scan ? t.bought : t.photoOnly });
    const shutter = button(page, t.take);
    await expect(shutter).toBeEnabled();
    await expect(shutter).toBeFocused();
    const picture = camera.getByLabel(t.picture);
    expect(await picture.evaluate((x: HTMLVideoElement) => [x.videoWidth, x.videoHeight])).toEqual([2592, 1944]);
    expect(await camera.evaluate((x) => [x.clientWidth, x.clientHeight])).toEqual([360, 740]);
    for (const name of [t.take, t.choose, t.close, t.privacy]) {
      await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    }
    await fits('1-live');
    await button(page, t.privacy).click();
    await fits('2-privacy');
    await expect(shutter).toBeInViewport({ ratio: 1 });
    await button(page, t.privacy).click();

    // With the keyboard alone.
    await shutter.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: t.check });
    await expect(sheet.getByRole('checkbox', { name: /^Sample/ })).toHaveCount(2);
    expect(await openStreams(page)).toBe(0);
    await fits('3-sheet');
    expect(await page.evaluate(() => (window as unknown as Watched).photos)).toEqual([{ mode: 'auto', width: 2048, height: 1536 }]);
    await sheet.getByRole('button', { name: t.confirm }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // The next time nothing is asked for, and Back and "Close" let go of the camera.
    await expect.poll(() => checks).toBeGreaterThan(1); // the one after the photo
    const before = checks;
    await button(page, t.bought).click();
    await expect(shutter).toBeEnabled();
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await openStreams(page)).toBe(0);
    await button(page, t.bought).click();
    await expect(shutter).toBeEnabled();
    await button(page, t.close).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await openStreams(page)).toBe(0);
    expect(checks).toBe(before);

    // On a shelf, "Another photo" goes back to the camera, and Back from there to the marks.
    const entry = page.getByRole('search').getByRole('textbox');
    await entry.fill('Sample milk');
    await entry.press('Enter');
    await expect(page.getByRole('checkbox', { name: 'Sample milk' })).not.toBeChecked();
    await button(page, t.shelf).click();
    await fits('4-shelf');
    await shutter.click();
    const shelf = page.getByRole('dialog', { name: t.shelf });
    await expect(shelf.getByRole('button', { name: t.another })).toBeVisible();
    await fits('5-shelf-read');
    await button(page, t.another).click();
    await expect(shutter).toBeEnabled();
    await page.goBack();
    await expect(shelf.getByRole('button', { name: t.another })).toBeVisible();
    expect(await openStreams(page)).toBe(0);
    await context.close();
  });
}

test('on plain http the tap opens the camera of a phone', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await openList(page, 'en');
  await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }));
  await page.reload();
  const own = page.waitForEvent('filechooser');
  await button(page, 'Scan').tap();
  const chooser = await own;
  expect(await chooser.element().getAttribute('capture')).toBe('environment');
  await chooser.setFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: await plainJpeg(page, 'white', 900, 1600) });
  await expect(page.getByRole('dialog', { name: 'Is this right?' }).getByRole('checkbox', { name: /^Sample/ })).toHaveCount(2);
  await context.close();
});

test('a camera that the browser refuses: how to allow it, and the gallery', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
  const page = await context.newPage();
  await openList(page, 'en');
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  await page.reload();
  await button(page, 'Scan').click();
  await expect(page.getByRole('alert')).toContainText('To allow it, tap the icon next to the address');
  const gallery = page.waitForEvent('filechooser');
  await button(page, 'Choose a photo').click();
  await (await gallery).setFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: await plainJpeg(page, 'white', 900, 1600) });
  await expect(page.getByRole('dialog', { name: 'Is this right?' })).toBeVisible();
  await context.close();
});
