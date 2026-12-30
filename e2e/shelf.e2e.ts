/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';
import { brandNameFromEnv, loadBrand } from '../brand/brand.ts';
import { button, createHousehold, openLists, origin, person, signIn } from './accountPages.ts';
import { cameraPhoto, plainJpeg, readJpeg } from './cameraPhoto.ts';
import { textProblems } from './textProblems.ts';

// CM-117: from a list to its things on a photo of a shelf, with the real gateway, InventoryService and RecognitionService.
// Its fake engine sees "Sample milk" in two places of every shelf, and in a third something that may be "Sample bread".
// With a picture of them the milk is the very pack and the bread another one (CM-133).
// The photo is one that the camera has turned; at 360 px in every language. CHECKME_E2E_SHOTS=<folder> keeps pictures.

const { features } = loadBrand(brandNameFromEnv());
test.skip(!features.inventory || !features.recognition, 'this brand has photo recognition switched off');
test.skip(!process.env.CHECKME_E2E_RECOGNITION, 'InventoryService or RecognitionService is not checked out');

const languages = {
  en: {
    open: 'Find on the shelf',
    camera: 'Photo from the camera',
    photo: 'Photo of the shelf',
    larger: 'Make the photo larger',
    marks: ['Number 1: Sample milk, mark 1 of 2', 'Number 1: Sample milk, mark 2 of 2', 'Number 2: Sample bread, not sure'],
    show: 'Show Sample milk on the photo, number 1',
    notSeen: 'Not seen here: Oat drink without added sugar.',
    another: 'Another photo',
    next: 'Number 1: Sample bread, not sure',
    close: 'Close',
  },
  bg: {
    open: 'Намери на рафта',
    camera: 'Снимка от камерата',
    photo: 'Снимка на рафта',
    larger: 'Увеличи снимката',
    marks: ['Номер 1: Sample milk, отбелязано място 1 от 2', 'Номер 1: Sample milk, отбелязано място 2 от 2', 'Номер 2: Sample bread, не е сигурно'],
    show: 'Покажи Sample milk на снимката, номер 1',
    notSeen: 'Тук не се вижда: Oat drink without added sugar.',
    another: 'Друга снимка',
    next: 'Номер 1: Sample bread, не е сигурно',
    close: 'Затвори',
  },
  es: {
    open: 'Buscar en el estante',
    camera: 'Foto de la cámara',
    photo: 'Foto del estante',
    larger: 'Ampliar la foto',
    marks: ['Número 1: Sample milk, marca 1 de 2', 'Número 1: Sample milk, marca 2 de 2', 'Número 2: Sample bread, no es seguro'],
    show: 'Mostrar Sample milk en la foto, número 1',
    notSeen: 'Aquí no se ve: Oat drink without added sugar.',
    another: 'Otra foto',
    next: 'Número 1: Sample bread, no es seguro',
    close: 'Cerrar',
  },
} as const;

/** Where a mark is on the photo, in fractions of it. */
async function place(mark: Locator, image: Locator): Promise<number[]> {
  const [inner, outer] = [await mark.boundingBox(), await image.boundingBox()];
  if (inner === null || outer === null) {
    throw new Error('not on screen');
  }
  return [
    (inner.x - outer.x) / outer.width,
    (inner.y - outer.y) / outer.height,
    (inner.x + inner.width - outer.x) / outer.width,
    (inner.y + inner.height - outer.y) / outer.height,
  ];
}

const isNear = (actual: readonly number[], expected: readonly number[]): void =>
  expected.forEach((value, i) => expect(actual[i], actual.join(', ')).toBeCloseTo(value, 1.7));

for (const [language, t] of Object.entries(languages)) {
  test(`what is on the list is found on a photo of a shelf in ${language}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    const page: Page = await context.newPage();
    /** Of a photo that is larger than its frame, some numbers are out of sight. */
    const isOutside = (problem: string): boolean => /^cut off: \d\??$/.test(problem);
    const fits = async (step: string, isLarger = false): Promise<void> => {
      const shots = process.env.CHECKME_E2E_SHOTS;
      if (shots !== undefined) {
        await page.waitForTimeout(400); // animations
        await page.screenshot({ path: `${shots}/${language}-shelf-${step}.png` });
      }
      await expect(async () => expect((await textProblems(page)).filter((x) => !isLarger || !isOutside(x))).toEqual([])).toPass({ timeout: 3_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${step}: wider than the screen`).toBe(360);
    };
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await signIn(page, person('Shelly'));
    await createHousehold(page, 'Home');
    await openLists(page);
    await button(page, 'New list').click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Groceries');
    await button(page, 'Create').click();
    for (const name of ['Sample milk', 'Sample bread', 'Oat drink without added sugar']) {
      await page.getByLabel('Add or search').fill(name);
      await page.getByLabel('Add or search').press('Enter');
      await expect(page.getByRole('checkbox', { name })).not.toBeChecked();
    }
    await page.evaluate((chosen) => localStorage.setItem('checkme.language', chosen), language);
    await page.reload();
    await button(page, t.open).click();
    const dialog = page.getByRole('dialog', { name: t.open });
    await expect(page.getByLabel(t.camera)).toBeAttached();
    await expect(dialog.getByRole('alert')).toBeVisible(); // this browser has no camera; with one: camera.e2e.ts
    await fits('1-photo');

    // Stored as 4000 by 3000 with a note that it is to be turned.
    const picture = { name: 'shelf.jpg', mimeType: 'image/jpeg', buffer: await cameraPhoto(page, '#7a8b99') };
    await page.getByLabel(t.camera).setInputFiles(picture);
    const frame = dialog.getByRole('group', { name: t.photo });
    const image = frame.locator('img');
    const mark = (name: string): Locator => frame.getByRole('button', { name, exact: true });
    await expect(frame.getByRole('button')).toHaveCount(3);
    expect(await frame.getByRole('button').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')))).toEqual(t.marks);
    expect(await image.evaluate((x: HTMLImageElement) => [x.naturalWidth, x.naturalHeight])).toEqual([1536, 2048]);
    isNear(await place(mark(t.marks[0]), image), [0.1, 0.2, 0.3, 0.4]);
    isNear(await place(mark(t.marks[1]), image), [0.6, 0.2, 0.7, 0.4]);
    isNear(await place(mark(t.marks[2]), image), [0.4, 0.6, 0.65, 0.8]);
    await expect(dialog.getByText(t.notSeen)).toBeVisible();
    await fits('2-found');

    // Larger, a mark is out of sight until its name is tapped.
    await button(page, t.larger).click();
    await button(page, t.larger).click();
    await button(page, t.show).click();
    await expect(mark(t.marks[0])).toBeInViewport({ ratio: 0.9 });
    await button(page, t.show).click();
    await expect(mark(t.marks[1])).toBeInViewport({ ratio: 0.9 });
    await expect(mark(t.marks[0])).not.toBeInViewport();
    isNear(await place(mark(t.marks[1]), image), [0.6, 0.2, 0.7, 0.4]);
    await fits('3-larger', true);

    await dialog.getByRole('checkbox', { name: 'Sample milk' }).click();
    await expect(dialog.getByRole('checkbox', { name: 'Sample milk' })).toBeChecked();
    await fits('4-ticked', true);
    const camera = page.waitForEvent('filechooser');
    await button(page, t.another).click();
    await (await camera).setFiles(picture);
    await expect(mark(t.next)).toBeVisible();
    await expect(frame.getByRole('button')).toHaveCount(1);
    await fits('5-another');

    await button(page, t.close).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: 'Sample milk' })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Sample bread' })).not.toBeChecked();
    await context.close();
  });
}

const pictures = {
  en: {
    camera: 'Picture from the camera',
    kept: (name: string) => `The picture of ${name} is saved.`,
    edit: 'Edit Sample milk',
    save: 'Save',
    first: [
      'Number 1: Sample milk, This is the one, mark 1 of 2',
      'Number 1: Sample milk, This is the one, mark 2 of 2',
      'Number 2: Sample bread, not sure',
    ],
    keep: 'Keep a picture of it',
    onlyOther: 'Only another kind was seen here, not the pack in your picture.',
    foundOther: 'None of the packs in your pictures was seen here, only others of the kind.',
    second: 'Number 1: Another kind of: Sample bread, not sure',
    editBread: 'Edit Sample bread',
    remove: 'Remove',
    field: 'Add or search',
    earlier: 'There is an earlier picture of Sample bread.',
    use: 'Use it',
    show: 'Show the picture of Sample bread',
  },
  bg: {
    camera: 'Снимка от камерата',
    kept: (name: string) => `Снимката на ${name} е запазена.`,
    edit: 'Редактирай Sample milk',
    save: 'Запази',
    first: [
      'Номер 1: Sample milk, Точно това е, отбелязано място 1 от 2',
      'Номер 1: Sample milk, Точно това е, отбелязано място 2 от 2',
      'Номер 2: Sample bread, не е сигурно',
    ],
    keep: 'Запази снимка',
    onlyOther: 'Тук се вижда само друг вид, а не опаковката от твоята снимка.',
    foundOther: 'Тук не се вижда нито една от опаковките от твоите снимки, само други от същия вид.',
    second: 'Номер 1: Друг вид: Sample bread, не е сигурно',
    editBread: 'Редактирай Sample bread',
    remove: 'Премахни',
    field: 'Добави/търси',
    earlier: 'Има предишна снимка на Sample bread.',
    use: 'Използвай я',
    show: 'Покажи снимката на Sample bread',
  },
  es: {
    camera: 'Foto de la cámara',
    kept: (name: string) => `La foto de ${name} está guardada.`,
    edit: 'Editar Sample milk',
    save: 'Guardar',
    first: [
      'Número 1: Sample milk, Es este, marca 1 de 2',
      'Número 1: Sample milk, Es este, marca 2 de 2',
      'Número 2: Sample bread, no es seguro',
    ],
    keep: 'Guardar una foto',
    onlyOther: 'Aquí solo se ve otro tipo, no el envase de tu foto.',
    foundOther: 'Aquí no se ve ningún envase de tus fotos, solo otros del mismo tipo.',
    second: 'Número 1: Otro tipo de: Sample bread, no es seguro',
    editBread: 'Editar Sample bread',
    remove: 'Quitar',
    field: 'Añadir o buscar',
    earlier: 'Hay una foto anterior de Sample bread.',
    use: 'Usarla',
    show: 'Ver la foto de Sample bread',
  },
} as const;

for (const language of ['en', 'bg', 'es'] as const) {
  test(`the saved picture finds the pack, and the shelf gives one to what has none, in ${language}`, async ({ browser }) => {
    const [t, p] = [languages[language], pictures[language]];
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    const fits = async (step: string): Promise<void> => {
      await page.waitForTimeout(400); // animations
      if (process.env.CHECKME_E2E_SHOTS !== undefined) {
        await page.screenshot({ path: `${process.env.CHECKME_E2E_SHOTS}/${language}-pack-${step}.png` });
      }
      await expect(async () => expect(await textProblems(page)).toEqual([])).toPass({ timeout: 3_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${step}: wider than the screen`).toBe(360);
    };
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await signIn(page, person('Packy'));
    await createHousehold(page, 'Home');
    await openLists(page);
    await button(page, 'New list').click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Groceries');
    await button(page, 'Create').click();
    for (const name of ['Sample milk', 'Sample bread']) {
      await page.getByLabel('Add or search').fill(name);
      await page.getByLabel('Add or search').press('Enter');
      await expect(page.getByRole('checkbox', { name })).not.toBeChecked();
    }
    const listId = page.url().split('#/l/')[1];
    /** The size of the picture of the bread the server has. */
    const breadOnServer = async (): Promise<string | null> => {
      const { items } = (await (await context.request.get(`/api/v2/lists/${listId}`)).json()) as { items: { name: string; picture?: string }[] };
      const id = items.find((x) => x.name === 'Sample bread')?.picture;
      if (id === undefined) {
        return null;
      }
      const { width, height } = readJpeg(await (await context.request.get(`/api/v2/lists/${listId}/pictures/${id}`)).body());
      return `${width}x${height}`;
    };
    await page.evaluate((chosen) => localStorage.setItem('checkme.language', chosen), language);
    await page.reload();
    const jpeg = (buffer: Buffer) => ({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer });
    await button(page, p.edit).click();
    await page.getByLabel(p.camera).setInputFiles(jpeg(await plainJpeg(page, '#2255cc', 900, 1200)));
    await expect(page.getByRole('dialog').getByText(p.kept('Sample milk'))).toBeVisible();
    await button(page, p.save).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // What goes along is a small copy.
    await page.evaluate(() => {
      const append = FormData.prototype.append;
      FormData.prototype.append = function (this: FormData, ...args: unknown[]) {
        if (args[0] === 'picture') {
          const blob = args[1] as Blob;
          void createImageBitmap(blob).then(({ width, height }) => (document.body.dataset.sent = `${args[2] as string} ${width}x${height} ${blob.size <= 204_800}`));
        }
        return (append as (...all: unknown[]) => void).apply(this, args);
      } as typeof append;
    });
    await button(page, t.open).click();
    const dialog = page.getByRole('dialog', { name: t.open });
    const shelf = jpeg(await cameraPhoto(page, '#7a8b99'));
    await page.getByLabel(t.camera).setInputFiles(shelf);
    const frame = dialog.getByRole('group', { name: t.photo });
    await expect(frame.getByRole('button')).toHaveCount(3);
    expect(await page.evaluate(() => document.body.dataset.sent)).toBe('0 300x400 true');
    expect(await frame.getByRole('button').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')))).toEqual(p.first);
    await fits('1-same');

    await dialog.getByRole('checkbox', { name: 'Sample bread' }).click();
    await expect(button(page, p.keep)).toBeVisible();
    await fits('2-keep');
    expect(await breadOnServer()).toBeNull();
    await button(page, p.keep).click();
    await expect(dialog.getByText(p.kept('Sample bread'))).toBeVisible();
    await fits('3-kept');
    // Its place on the photo of the camera, 3000 by 4000 as it is shown, with a small margin.
    await expect.poll(breadOnServer).toBe('810x864');

    // The next shelf: the milk is in the cart, and of the bread there is only another kind.
    await dialog.getByRole('checkbox', { name: 'Sample milk' }).click();
    await dialog.getByRole('checkbox', { name: 'Sample bread' }).click();
    await expect(dialog.getByRole('checkbox', { name: 'Sample bread' })).not.toBeChecked();
    const camera = page.waitForEvent('filechooser');
    await button(page, t.another).click();
    await (await camera).setFiles(shelf);
    await expect(frame.getByRole('button', { name: p.second, exact: true })).toBeVisible();
    await expect(frame.getByRole('button')).toHaveCount(1);
    await expect(dialog.getByText(p.foundOther)).toBeVisible();
    await expect(dialog.getByText(p.onlyOther)).toBeVisible();
    await fits('4-other');
    await button(page, t.close).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Removed and added again, the bread can have its picture back.
    await expect(button(page, p.show).locator('img')).toBeVisible();
    await button(page, p.editBread).click();
    await button(page, p.remove).click();
    await expect(page.getByRole('checkbox', { name: 'Sample bread' })).toHaveCount(0);
    await page.getByLabel(p.field).fill('sample bread');
    await page.getByLabel(p.field).press('Enter');
    const offer = page.getByRole('status').filter({ hasText: p.earlier.replace('Sample', 'sample') });
    await expect(offer).toBeVisible();
    await fits('5-earlier');
    await button(page, p.use).click();
    await expect(button(page, p.show.replace('Sample', 'sample')).locator('img')).toBeVisible();
    await context.close();
  });
}
