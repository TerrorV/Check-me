/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { atProvider, button, call, origin, person, storage } from './accountPages.ts';
import { plainJpeg } from './cameraPhoto.ts';
import { textProblems } from './textProblems.ts';

// CM-111: someone who has never used the app taps the photo button of their empty list and is led to a confirmed receipt:
// signing in, a household and the key come one after the other, and nobody has to find a menu. With the real gateway,
// InventoryService and RecognitionService, whose fake engine sees the same three products on every receipt; at 360 px in
// every language. CHECKME_E2E_SHOTS=<folder> keeps a picture of every step.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory || !features.recognition, 'this brand has photo recognition switched off');
test.skip(!process.env.CHECKME_E2E_RECOGNITION, 'InventoryService or RecognitionService is not checked out');
test.use({ viewport: { width: 360, height: 740 } });

const languages = {
  en: {
    open: 'Scan a receipt or cart',
    signIn: 'Photos are read for a household, so sign in first. Afterwards you come back to this list.',
    household: 'Name of the household',
    along: 'This list goes into it.',
    next: 'Continue',
    key: 'One thing is missing: a key for fake, the service that reads the photos.',
    keyField: 'New API key',
    saveKey: 'Save and check',
    receipt: 'Receipt',
    device: 'Photo from this device',
    check: 'Is this right?',
    confirm: 'Confirm (3)',
  },
  bg: {
    open: 'Сканирай бон или количка',
    signIn: 'Снимките се разпознават за домакинство, затова първо влез в профила си. След това ще се върнеш в този списък.',
    household: 'Име на домакинството',
    along: 'Този списък ще бъде в него.',
    next: 'Продължи',
    key: 'Липсва само едно: ключ за fake, услугата, която разпознава снимките.',
    keyField: 'Нов API ключ',
    saveKey: 'Запази и провери',
    receipt: 'Касов бон',
    device: 'Снимка от това устройство',
    check: 'Така ли е?',
    confirm: 'Потвърди (3)',
  },
  es: {
    open: 'Escanear ticket o carrito',
    signIn: 'Las fotos se reconocen para un hogar, así que primero inicia sesión. Después volverás a esta lista.',
    household: 'Nombre del hogar',
    along: 'Esta lista pasará a ese hogar.',
    next: 'Continuar',
    key: 'Solo falta una cosa: una clave para fake, el servicio que reconoce las fotos.',
    keyField: 'Nueva clave API',
    saveKey: 'Guardar y comprobar',
    receipt: 'Ticket',
    device: 'Foto de este dispositivo',
    check: '¿Es correcto?',
    confirm: 'Confirmar (3)',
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
    await button(page, t.open).click();
    const dialog = page.getByRole('dialog', { name: t.open });

    await expect(dialog.getByText(t.signIn)).toBeVisible();
    await fits('2-sign-in');
    taps += 2; // the way to sign in, and the button on the provider's page
    await atProvider(page, person('Nora'));

    await dialog.getByLabel(t.household).fill('Home');
    await expect(dialog.getByText(t.along)).toBeVisible();
    await fits('3-household');
    taps += 1;
    await button(page, t.next).click();

    await expect(dialog.getByText(t.key)).toBeVisible();
    await dialog.getByLabel(t.keyField).fill(newKey);
    await fits('4-key');
    taps += 1;
    await button(page, t.saveKey).click();

    await expect(button(page, t.receipt)).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    await fits('5-photo');
    taps += 1; // the button that asks for the picture
    const picture = await plainJpeg(page, 'white', 900, 1600);
    await page.getByLabel(t.device).setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: picture });

    const sheet = page.getByRole('dialog', { name: t.check });
    await expect(sheet.getByRole('checkbox', { name: /^Sample/ })).toHaveCount(3);
    await fits('6-receipt');
    taps += 1;
    await sheet.getByRole('button', { name: t.confirm }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    for (const name of ['Sample milk', 'Sample bread', 'Sample eggs']) {
      await expect(page.getByRole('checkbox', { name })).toBeChecked();
    }
    await expect(page).toHaveURL(new RegExp(`${hash}$`));
    await fits('7-done');
    expect(taps).toBe(7);

    // The list is the household's now, and only its members open it.
    const { parties } = (await call(context, 'GET', '/accounts/v1/me')) as { parties: { id: string; name: string }[] };
    expect(parties.map((party) => party.name)).toEqual(['Home']);
    const documents = (await call(context, 'GET', `/accounts/v1/parties/${parties[0].id}/documents`)) as { id: string; access: string }[];
    expect(documents).toContainEqual(expect.objectContaining({ id: hash.slice('#/l/'.length), access: 'members' }));
    expect(await storage(page)).not.toContain(newKey);

    // Once it is set up, nothing comes in between.
    await button(page, t.open).click();
    await expect(page.getByLabel(t.device)).toBeAttached();
    await context.close();
  });
}
