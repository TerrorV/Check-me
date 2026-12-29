/// <reference lib="dom" />
import { expect, test, type Browser, type FileChooser, type Locator, type Page } from '@playwright/test';
import { button, call, createHousehold, openPage, origin, person, signIn } from './accountPages.ts';
import { cameraMaker, cameraPhoto, placeBytes, plainJpeg, readJpeg, takenAt } from './cameraPhoto.ts';
import { newContext, setOffline } from './offline.ts';
import { textProblems } from './textProblems.ts';

// CM-104: the picture of an item (PLAN.md D24), made by a real browser and kept by the real API.

const shots = process.env.CHECKME_E2E_SHOTS;
const rows = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });
const small = (page: Page, name: string) => button(page, `Show the picture of ${name}`);

async function add(page: Page, name: string): Promise<void> {
  const field = page.getByLabel('Add or search');
  await field.fill(name);
  await field.press('Enter');
  await expect(rows(page, name)).toHaveCount(1);
}

const file = (buffer: Buffer) => ({ name: 'IMG_0001.jpg', mimeType: 'image/jpeg', buffer });

async function give(page: Page, name: string, photo: Buffer, from = 'Picture from the camera'): Promise<void> {
  await button(page, `Edit ${name}`).click();
  await page.getByLabel(from).setInputFiles(file(photo));
  await expect(page.getByRole('dialog').getByText(`The picture of ${name} is saved.`)).toBeVisible();
  await button(page, 'Save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** A list with milk on a phone. */
async function onPhone(browser: Browser): Promise<{ readonly page: Page; readonly listId: string }> {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto('/');
  await add(page, 'milk');
  return { page, listId: page.url().split('#/l/')[1] };
}

/** Opens the item, then the camera. */
async function openCamera(page: Page): Promise<FileChooser> {
  await button(page, 'Edit milk').tap();
  const camera = page.waitForEvent('filechooser');
  await button(page, 'Take a picture').tap();
  return camera;
}

/** The size of the picture of milk the server has; 0 for none. */
async function sizeOnServer(page: Page, listId: string): Promise<number> {
  const { request } = page.context();
  const { items } = (await (await request.get(`/api/v2/lists/${listId}`)).json()) as { items: { picture?: string }[] };
  const { picture } = items[0];
  return picture === undefined ? 0 : (await (await request.get(`/api/v2/lists/${listId}/pictures/${picture}`)).body()).length;
}

const besideDialog = (page: Page) => page.touchscreen.tap(180, 6);

/** The size and the colour in the middle of an image, once it is there. */
async function look(image: Locator): Promise<{ readonly size: string; readonly colour: string }> {
  await expect(image).toBeVisible();
  return image.evaluate(async (element) => {
    const img = element as HTMLImageElement;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.drawImage(img, img.naturalWidth / 2, img.naturalHeight / 2, 1, 1, 0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    const colour = red > 200 && green < 60 ? 'red' : blue > 200 && red < 60 ? 'blue' : `${red},${green},${blue}`;
    return { size: `${img.naturalWidth}x${img.naturalHeight}`, colour };
  });
}

test('a picture taken offline shows in a second browser after reconnecting, without place and camera data', async ({ browser }) => {
  const context = await newContext(browser);
  const page = await context.newPage();
  await page.goto('/');
  await add(page, 'milk');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const listId = page.url().split('#/l/')[1];
  const elsewhere = await (await browser.newContext()).newPage();
  await elsewhere.goto(`/#/l/${listId}`);
  await expect(rows(elsewhere, 'milk')).toHaveCount(1);

  const photo = await cameraPhoto(page, '#ff0000');
  // It is what it claims to be: with all that in it, and the browser turns it.
  expect(readJpeg(photo)).toMatchObject({ width: 4000, height: 3000 });
  expect(readJpeg(photo).segments.map((x) => x.marker)).toContain(0xe1);
  for (const secret of [Buffer.from('Exif'), Buffer.from(cameraMaker), Buffer.from(takenAt), ...placeBytes]) {
    expect(photo.includes(secret)).toBe(true);
  }

  await setOffline(context, true);
  await give(page, 'milk', photo);
  expect(await look(small(page, 'milk').locator('img'))).toEqual({ size: '960x1280', colour: 'red' });
  await page.reload();
  await small(page, 'milk').click();
  expect(await look(page.getByRole('dialog', { name: 'milk' }).getByRole('img'))).toEqual({ size: '960x1280', colour: 'red' });
  await button(page, 'Close').click();
  await expect(rows(page, 'milk')).not.toBeChecked();
  await expect(small(elsewhere, 'milk')).toHaveCount(0);

  const uploads: Buffer[] = [];
  context.on('request', (request) => {
    if (request.method() === 'PUT') {
      uploads.push(request.postDataBuffer() ?? Buffer.alloc(0));
    }
  });
  await setOffline(context, false);
  await expect(small(elsewhere, 'milk').locator('img')).toBeVisible();
  await small(elsewhere, 'milk').click();
  expect(await look(elsewhere.getByRole('dialog', { name: 'milk' }).getByRole('img'))).toEqual({ size: '960x1280', colour: 'red' });
  await button(elsewhere, 'Close').click();

  // What left the device, and what the server has.
  const { items } = (await (await context.request.get(`/api/v2/lists/${listId}`)).json()) as { items: { picture: string }[] };
  const stored = await (await context.request.get(`/api/v2/lists/${listId}/pictures/${items[0].picture}`)).body();
  expect(uploads).toHaveLength(1);
  const ownSegments = readJpeg(await plainJpeg(page, '#00ff00', 10, 10)).segments;
  for (const sent of [uploads[0], stored]) {
    const { segments, width, height } = readJpeg(sent);
    expect([width, height]).toEqual([960, 1280]);
    expect(segments).toEqual(ownSegments); // what the browser writes into any JPEG, such as its colour profile
    for (const secret of [Buffer.from('Exif'), Buffer.from(cameraMaker), Buffer.from(takenAt), ...placeBytes]) {
      expect(sent.includes(secret)).toBe(false);
    }
  }

  // Replaced in the second browser, then removed in the first one.
  await give(elsewhere, 'milk', await cameraPhoto(page, '#0000ff', 800, 600), 'Picture from this device');
  await expect.poll(async () => (await look(small(page, 'milk').locator('img'))).colour).toBe('blue');
  expect(await look(small(page, 'milk').locator('img'))).toEqual({ size: '600x800', colour: 'blue' }); // not enlarged
  expect((await context.request.get(`/api/v2/lists/${listId}/pictures/${items[0].picture}`)).status()).toBe(404);
  await button(page, 'Edit milk').click();
  await button(page, 'Remove picture').click();
  await button(page, 'Save').click();
  await expect(small(page, 'milk')).toHaveCount(0);
  await expect(small(elsewhere, 'milk')).toHaveCount(0);
});

// CM-116: only "Save" kept a picture, and nothing said so.
for (const [way, leave] of [
  ['a tap beside the dialog', besideDialog],
  ['Back', (page: Page) => page.goBack()],
] as const) {
  test(`a picture just taken is kept after ${way}`, async ({ browser }) => {
    const { page, listId } = await onPhone(browser);
    const address = page.url();
    await (await openCamera(page)).setFiles(file(await cameraPhoto(page, '#ff0000')));
    await expect(page.getByRole('dialog').getByText('The picture of milk is saved.')).toBeVisible();
    await leave(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(page.url()).toBe(address);
    await expect(button(page, 'Undo')).toBeVisible(); // on the list as well
    await page.reload();
    expect(await look(small(page, 'milk').locator('img'))).toEqual({ size: '960x1280', colour: 'red' });
    await expect.poll(() => sizeOnServer(page, listId)).toBeGreaterThan(1000);

    // Another one, and back to the first.
    await (await openCamera(page)).setFiles(file(await cameraPhoto(page, '#0000ff')));
    await expect(page.getByRole('dialog').getByText('The picture of milk is saved.')).toBeVisible();
    await leave(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await look(small(page, 'milk').locator('img'))).colour).toBe('blue');
    await button(page, 'Undo').tap();
    await expect.poll(async () => (await look(small(page, 'milk').locator('img'))).colour).toBe('red');

    // A name that was typed is asked about, and the dialog is still there after "no".
    await button(page, 'Edit milk').tap();
    await page.getByLabel('Name').fill('oat milk');
    await leave(page);
    await button(page, 'Keep editing').tap();
    await expect(page.getByLabel('Name')).toHaveValue('oat milk');
    await leave(page);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Save', exact: true }).tap();
    await expect(rows(page, 'oat milk')).toHaveCount(1);
    expect(page.url()).toBe(address);
    await page.context().close();
  });
}

test('a page that is loaded again while the camera is open says that the picture is lost', async ({ browser }) => {
  const { page, listId } = await onPhone(browser);
  await openCamera(page);
  await page.reload();
  const dialog = page.getByRole('dialog', { name: 'Edit item' });
  await expect(dialog.getByText('The picture did not arrive, because the page was loaded again meanwhile.')).toBeVisible();
  await expect(dialog.getByLabel('Name')).toHaveValue('milk');
  const camera = page.waitForEvent('filechooser');
  await button(page, 'Take a picture').tap();
  await (await camera).setFiles(file(await cameraPhoto(page, '#ff0000')));
  await expect(dialog.getByText('The picture of milk is saved.')).toBeVisible();
  await page.goBack(); // the dialog's place in the history has outlived the reload
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(rows(page, 'milk')).toHaveCount(1);
  await page.reload();
  await expect(small(page, 'milk').locator('img')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => sizeOnServer(page, listId)).toBeGreaterThan(1000);
  await page.context().close();
});

test('a picture full of detail is made small enough for the server', async ({ page }) => {
  await page.goto('/');
  await add(page, 'gravel');
  const noise = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2000;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    const image = context.createImageData(2000, 2000);
    for (let i = 0; i < image.data.length; i += 1) {
      image.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL('image/jpeg', 1).split(',')[1];
  });
  const answer = page.waitForResponse((response) => response.request().method() === 'PUT');
  await give(page, 'gravel', Buffer.from(noise, 'base64'));
  expect((await answer).status()).toBe(201);
  expect((await answer).request().postDataBuffer()?.length).toBeLessThanOrEqual(1_048_576);
});

test('works on a list of the device only, without a request, and is copied to a household with it', async ({ browser }) => {
  const ana = person('Ana');
  const elsewhere = await openPage(browser);
  await signIn(elsewhere, ana);
  await createHousehold(elsewhere, 'Our home');

  const page = await openPage(browser);
  const asked: string[] = [];
  page.context().on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) {
      asked.push(request.url());
    }
  });
  await add(page, 'milk');
  await give(page, 'milk', await cameraPhoto(page, '#ff0000'));
  await page.reload();
  expect(await look(small(page, 'milk').locator('img'))).toEqual({ size: '960x1280', colour: 'red' });
  const listId = page.url().split('#/l/')[1];
  expect(asked).toEqual([]);

  await signIn(page, ana);
  await button(page, 'Copy').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await look(small(page, 'milk').locator('img'))).toEqual({ size: '960x1280', colour: 'red' });
  await elsewhere.goto(`/#/l/${listId}`);
  expect(await look(small(elsewhere, 'milk').locator('img'))).toEqual({ size: '960x1280', colour: 'red' });

  // Only members see it.
  const { items } = (await call(page.context(), 'GET', `/api/v2/lists/${listId}`)) as { items: { picture: string }[] };
  const stranger = await browser.newContext({ baseURL: origin });
  expect((await stranger.request.get(`/api/v2/lists/${listId}/pictures/${items[0].picture}`)).status()).toBe(401);
});

for (const { code, edit, fromCamera, save, show } of [
  { code: 'en', edit: 'Edit', fromCamera: 'Picture from the camera', save: 'Save', show: 'Show the picture of' },
  { code: 'bg', edit: 'Редактирай', fromCamera: 'Снимка от камерата', save: 'Запази', show: 'Покажи снимката на' },
  { code: 'es', edit: 'Editar', fromCamera: 'Foto de la cámara', save: 'Guardar', show: 'Ver la foto de' },
]) {
  test(`pictures fit a 360 px screen in ${code}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    await context.addInitScript((language) => localStorage.setItem('checkme.language', language), code);
    const page = await context.newPage();
    const fits = async (name: string): Promise<void> => {
      await page.waitForTimeout(400); // the dialog has faded in or out
      if (shots !== undefined && shots !== '') {
        await page.screenshot({ path: `${shots}/picture-${name}-${code}.png` });
      }
      expect(await textProblems(page)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    };
    await page.goto('/');
    const field = page.getByRole('combobox').or(page.getByRole('textbox')).first();
    const long = 'Strawberryraspberryblackcurrantjam';
    for (const name of [long, 'milk']) {
      await field.fill(name);
      await field.press('Enter');
      await expect(rows(page, name)).toHaveCount(1);
    }
    await button(page, `${edit} ${long}`).click();
    await page.getByLabel(fromCamera).setInputFiles(file(await cameraPhoto(page, '#ff0000')));
    await expect(page.getByRole('dialog').getByRole('img')).toBeVisible();
    await fits('edit');
    await page.getByRole('dialog').getByRole('textbox').first().fill(`${long}s`);
    await page.mouse.click(180, 6);
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await fits('unsaved');
    await page.goBack();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await page.getByRole('dialog').getByRole('textbox').first().fill(long);
    await page.goBack();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.MuiSnackbar-root')).toBeVisible();
    await fits('kept');
    await button(page, `${edit} ${long}`).click();
    await button(page, save).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button(page, `${show} ${long}`).locator('img')).toBeVisible();
    await fits('list');
    await button(page, `${show} ${long}`).click();
    await expect(page.getByRole('dialog').getByRole('img')).toBeVisible();
    await fits('large');
  });
}
