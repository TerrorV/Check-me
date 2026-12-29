/// <reference lib="dom" />
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { atProvider, button, call, createHousehold, openLists, openPage, origin, person, signIn, storage } from './accountPages.ts';
import { plainJpeg } from './cameraPhoto.ts';
import { textProblems } from './textProblems.ts';

// CM-111: someone who has never used the app taps the photo button of their empty list and is led to a confirmed receipt:
// signing in and a household come one after the other, and nobody has to find a menu. CM-113: a key is not needed for the
// photos the plan includes, two a month here; when they are used up, the owner goes on with a key. With the real gateway,
// InventoryService and RecognitionService, whose fake engine takes every photo for a cart with the same two products, one of
// them a guess; at 360 px in every language. CHECKME_E2E_SHOTS=<folder> keeps a picture of every step.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory || !features.recognition, 'this brand has photo recognition switched off');
test.skip(!process.env.CHECKME_E2E_RECOGNITION, 'InventoryService or RecognitionService is not checked out');
test.use({ viewport: { width: 360, height: 740 } });

const languages = {
  en: {
    scan: 'Scan',
    open: 'Scan a receipt or cart',
    signIn: 'Photos are read for a household, so sign in first. Afterwards you come back to this list.',
    household: 'Name of the household',
    along: 'This list goes into it.',
    next: 'Continue',
    key: 'One thing is missing: a key for fake, the service that reads the photos.',
    keyField: 'New API key',
    saveKey: 'Save and check',
    usedUp: 'The included photos of this month are used up. There are new ones next month.',
    paid: 'A paid plan has more photos.',
    ownKey: 'Use my own key',
    close: 'Cancel',
    take: 'Take a photo',
    device: 'Photo from this device',
    check: 'Is this right?',
    confirm: 'Confirm (1)',
  },
  bg: {
    scan: 'Сканирай',
    open: 'Сканирай бон или количка',
    signIn: 'Снимките се разпознават за домакинство, затова първо влез в профила си. След това ще се върнеш в този списък.',
    household: 'Име на домакинството',
    along: 'Този списък ще бъде в него.',
    next: 'Продължи',
    key: 'Липсва само едно: ключ за fake, услугата, която разпознава снимките.',
    keyField: 'Нов API ключ',
    saveKey: 'Запази и провери',
    usedUp: 'Снимките, включени в плана за този месец, свършиха. От следващия месец ще има нови.',
    paid: 'В платения план има повече снимки.',
    ownKey: 'Използвай мой ключ',
    close: 'Отказ',
    take: 'Направи снимка',
    device: 'Снимка от това устройство',
    check: 'Така ли е?',
    confirm: 'Потвърди (1)',
  },
  es: {
    scan: 'Escanear',
    open: 'Escanear ticket o carrito',
    signIn: 'Las fotos se reconocen para un hogar, así que primero inicia sesión. Después volverás a esta lista.',
    household: 'Nombre del hogar',
    along: 'Esta lista pasará a ese hogar.',
    next: 'Continuar',
    key: 'Solo falta una cosa: una clave para fake, el servicio que reconoce las fotos.',
    keyField: 'Nueva clave API',
    saveKey: 'Guardar y comprobar',
    usedUp: 'Se han agotado las fotos incluidas de este mes. El mes que viene habrá nuevas.',
    paid: 'Un plan de pago tiene más fotos.',
    ownKey: 'Usar mi propia clave',
    close: 'Cancelar',
    take: 'Hacer una foto',
    device: 'Foto de este dispositivo',
    check: '¿Es correcto?',
    confirm: 'Confirmar (1)',
  },
} as const;
const newKey = 'sk-e2e-0123456789-WXYZ';

for (const [language, t] of Object.entries(languages)) {
  test(`a new user gets from an empty list to a confirmed receipt in ${language}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    await context.addInitScript((chosen) => localStorage.setItem('checkme.language', chosen), language);
    const page: Page = await context.newPage();
    const fits = async (step: string): Promise<void> => {
      const shots = process.env.CHECKME_E2E_SHOTS;
      if (shots !== undefined) {
        await page.waitForTimeout(400); // animations
        await page.screenshot({ path: `${shots}/${language}-first-photo-${step}.png` });
      }
      await expect(async () => expect(await textProblems(page)).toEqual([])).toPass({ timeout: 3_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${step}: wider than the screen`).toBe(360);
    };

    await page.goto('/');
    await expect(page).toHaveURL(/#\/l\/[0-9a-f-]{36}$/);
    const { hash } = new URL(page.url());
    await page.evaluate(() => navigator.serviceWorker.ready);
    await fits('1-list');
    let taps = 1;
    await button(page, t.scan).click();
    /** What is missing is asked for in a dialog of its own. */
    const dialog = page.getByRole('dialog', { name: t.open });
    if (features.scan) {
      // The camera comes first, because barcodes need nothing of all this (CM-122).
      await expect(page.getByRole('dialog', { name: t.scan }).getByRole('alert')).toBeVisible();
      await fits('1b-camera');
      taps += 1; // this button, or the shutter
      await button(page, t.take).click();
    }

    await expect(dialog.getByText(t.signIn)).toBeVisible();
    await fits('2-sign-in');
    taps += 2; // the way to sign in, and the button on the provider's page
    await atProvider(page, person('Nora'));

    await dialog.getByLabel(t.household).fill('Home');
    await expect(dialog.getByText(t.along)).toBeVisible();
    await fits('3-household');
    taps += 1;
    await button(page, t.next).click();

    await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible(); // this browser has no camera; with one: camera.e2e.ts
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    await fits('4-photo');
    await expect(button(page, t.take)).toBeEnabled();
    taps += 1; // this button, or the shutter
    const picture = await plainJpeg(page, 'white', 900, 1600);
    await page.getByLabel(t.device).setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: picture });

    const sheet = page.getByRole('dialog', { name: t.check });
    await expect(sheet.getByRole('checkbox', { name: /^Sample/ })).toHaveCount(2);
    await fits('5-receipt');
    taps += 1;
    await sheet.getByRole('button', { name: t.confirm }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: 'Sample apples' })).toBeChecked();
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    await fits('6-done');
    expect(taps).toBe(features.scan ? 7 : 6);

    // The list is the household's now, and only its members open it.
    const { parties } = (await call(context, 'GET', '/accounts/v1/me')) as { parties: { id: string; name: string }[] };
    expect(parties.map((party) => party.name)).toEqual(['Home']);
    const documents = (await call(context, 'GET', `/accounts/v1/parties/${parties[0].id}/documents`)) as { id: string; access: string }[];
    expect(documents).toContainEqual(expect.objectContaining({ id: hash.slice('#/l/'.length), access: 'members' }));

    // Once it is set up, nothing comes in between, until the included photos are used up.
    // After the photo the app finds out by itself whether there is another one.
    await button(page, t.scan).click();
    const left = page.waitForResponse((response) => response.url().endsWith('/api/capabilities'));
    await page.getByLabel(t.device).setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: picture });
    await expect(sheet).toBeVisible();
    await (await left).finished();
    await sheet.getByRole('button', { name: t.close }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await button(page, t.scan).click();
    if (features.scan) {
      await button(page, t.take).click();
    }
    await expect(dialog.getByText(t.usedUp)).toBeVisible();
    await expect(dialog.getByText(t.paid)).toBeVisible();
    await fits('7-used-up');
    await button(page, t.ownKey).click();
    await expect(dialog.getByText(t.key)).toBeVisible();
    await dialog.getByLabel(t.keyField).fill(newKey);
    await fits('8-key');
    await button(page, t.saveKey).click();
    await expect(button(page, t.take)).toBeEnabled();
    await page.getByLabel(t.device).setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: picture });
    await expect(sheet.getByRole('checkbox', { name: /^Sample/ })).toHaveCount(2);
    expect(await storage(page)).not.toContain(newKey);
    await context.close();
  });
}

// CM-110: the list and the photo have different names for one product. The answers come through the whole chain: a
// provider (fakeProvider.ts), RecognitionService, InventoryService and the gateway.
/** A household's list with these items, and the photo dialog open on it. */
async function openPhotoDialog(browser: Browser, ...names: string[]): Promise<Page> {
  const page = await openPage(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, person('Olga'));
  const home = await createHousehold(page, 'Home');
  await call(page.context(), 'PUT', `/parties/${home}/inventory/api/recognition/settings`, {
    modes: { cart: { engine: 'provider', model: 'words' } },
    usesKey: 'own',
  });
  await openLists(page);
  await button(page, 'New list').click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Groceries');
  await button(page, 'Create').click();
  for (const name of names) {
    await page.getByLabel('Add or search').fill(name);
    await page.getByLabel('Add or search').press('Enter');
    await expect(page.getByRole('checkbox', { name })).not.toBeChecked();
  }
  await button(page, 'Scan').click();
  await expect(page.getByLabel('Photo from this device')).toBeAttached();
  return page;
}

test('the settings say how many included photos are left, and change to a key of one\'s own and back', async ({ browser }) => {
  const page = await openPage(browser);
  await signIn(page, person('Pavel'));
  await createHousehold(page, 'Home');
  await page.goto('/#/inventory/recognition');
  await expect(page.getByText('2 of 2 included photos are left this month.')).toBeVisible();
  await page.getByRole('radio', { name: 'My own key' }).click();
  const card = page.getByRole('region', { name: 'fake', exact: true });
  await card.getByRole('button', { name: 'Enter key' }).click();
  await card.getByLabel('New API key').fill(newKey);
  await button(page, 'Save and check').click();
  await expect(card.getByText('It works: fake answered.')).toBeVisible();
  await expect(page.getByText(/^Photos are still read with what is included/)).toHaveCount(0);
  await expect(page.getByText(/included photos are left/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'My own key' })).toBeChecked();
  await page.getByRole('radio', { name: 'Included' }).click();
  await expect(page.getByText('2 of 2 included photos are left this month.')).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.context().close();
});

/** Picks a photo of a receipt in the open dialog, and returns the sheet with what it shows. */
async function pickReceipt(page: Page): Promise<Locator> {
  const picture = await plainJpeg(page, 'white', 900, 1600);
  await page.getByLabel('Photo from this device').setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: picture });
  const sheet = page.getByRole('dialog', { name: 'Is this right?' });
  await expect(sheet).toBeVisible();
  return sheet;
}

/** What a photo of a receipt makes of such a list. */
async function photograph(browser: Browser, ...names: string[]): Promise<{ page: Page; sheet: Locator }> {
  const page = await openPhotoDialog(browser, ...names);
  return { page, sheet: await pickReceipt(page) };
}

test('a photo ticks off what the list calls by another name, with one tap', async ({ browser }) => {
  const { page, sheet } = await photograph(browser, 'тоалетна хартия', 'хляб');
  await expect(sheet.getByRole('list', { name: 'Tick these' }).getByRole('listitem')).toHaveText([
    'тоалетна хартия · 1 pcsIn the photo: Zewa Deluxe · 1 pcs',
  ]);
  await sheet.getByRole('button', { name: 'Confirm (2)' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const name of ['тоалетна хартия', 'Pampers гащи']) {
    await expect(page.getByRole('checkbox', { name })).toBeChecked();
  }
  await expect(page.getByRole('checkbox', { name: 'хляб' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Zewa' })).toHaveCount(0);
  await page.context().close();
});

// CM-120: the provider says "unsure" every time; InventoryService knows better after the first answer.
test('a photo asks when it is not sure, the answer ticks the item, and the next photo does not ask again', async ({ browser }) => {
  const { page, sheet } = await photograph(browser, 'памперси');
  const question = sheet.getByRole('group', { name: 'Is “Pampers гащи” your “памперси”?' });
  await expect(sheet.getByText('Your answer is remembered for the household.')).toBeVisible();
  await expect(sheet.getByRole('checkbox')).toHaveCount(1); // Zewa, to add
  await question.getByRole('button', { name: 'Yes' }).click();
  const remembered = page.waitForResponse((response) => response.url().endsWith('/inventory/api/recognition/answers'));
  await sheet.getByRole('button', { name: 'Confirm (2)' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await remembered).status()).toBe(204);
  const diapers = page.getByRole('checkbox', { name: 'памперси' });
  await expect(diapers).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Pampers' })).toHaveCount(0);

  // They are to get again.
  await diapers.click();
  await expect(diapers).not.toBeChecked();
  await button(page, 'Scan').click();
  await pickReceipt(page);
  await expect(sheet.getByRole('list', { name: 'Tick these' }).getByRole('checkbox', { name: 'памперси' })).toBeChecked();
  await expect(sheet.locator('[data-question]')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Confirm (1)' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(diapers).toBeChecked();
  await page.context().close();
});

// CM-116: the ways out of the photo dialog that are not a button of it.
test('Back closes the photo dialog and asks first when something was found', async ({ browser }) => {
  const { page, sheet } = await photograph(browser, 'хляб');
  const address = page.url();
  await page.mouse.click(180, 6);
  await expect(page.getByRole('dialog')).toHaveCount(1); // a tap beside it does nothing
  await page.goBack();
  await page.getByRole('alertdialog', { name: 'Discard this photo?' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await page.goBack();
  await button(page, 'Discard').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, 'Scan').click();
  await expect(page.getByLabel('Photo from this device')).toBeAttached();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'хляб' })).toBeVisible();
  expect(page.url()).toBe(address);
  await page.context().close();
});

test('a page that is loaded again while the camera is open asks for the photo again', async ({ browser }) => {
  const page = await openPhotoDialog(browser, 'хляб');
  const camera = page.waitForEvent('filechooser');
  await button(page, 'Take a photo').click();
  await camera;
  await page.reload();
  await expect(page.getByText('The photo did not arrive, because the page was loaded again meanwhile.')).toBeVisible();
  await button(page, 'Close').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'хляб' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.context().close();
});
