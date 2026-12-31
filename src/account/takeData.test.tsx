// "Take your data with you" (CM-142; accounts-v1.md, "Your data") on the page of a household and on the team's page of the portal.
import { describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { businessLanguages } from '../business/texts';
import { languageKey, type Language } from '../i18n/languages';
import { button, freshBrowserPerTest, gateway, openHousehold, openPortal, signInAs, user } from '../test/accountPages';
import { formatFileSize } from './fileSize';

freshBrowserPerTest();
await businessLanguages.load('en');

const title = 'Take your data with you';
const running = /^The file is being made\./;
const ready = /^The file is ready: 12 MB\. You can download it until .*20\d\d/;
const comeBack = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));
const section = () => screen.findByRole('region', { name: title });
const posts = () => gateway.calls.filter(({ method, path }) => method === 'POST' && path.endsWith('/export'));

/** Home, or a business, of Ana and Boris, open as one of them where its members are. */
async function open(app: 'family' | 'portal', as: 'Ana' | 'Boris' | 'Vera' = 'Ana'): Promise<string> {
  const id = app === 'family' ? gateway.household('Home', ['Ana', 'Boris']) : gateway.business('Rye & Co', ['Ana', 'Boris', 'Vera'], { Vera: 'staff' });
  if (app === 'family') {
    await signInAs(as);
    await openHousehold();
  } else {
    gateway.signIn(as);
    openPortal('#/team');
  }
  await screen.findByRole('heading', { name: 'Members' });
  return id;
}

describe.each(['family', 'portal'] as const)('in the app: %s', (app) => {
  it('an owner reads how large the file gets, starts it, and gets it when it is ready', async () => {
    const id = await open(app);
    expect(await section()).toHaveTextContent(/lists, stores, pictures, stock, receipts and sales/);
    await user.click(await button('Make the file'));
    const dialog = within(await screen.findByRole('dialog', { name: title }));
    expect(await dialog.findByText('The file gets about 12 MB large. Lists: 3, stores: 2, pictures: 40.')).toBeInTheDocument();
    expect(posts()).toEqual([]); // nothing begins before that
    await user.click(dialog.getByRole('button', { name: 'Start' }));
    expect(await screen.findByText(running)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Make/ })).not.toBeInTheDocument();

    gateway.finishExport(id, 12_400_000);
    expect(await screen.findByText(ready)).toBeInTheDocument(); // without doing anything
    const link = screen.getByRole('link', { name: 'Download' });
    expect(link).toHaveAttribute('href', `/accounts/v1/parties/${id}/export/file`);
    expect(link).toHaveAttribute('download');
    expect(screen.getByText('Whoever has the file can read everything in it.')).toBeInTheDocument();
  });

  it('a member is not offered it, and nothing is asked', async () => {
    await open(app, 'Boris');
    await button(app === 'family' ? 'Leave household' : 'Leave business');
    expect(screen.queryByRole('region', { name: title })).not.toBeInTheDocument();
    expect(gateway.calls.filter(({ path }) => path.includes('/export'))).toEqual([]);
  });
});

it('is not offered to staff', async () => {
  await open('portal', 'Vera');
  await button('Leave business');
  expect(screen.queryByRole('region', { name: title })).not.toBeInTheDocument();
});

describe('the file', () => {
  it('is there after coming back, and a new one replaces it only after saying so', async () => {
    const id = gateway.household('Home', ['Ana']);
    gateway.finishExport(id, 12_400_000);
    await signInAs('Ana');
    await openHousehold();
    expect(await screen.findByText(ready)).toBeInTheDocument();
    await user.click(await button('Make a new file'));
    expect(await screen.findByText('The file that is ready now is deleted.')).toBeInTheDocument();
    await user.click(await button('Cancel'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts()).toEqual([]);

    gateway.exports.delete(id); // its day is over
    comeBack();
    expect(await button('Make the file')).toBeEnabled();
    expect(screen.queryByRole('link', { name: 'Download' })).not.toBeInTheDocument();
  });

  it('that another owner has begun shows as well', async () => {
    const id = await open('family');
    await button('Make the file');
    gateway.exports.set(id, { status: 'running' });
    comeBack();
    expect(await screen.findByText(running)).toBeInTheDocument();
  });

  it('that could not be made says so, and can be tried again', async () => {
    const id = await open('family');
    gateway.finishExport(id, null);
    comeBack();
    expect(await screen.findByText('The file could not be made. Try again later.')).toBeInTheDocument();
    await user.click(await button('Make the file'));
    await waitFor(async () => expect(await button('Start')).toBeEnabled());
    await user.click(await button('Start'));
    expect(await screen.findByText(running)).toBeInTheDocument();
  });

  it('goes on being made while the server does not answer', async () => {
    const id = await open('family');
    gateway.exports.set(id, { status: 'running' });
    comeBack();
    await screen.findByText(running);
    const before = gateway.calls.length;
    gateway.refusals.set(`GET /parties/${id}/export`, { status: 500, code: 'error' });
    comeBack();
    await waitFor(() => expect(gateway.calls.slice(before).some(({ path }) => path.endsWith('/export'))).toBe(true));
    expect(screen.getByText(running)).toBeInTheDocument();
  });
});

describe('the dialog', () => {
  it.each([
    [{ status: 503, code: 'export_unavailable', retryAfter: 5 }, 'How large the file gets cannot be worked out at the moment. Try again in a moment.'],
    [{ status: 403, code: 'owner_only' }, 'Only an owner can do that.'],
    [{ status: 500, code: 'error' }, 'That did not work. Try again later.'],
  ])('starts nothing without knowing the size, and asks again (%#)', async (refusal, text) => {
    const id = await open('family');
    gateway.refusals.set(`GET /parties/${id}/export/size`, refusal);
    await user.click(await button('Make the file'));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(await button('Start')).toBeDisabled();
    gateway.refusals.clear();
    await user.click(await button('Try again'));
    expect(await screen.findByText(/^The file gets about 12 MB large\./)).toBeInTheDocument();
    expect(await button('Start')).toBeEnabled();
  });

  it('says why it did not begin', async () => {
    const id = await open('family');
    gateway.refusals.set(`POST /parties/${id}/export`, { status: 429, code: 'rate_limited' });
    await user.click(await button('Make the file'));
    await screen.findByText(/^The file gets about/);
    await user.click(await button('Start'));
    expect(await screen.findByText('Too many tries. Wait a minute and try again.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(gateway.exports.size).toBe(0);
  });
});

it('is not asked for in a hurry when the clock of the device is wrong', async () => {
  const id = gateway.household('Home', ['Ana']);
  gateway.finishExport(id, 12_400_000, '2020-01-01T00:00:00Z');
  await signInAs('Ana');
  const timers = vi.spyOn(globalThis, 'setTimeout');
  await openHousehold();
  await screen.findByRole('link', { name: 'Download' });
  await waitFor(() => expect(timers.mock.calls.some(([, ms]) => ms === 60_000)).toBe(true));
  expect(gateway.calls.filter(({ path }) => path.endsWith('/export')).length).toBeLessThan(3);
});

it.each([
  ['en', 0, '1 kB'],
  ['en', 850_400, '850 kB'],
  ['en', 1_400_000, '1.4 MB'],
  ['es', 1_440_000_000, '1,4 GB'],
  ['bg', 12_400_000, '12 MB'],
] as const)('a size in %s: %d', (language, bytes, text) => expect(formatFileSize(bytes, language).replace(/\s/g, ' ')).toBe(text));

describe.each<[Language, Readonly<Record<'title' | 'make' | 'size' | 'start' | 'running' | 'ready' | 'download' | 'again' | 'replaces' | 'failed', string>>]>([
  [
    'bg',
    {
      title: 'Вземи данните си',
      make: 'Създай файла',
      size: 'Файлът ще е около 12 MB. Списъци: 3, магазини: 2, снимки: 40.',
      start: 'Започни',
      running: 'Файлът се създава.',
      ready: 'Файлът е готов: 12 MB.',
      download: 'Изтегли',
      again: 'Създай нов файл',
      replaces: 'Готовият сега файл ще се изтрие.',
      failed: 'Файлът не можа да се създаде. Опитай пак по-късно.',
    },
  ],
  [
    'es',
    {
      title: 'Llévate tus datos',
      make: 'Crear el archivo',
      size: 'El archivo ocupará unos 12 MB. Listas: 3, tiendas: 2, imágenes: 40.',
      start: 'Empezar',
      running: 'El archivo se está creando.',
      ready: 'El archivo está listo: 12 MB.',
      download: 'Descargar',
      again: 'Crear un archivo nuevo',
      replaces: 'El archivo que está listo ahora se eliminará.',
      failed: 'No se ha podido crear el archivo. Inténtalo más tarde.',
    },
  ],
])('in %s', (language, words) => {
  const begins = (text: string) => screen.findByText((found) => found.replace(/\s/g, ' ').startsWith(text));

  it('words all of it', async () => {
    localStorage.setItem(languageKey, language);
    const id = gateway.business('Rye & Co', ['Ana']);
    gateway.signIn('Ana');
    openPortal('#/team');
    expect(await screen.findByRole('region', { name: words.title })).toBeInTheDocument();
    await user.click(await button(words.make));
    expect(await begins(words.size)).toBeInTheDocument();
    await user.click(await button(words.start));
    expect(await begins(words.running)).toBeInTheDocument();
    gateway.finishExport(id, 12_400_000);
    comeBack();
    expect(await begins(words.ready)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: words.download })).toBeInTheDocument();
    await user.click(await button(words.again));
    expect(await screen.findByText(words.replaces)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    gateway.finishExport(id, null);
    comeBack();
    expect(await screen.findByText(words.failed)).toBeInTheDocument();
  });
});
