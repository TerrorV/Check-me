/// <reference lib="dom" />
import { expect, test, type Browser, type Page } from '@playwright/test';
import { encode } from 'uqr';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, call, createHousehold, openLists, openPage, person, signIn } from './accountPages.ts';
import { textProblems } from './textProblems.ts';

// CM-128: a scanned receipt keeps its prices. A made-up receipt goes through the whole chain: the fake provider
// (fakeProvider.ts), RecognitionService, InventoryService and the gateway; its QR code is drawn on the photo and read by the
// browser. CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory || !features.recognition, 'this brand has photo recognition switched off');
test.skip(!process.env.CHECKME_E2E_RECOGNITION, 'InventoryService or RecognitionService is not checked out');

interface Saved {
  readonly count: number;
  readonly receipts: readonly { readonly id: number }[];
}
interface Receipt {
  readonly day: string;
  readonly total: number;
  readonly fiscalId: string | null;
  readonly lines: readonly { readonly name: string; readonly paid: number | null; readonly sourceItemId: string | null }[];
}

/** A long receipt as a phone photographs it, with a small QR code of this text at its end. */
async function receiptPhoto(page: Page, code: string): Promise<Buffer> {
  const { data: modules } = encode(code, { ecc: 'M', border: 4 });
  const base64 = await page.evaluate((rows) => {
    const canvas = document.createElement('canvas');
    canvas.width = 3000;
    canvas.height = 4000;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = '#776';
    context.fillRect(0, 0, 3000, 4000);
    context.fillStyle = '#fbfaf6';
    context.fillRect(950, 100, 1100, 3800);
    context.fillStyle = '#333';
    context.font = '44px monospace';
    for (let y = 220; y < 3300; y += 70) {
      context.fillText('SAMPLE GOODS 1 x 1.09    1.09', 1030, y);
    }
    const size = 9;
    context.translate(1500 - (rows.length * size) / 2, 3400);
    context.rotate(0.05); // held in a hand
    rows.forEach((row, y) => row.forEach((dark, x) => dark && context.fillRect(x * size, y * size, size + 0.5, size + 0.5)));
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  }, modules);
  return Buffer.from(base64, 'base64');
}

const languages = {
  en: { scan: 'Scan', device: 'Photo from this device', check: 'Is this right?', receipt: 'Receipt', confirm: 'Confirm (2)', price: 'Price of мляко: ', saved: '6.65 EUR at Sample market saved', dontKeep: 'Do not keep the prices' },
  bg: { scan: 'Сканирай', device: 'Снимка от това устройство', check: 'Така ли е?', receipt: 'Касов бон', confirm: 'Потвърди (2)', price: 'Цена на мляко: ', saved: 'Запазено: 6,65 EUR от Sample market', dontKeep: 'Не запазвай цените' },
  es: { scan: 'Escanear', device: 'Foto de este dispositivo', check: '¿Es correcto?', receipt: 'Ticket', confirm: 'Confirmar (2)', price: 'Precio de мляко: ', saved: 'Guardado: 6,65 EUR en Sample market', dontKeep: 'No guardar los precios' },
} as const;
type Language = keyof typeof languages;

/** A household's list with milk, bread and oil on a narrow phone, and the photos of the household read as a receipt. */
async function openList(browser: Browser, language: Language = 'en'): Promise<{ readonly page: Page; readonly inventory: string }> {
  const page = await openPage(browser);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, person('Rada'));
  const inventory = `/parties/${await createHousehold(page, 'Home')}/inventory/api`;
  await call(page.context(), 'PUT', `${inventory}/recognition/settings`, { modes: { cart: { engine: 'provider', model: 'receipt' } }, usesKey: 'own' });
  await openLists(page);
  await button(page, 'New list').click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Groceries');
  await button(page, 'Create').click();
  for (const name of ['мляко', 'хляб', 'олио']) {
    await page.getByLabel('Add or search').fill(name);
    await page.getByLabel('Add or search').press('Enter');
    await expect(page.getByRole('checkbox', { name })).not.toBeChecked();
  }
  if (language !== 'en') {
    await page.evaluate((chosen) => localStorage.setItem('checkme.language', chosen), language);
    await page.reload();
  }
  return { page, inventory };
}

async function scan(page: Page, language: Language, code: string): Promise<void> {
  const t = languages[language];
  await button(page, t.scan).click();
  await page.getByLabel(t.device).setInputFiles({ name: 'receipt.jpg', mimeType: 'image/jpeg', buffer: await receiptPhoto(page, code) });
  await expect(page.getByRole('dialog', { name: t.check })).toBeVisible();
}

test('a receipt with one price put right is saved once over a bad connection, and undone', async ({ browser }) => {
  const { page, inventory } = await openList(browser);
  const context = page.context();
  const saved = async (): Promise<Saved> => (await call(context, 'GET', `${inventory}/receipts`)) as Saved;
  const fiscalCode = '02345678*0001234*2026-12-27*18:05:59*6.65';

  /** The first two answers get lost on the way back: the server has the receipt, and nobody here knows. */
  const keys: (string | undefined)[] = [];
  await context.route(`**${inventory}/receipts`, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    keys.push(route.request().headers()['idempotency-key']);
    const response = await route.fetch();
    if (keys.length < 3) {
      await route.abort('connectionreset');
    } else {
      await route.fulfill({ response });
    }
  });

  await scan(page, 'en', fiscalCode);
  const receipt = page.getByRole('region', { name: 'Receipt' });
  await expect(receipt).toContainText('Sample marketDec 27, 20266.65 EUR'); // the day and the total of the QR code
  await expect(receipt).toContainText('The prices add up to 5.65 EUR, not to 6.65 EUR.');
  await page.getByRole('button', { name: /^Price of мляко: 3\.58/ }).click();
  await page.keyboard.type('4.58');
  await page.keyboard.press('Enter');
  await expect(receipt).not.toContainText('add up');
  await button(page, 'Confirm (2)').dblclick();

  await expect(page.getByText('6.65 EUR at Sample market waits on this device and is sent later.')).toBeVisible();
  await expect(page.getByText('6.65 EUR at Sample market saved')).toBeVisible();
  expect(keys).toHaveLength(3);
  expect(new Set(keys).size).toBe(1);
  const { count, receipts } = await saved();
  expect(count).toBe(1);
  const kept = (await call(context, 'GET', `${inventory}/receipts/${receipts[0].id}`)) as Receipt;
  expect(kept).toMatchObject({ shop: 'Sample market', day: '2026-12-27', total: 6.65, currency: 'EUR', fiscalId: fiscalCode });
  expect(kept.lines.map(({ name, paid, sourceItemId }) => [name, paid, sourceItemId !== null])).toEqual([
    ['Прясно мляко Горски извор 3.6%', 4.58, true],
    ['Хляб пълнозърнест', 1.09, true],
    ['Дъвки', 0.98, false],
  ]);

  await button(page, 'Undo').click();
  await expect(page.getByText('6.65 EUR at Sample market is not kept. What was ticked stays ticked.')).toBeVisible();
  await expect.poll(async () => (await saved()).count).toBe(0);
  for (const name of ['мляко', 'хляб']) {
    await expect(page.getByRole('checkbox', { name })).toBeChecked();
  }
  await expect(page.getByRole('checkbox', { name: 'олио' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Дъвки' })).toHaveCount(0);

  // Scanned again it can be kept after all, without adding anything to the list; and a third time it is there already.
  for (const answer of ['6.65 EUR at Sample market saved', 'You saved this one today.']) {
    await scan(page, 'en', fiscalCode);
    for (const name of ['Прясно мляко', 'Хляб']) {
      await page.getByRole('dialog').getByRole('checkbox', { name }).uncheck();
    }
    await button(page, 'Save the receipt').click();
    await expect(page.getByText(answer)).toBeVisible();
    expect((await saved()).count).toBe(1);
  }
  await expect(page.getByText('Done (2)')).toBeVisible();
  await context.close();
});

for (const [language, t] of Object.entries(languages) as [Language, (typeof languages)[Language]][]) {
  test(`the sheet with the prices fits a phone 360 px wide in ${language}`, async ({ browser }) => {
    const { page } = await openList(browser, language);
    const fits = async (step: string): Promise<void> => {
      const shots = process.env.CHECKME_E2E_SHOTS;
      if (shots !== undefined) {
        await page.waitForTimeout(400); // animations
        await page.screenshot({ path: `${shots}/${language}-receipt-${step}.png` });
      }
      await expect(async () => expect(await textProblems(page)).toEqual([])).toPass({ timeout: 3_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${step}: wider than the screen`).toBe(360);
      const content = page.locator('.MuiDialogContent-root');
      if ((await content.count()) > 0) {
        expect(await content.evaluate((x) => x.scrollWidth - x.clientWidth), `${step}: scrolls sideways`).toBe(0);
      }
    };
    await scan(page, language, '02345678*0001234*2026-12-27*18:05:59*6.65');
    await fits('1-sheet');
    await page.getByRole('button', { name: new RegExp(`^${t.price}`) }).click();
    await fits('2-price');
    await page.keyboard.type('x');
    await page.getByRole('region', { name: t.receipt }).getByRole('button', { expanded: false }).click();
    await fits('3-receipt');
    await button(page, t.confirm).click();
    await fits('4-wrong');
    await page.keyboard.press('Tab');
    await page.getByRole('button', { name: new RegExp(`^${t.price}`) }).click();
    await page.getByRole('button', { name: new RegExp(`^${t.price}`) }).click();
    await page.keyboard.type('4.58');
    await page.keyboard.press('Enter');
    await button(page, t.confirm).click();
    await expect(page.getByText(t.saved)).toBeVisible();
    await fits('5-saved');
    await scan(page, language, 'none');
    await button(page, t.dontKeep).click();
    await fits('6-not-kept');
    await page.context().close();
  });
}
