// The page Money of the portal (CM-138) with a fake gateway: what is left by month, spending with a receipt to scan, and files. Everything here is made up.
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReceiptRequest } from '../../inventory/client';
import { languageKey, type Language } from '../../i18n/languages';
import { preparePhoto } from '../../photo/preparePhoto';
import { dayOf } from '../../receipts/day';
import { readQrCodes } from '../../scan/readQrCodes';
import { button, freshBrowserPerTest, gateway, openPortal, user } from '../../test/accountPages';
import { FakeInventoryApi, recognized, stockItem } from '../../test/fakeInventory';
import { businessLanguages } from '../texts';
import { checkSpan, fileName } from './filesClient';

vi.mock('../../photo/preparePhoto', () => ({ preparePhoto: vi.fn() }));
vi.mock('../../scan/readQrCodes', () => ({ readQrCodes: vi.fn() }));

freshBrowserPerTest();
await businessLanguages.load('en');

const today = dayOf(new Date());
/** The first day of the month so many months ago. */
const month = (ago: number): string => {
  const day = new Date();
  return dayOf(new Date(day.getFullYear(), day.getMonth() - ago, 1));
};
const monthName = (ago: number, language: Language = 'en'): string =>
  new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(new Date(`${month(ago)}T12:00:00`));
const plain = (text: string | null | undefined): string => (text ?? '').replaceAll(' ', ' ').replaceAll(' ', ' ');
const product = { currency: 'EUR', unit: 'pcs' } as const;
const purchase: ReceiptRequest = { shop: 'Mill & Sons', day: today, currency: 'EUR', total: 12.4, lines: [{ name: 'FLOUR T500', quantity: 10, unit: 'kg', paid: 12.4 }] };

let bakery = '';
let api: FakeInventoryApi;
beforeEach(() => {
  bakery = gateway.business('Rye & Co', ['Ana', 'Boris', 'Vera'], { Vera: 'staff' });
  api = new FakeInventoryApi({
    items: [stockItem(1, 'Roll', { amount: 8, sellingPrice: 0.5 }), stockItem(2, 'Flour', { baseUnit: 'g', amount: 200 }), stockItem(3, 'Yeast', { baseUnit: 'g', amount: 40 })],
    recipes: [],
    capabilities: { recognition: true, modes: ['receipt'] },
    receipts: [purchase],
    spending: {
      firstSale: month(2),
      products: [
        { ...product, itemId: 1, name: 'Roll', quantity: [10, 0, 40], turnover: [5, 0, 20], cost: [2, 0, 8], left: [3, 0, 12], unknown: [0, 0, 0] },
        { ...product, itemId: 4, name: 'Cake', quantity: [0, 0, 1], turnover: [0, 0, 30], cost: [0, 0, 12.5], left: [0, 0, 17.5], unknown: [0, 0, 2] },
      ],
    },
  });
  gateway.counters.set(bakery, api);
  vi.mocked(preparePhoto).mockReset().mockImplementation(async () => new Blob(['small'], { type: 'image/jpeg' }));
  vi.mocked(readQrCodes).mockReset().mockResolvedValue([]);
});
afterEach(() => void vi.unstubAllGlobals());

async function open(as: 'Ana' | 'Boris' | 'Vera', hash = '#/money') {
  gateway.signIn(as);
  const page = openPortal(hash);
  await screen.findByRole('navigation');
  return page;
}
/** Node's Request takes no FormData of jsdom: it is handed on beside it. */
function requestsWithForms(): void {
  const forms = new WeakMap<Request, FormData>();
  const RealRequest = Request;
  vi.stubGlobal(
    'Request',
    class extends RealRequest {
      constructor(input: RequestInfo | URL, init?: RequestInit) {
        const form = init?.body instanceof FormData ? init.body : input instanceof RealRequest ? forms.get(input) : undefined;
        super(input, init?.body instanceof FormData ? { ...init, body: 'a photo' } : init);
        if (form !== undefined) {
          forms.set(this, form);
        }
      }
      override async formData(): Promise<FormData> {
        return forms.get(this) ?? super.formData();
      }
    },
  );
}
const table = async () => within(await screen.findByRole('table', { name: 'By product' })).getAllByRole('row').map((row) => [...row.children].map((cell) => plain(cell.textContent)));
const onPhone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));

describe('What is left', () => {
  it.each(['Ana', 'Boris'] as const)('is shown to %s for each product, this month first, and says what it is not', async (as) => {
    await open(as);
    expect(await screen.findByText('This is an overview, not bookkeeping and not a cash register.')).toBeInTheDocument();
    expect(await table()).toEqual([
      ['Product', 'Sold', 'Turnover', 'Cost', 'Left'],
      ['CakeUnknown: 2 pcs sold without a selling price or without a known cost. Not counted here.', '1 pcs', '30.00 EUR', '12.50 EUR', '17.50 EUR (58.3%)'],
      ['Roll', '40 pcs', '20.00 EUR', '8.00 EUR', '12.00 EUR (60%)'],
      ['All together', '50.00 EUR', '20.50 EUR', '29.50 EUR (59%)'],
    ]);
    expect(screen.getByText('Sold for 50.00 EUR, which cost 20.50 EUR: 29.50 EUR left.', { normalizer: plain })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Month by month' })).toBeInTheDocument();
  });

  it('is shown for an earlier month too', async () => {
    await open('Ana');
    await user.click(await screen.findByRole('combobox', { name: 'Month' }));
    expect((await screen.findAllByRole('option')).map((x) => x.textContent)).toEqual([0, 1, 2].map((ago) => monthName(ago)));
    await user.click(screen.getByRole('option', { name: monthName(2) }));
    expect(await table()).toEqual([
      ['Product', 'Sold', 'Turnover', 'Cost', 'Left'],
      ['Roll', '10 pcs', '5.00 EUR', '2.00 EUR', '3.00 EUR (60%)'],
    ]);
    await user.click(screen.getByRole('combobox', { name: 'Month' }));
    await user.click(await screen.findByRole('option', { name: monthName(1) }));
    expect(await screen.findByText('Nothing was sold in this month.')).toBeInTheDocument();
    act(() => void document.dispatchEvent(new Event('visibilitychange'))); // read again
    expect(screen.getByRole('combobox', { name: 'Month' })).toHaveTextContent(monthName(1));
  });

  it('is a list on a phone', async () => {
    onPhone();
    await open('Ana');
    const list = await screen.findByRole('list', { name: 'By product' });
    expect(screen.queryByRole('table', { name: 'By product' })).not.toBeInTheDocument();
    expect(plain(within(list).getAllByRole('listitem')[0].textContent)).toMatch(/^Cake.*30\.00 EUR.*12\.50 EUR.*17\.50 EUR/);
  });

  it('says that nothing was sold yet, and why it could not be read', async () => {
    api.spending = {};
    api.receipts = [];
    api.failNext.set('getSpending', { ok: false, status: 503 });
    await open('Ana');
    await user.click(await button('Try again'));
    expect(await screen.findByText(/^Nothing has been sold yet\./)).toBeInTheDocument();
  });
});

describe('Files', () => {
  const given: { blob: Blob; name: string }[] = [];
  beforeEach(() => {
    given.length = 0;
    let last: Blob | undefined;
    URL.createObjectURL = (blob: Blob) => {
      last = blob;
      return 'blob:made-up';
    };
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      given.push({ blob: last!, name: this.download });
    });
  });
  const day = (name: string) => screen.findByLabelText(name);
  const type = async (name: string, value: string) => {
    const field = await day(name);
    await user.clear(field);
    if (value !== '') {
      await user.type(field, value);
    }
  };

  it('can be taken away, of this month and of last month, as the spreadsheet writes numbers', async () => {
    await open('Boris', '#/money/files');
    await user.click(await button('Download: Sales'));
    expect(await screen.findByText(`Downloaded: sales-${month(0)}-${today}.csv`)).toBeInTheDocument();
    expect(given.map(({ name }) => name)).toEqual([`sales-${month(0)}-${today}.csv`]);
    expect(new Uint8Array(await given[0].blob.arrayBuffer()).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf])); // the mark is not lost
    expect(api.files).toEqual([{ kind: 'sales', query: expect.objectContaining({ from: month(0), to: today, separator: 'comma', decimalComma: 'false' }) }]);

    await user.click(await button('Last month'));
    expect(screen.queryByText(/^Downloaded/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'How your spreadsheet writes numbers' }));
    await user.click(await screen.findByRole('option', { name: '12,50, columns split by semicolons' }));
    await user.click(await button('Download: Batches'));
    const lastDay = dayOf(new Date(new Date(`${month(0)}T12:00:00`).getTime() - 86_400_000));
    expect(await screen.findByText(`Downloaded: batches-${month(1)}-${lastDay}.csv`)).toBeInTheDocument();
    await user.click(await button('Download: Receipts'));
    await waitFor(() => expect(api.files).toHaveLength(3));
    expect(api.files.slice(1).map(({ kind, query }) => [kind, query.from, query.to, query.separator, query.decimalComma])).toEqual([
      ['batches', month(1), lastDay, 'semicolon', 'true'],
      ['receipts', month(1), lastDay, 'semicolon', 'true'],
    ]);
  });

  it('cannot have a wrong span, and the stock needs none', async () => {
    await open('Ana', '#/money/files');
    await type('From', '2026-03-10');
    await type('To and including', '2026-03-09');
    expect(await screen.findByText('This is before the first day.')).toBeInTheDocument();
    expect(await button('Download: Sales')).toBeDisabled();
    await user.click(await button('Download: Stock'));
    expect(await screen.findByText(`Downloaded: stock-${today}.csv`)).toBeInTheDocument();
    await type('To and including', '');
    expect(await screen.findByText('Enter a date.')).toBeInTheDocument();
    expect(checkSpan({ from: '2025-03-10', to: '2026-03-10' })).toEqual({});
    expect(checkSpan({ from: '2025-03-10', to: '2026-03-11' })).toEqual({ to: 'tooLong' });
    expect(fileName('receipts', { from: '2026-01-01', to: '2026-01-31' }, today)).toBe('receipts-2026-01-01-2026-01-31.csv');
  });

  it('says why one did not come', async () => {
    api.failNext.set('getFile', { ok: false, status: 500 });
    await open('Ana', '#/money/files');
    await user.click(await button('Download: Sales'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(given).toEqual([]);
    await user.click(await button('Download: Sales'));
    expect(await screen.findByText(/^Downloaded: sales/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Spending', () => {
  const photo = new File(['photo'], 'photo.jpg', { type: 'image/jpeg' });
  const scan = async () => {
    await user.click(await button('Scan a receipt'));
    await screen.findByRole('dialog', { name: 'Scan a receipt' });
  };
  const pick = async () => user.upload(await screen.findByLabelText('Photo from this device'), photo);
  const dialog = () => within(screen.getByRole('dialog'));
  const save = () => user.click(dialog().getByRole('button', { name: 'Save' }));
  const isClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  beforeEach(() => {
    requestsWithForms();
    api.receipt = { shop: 'Mill & Sons', date: '2026-12-27', currency: 'EUR', total: 15.5 };
    api.inPhoto = [recognized('FLOUR T500', { quantity: 10, unit: 'kg', paid: 12.4 }), recognized('YEAST DRY', { quantity: 500, unit: 'g', paid: 3.1 })];
    api.answers = { Flour: ['yes', 0], Yeast: ['yes', 1] };
  });

  it('has the receipts, without the sales, which have their own part', async () => {
    await open('Ana', '#/money/spending');
    expect(await screen.findByText('Mill & Sons', { selector: 'li *' })).toBeInTheDocument();
    expect(screen.queryByText('What is left from sales')).not.toBeInTheDocument();
  });

  it('gets a receipt from a photo, put right before it is saved, and leaves the stock as it is', async () => {
    await open('Boris', '#/money/spending');
    await scan();
    await pick();
    expect(await screen.findByText('Compare this with the receipt before you save it.')).toBeInTheDocument();
    expect(api.recognitions).toMatchObject([{ mode: 'receipt', candidates: ['Roll', 'Flour', 'Yeast'], language: 'en' }]);
    expect(dialog().getByText('This saves only what was paid. The amounts in your stock stay as they are.')).toBeInTheDocument();
    expect(dialog().getAllByRole('listitem').map((x) => plain(x.textContent))).toEqual(['FLOUR T50010 kg · Flour12.40 EUR', 'YEAST DRY500 g · Yeast3.10 EUR']);
    const total = dialog().getByRole('textbox', { name: 'Total (EUR)' });
    await user.clear(total);
    await save();
    expect(await dialog().findByText('Enter an amount with up to 2 decimals.')).toBeInTheDocument();
    expect(api.receiptCalls).toEqual([]);
    await user.type(total, '15.6');
    await save();
    await isClosed();
    expect(await screen.findByText('Receipt saved.')).toBeInTheDocument();
    expect(api.receiptCalls).toHaveLength(1);
    expect(api.receiptCalls[0].request).toMatchObject({ shop: 'Mill & Sons', day: '2026-12-27', currency: 'EUR', total: 15.6, lines: [{ name: 'FLOUR T500', itemId: 2, paid: 12.4, quantity: 10, unit: 'kg' }, { name: 'YEAST DRY', itemId: 3 }] });
    expect(api.items.map(({ amount }) => amount)).toEqual([8, 200, 40]);
    await waitFor(() => expect(screen.getAllByText('Mill & Sons', { selector: 'li *' }).length).toBeGreaterThan(1)); // the page has it at once
  });

  it('asks for the day and the total that could not be read, and takes them from the code where there is one', async () => {
    api.receipt = { shop: 'Mill & Sons' };
    await open('Ana', '#/money/spending');
    await scan();
    await pick();
    expect(await screen.findByText('Not everything could be read. Fill in what is missing.')).toBeInTheDocument();
    await save();
    expect(await dialog().findByText('Enter the date on the receipt.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: /^Discard|^Do not save|^Close without/ }));
    await isClosed();
    vi.mocked(readQrCodes).mockResolvedValue(['02345678*0001234*2026-12-28*18:05:59*15.50']);
    await scan();
    await pick();
    expect(await screen.findByText('Compare this with the receipt before you save it.')).toBeInTheDocument();
    expect(dialog().getByLabelText('Date')).toHaveValue('2026-12-28');
    expect(dialog().getByRole('textbox', { name: 'Total (EUR)' })).toHaveValue('15.50');
  });

  it('is saved once, however often it takes, and never twice from two photos', async () => {
    vi.mocked(readQrCodes).mockResolvedValue(['02345678*0001234*2026-12-28*18:05:59*15.50']);
    await open('Ana', '#/money/spending');
    await scan();
    await pick();
    await screen.findByText('Compare this with the receipt before you save it.');
    api.loseNext.add('createReceipt');
    await save();
    expect(await dialog().findByText(/server cannot be reached/i)).toBeInTheDocument();
    await save();
    await isClosed();
    expect(api.receipts).toHaveLength(2);
    expect(new Set(api.receiptCalls.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(1);
    await scan();
    await pick();
    await screen.findByText('Compare this with the receipt before you save it.');
    await save();
    expect(await dialog().findByText(/^This receipt was saved already/)).toBeInTheDocument();
    expect(dialog().queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(api.receipts).toHaveLength(2);
  });

  it('says that an earlier try was saved when it was changed after that', async () => {
    await open('Ana', '#/money/spending');
    await scan();
    await pick();
    await screen.findByText('Compare this with the receipt before you save it.');
    api.loseNext.add('createReceipt');
    await save();
    await dialog().findByText(/server cannot be reached/i);
    await user.type(dialog().getByRole('textbox', { name: 'Shop' }), ' Ltd');
    await save();
    expect(await dialog().findByText(/^This receipt was saved at an earlier try, without your last changes\./)).toBeInTheDocument();
    expect(api.receipts).toHaveLength(2);
  });

  it('says what is wrong with a photo, and sends the same one again', async () => {
    api.failNext.set('recognize', { ok: false, status: 503 });
    await open('Ana', '#/money/spending');
    await scan();
    await pick();
    await user.click(await button('Try again'));
    await screen.findByText('Compare this with the receipt before you save it.');
    expect(preparePhoto).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Ana', 'Set up photo recognition'],
    ['Boris', 'Ask an owner to set up photo recognition.'],
  ] as const)('tells %s what to do when no photos can be read', async (as, what) => {
    api.capabilities = { ...api.capabilities, recognition: false };
    await open(as, '#/money/spending');
    await scan();
    expect(await screen.findByText('Photos cannot be read for this business yet.')).toBeInTheDocument();
    expect(await screen.findByText(what)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Take a photo' })).not.toBeInTheDocument();
  });

  it.each([
    ['Ana', 'en', 'There are no free photos here. They belong to your first household or business.'],
    ['Boris', 'en', 'There are no free photos here. They belong to the first household or business of its owner.'],
    ['Ana', 'bg', 'Тук няма безплатни снимки. Те са в първото ти домакинство или първата ти фирма.'],
    ['Ana', 'es', 'Aquí no hay fotos gratuitas. Están en tu primer hogar o negocio.'],
  ] as const)('tells %s in %s that the free photos are elsewhere', async (as, language, text) => {
    localStorage.setItem(languageKey, language);
    api.capabilities = { ...api.capabilities, recognition: false, allowance: { plan: 'none', limit: { photos: 0, left: 0 } } };
    await open(as, '#/money/spending');
    await user.click(await button(/^(Scan a receipt|Сканирай касов бон|Escanear un ticket)$/));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

it.each([
  ['bg', 'Пари', /^Това е преглед, а не счетоводство/, 'Изтегли'],
  ['es', 'Dinero', /^Esto es un resumen, no una contabilidad/, 'Descargar'],
] as const)('speaks %s', async (language, place, overview, get) => {
  localStorage.setItem(languageKey, language);
  await open('Ana');
  expect(await screen.findByRole('heading', { level: 1, name: place })).toBeInTheDocument();
  expect(await screen.findByText(overview)).toBeInTheDocument();
  await waitFor(() => expect(plain(screen.getByRole('main').textContent)).toContain('50,00 EUR'));
  expect(screen.getAllByRole('combobox')[0].textContent?.toLowerCase()).toContain(monthName(0, language).toLowerCase().split(' ')[0]);
  act(() => void (window.location.hash = '#/money/files'));
  await waitFor(async () => expect((await screen.findAllByRole('button', { name: new RegExp(`^${get}`) })).length).toBe(4));
  expect(screen.getAllByRole('combobox')[0]).toHaveTextContent('12,50');
});

it('is not a place for staff, whatever address they open', async () => {
  for (const part of ['', '/spending', '/files']) {
    const page = await open('Vera', `#/money${part}`);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('heading', { level: 1, name: 'Money' })).not.toBeInTheDocument();
    expect(screen.queryByText(/overview, not bookkeeping/)).not.toBeInTheDocument();
    page.close();
  }
  expect(gateway.calls.filter(({ path }) => /insights|receipts|business\/|recognition|capabilities/.test(path))).toEqual([]);
});
