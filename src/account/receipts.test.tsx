// The receipts of a household (CM-128) in the whole app with a fake gateway: they wait on the device of the account that
// scanned them, are cleared with it, and nobody else sees or sends them. The receipts are made up.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { preparePhoto } from '../photo/preparePhoto';
import { readQrCodes } from '../scan/readQrCodes';
import { button, choose, confirm, freshBrowserPerTest, gateway, item, openPage, signInAs, signInButton, user } from '../test/accountPages';
import { FakeInventoryApi, recognized } from '../test/fakeInventory';
import { engine, enteredKey, FakeRecognitionService } from '../test/fakeRecognition';
import { openDeviceData, type DeviceData } from './deviceData';

vi.mock('../photo/preparePhoto', () => ({ preparePhoto: vi.fn() }));
vi.mock('../scan/readQrCodes', () => ({ readQrCodes: vi.fn() }));

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const fiscalCode = '02345678*0001234*2026-12-28*18:05:59*2.58';
const saved = '2.58 EUR at Corner shop saved';
const waiting = '2.58 EUR at Corner shop waits on this device and is sent later.';
const lost = '1 change has not been sent yet and will be lost.';

freshBrowserPerTest();
beforeAll(() => Promise.all([import('../photo/PhotoTask'), import('../receipts/ReceiptNotice')]));
const RealRequest = globalThis.Request;
beforeEach(() => {
  // Node's Request takes no photo of jsdom; the form it is sent in has a test in src/inventory/client.test.ts.
  vi.stubGlobal(
    'Request',
    class extends RealRequest {
      constructor(url: RequestInfo | URL, init?: RequestInit) {
        super(url, init?.body instanceof FormData ? { ...init, body: 'a photo' } : init);
      }
    },
  );
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
  vi.mocked(readQrCodes).mockReset().mockResolvedValue([fiscalCode]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Ana and Boris share Home, whose photos all show the same receipt; `who` is on its list. */
async function open(who: string, before?: { readonly home: string; readonly book: FakeInventoryApi }) {
  const home = before?.home ?? gateway.household('Home', ['Ana', 'Boris']);
  const book = before?.book ?? new FakeInventoryApi({ inPhoto: [recognized('Milk', { paid: 2.58 })], receipt: { shop: 'Corner shop' } });
  if (before === undefined) {
    gateway.list(listId, home, ['milk', 'bread']);
    gateway.receipts.set(home, book);
    gateway.recognition.set(home, new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('ABCD') })] }));
  }
  const page = await signInAs(who);
  act(() => void (window.location.hash = `#/l/${listId}`));
  await item('bread');
  return { page, home, book };
}

async function scan(name = 'Confirm (1)'): Promise<void> {
  await user.click(await button('Scan'));
  await user.upload(await screen.findByLabelText('Photo from this device'), new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }));
  await screen.findByRole('dialog', { name: 'Is this right?' });
  await user.click(await button(name));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

const offline = async (): Promise<never> => {
  throw new TypeError('Failed to fetch');
};
const storageNames = async () => (await indexedDB.databases()).map(({ name }) => name);

describe('a scanned receipt', () => {
  it('goes to the household of the list, in the name of whoever scanned it', async () => {
    const { page, book } = await open('Ana');
    await scan();
    expect(await screen.findByText(saved)).toBeInTheDocument();
    expect(book.receipts).toMatchObject([{ memberId: gateway.cookie, request: { fiscalId: fiscalCode, total: 2.58, lines: [{ name: 'Milk', listId }] } }]);
    expect(await page.account.unsent()).toBe(0);
    await user.click(await button('Undo'));
    await waitFor(() => expect(book.receipts).toEqual([]));
    expect(await item('milk')).toBeChecked();
  });

  it('that another member saved says so', async () => {
    const { page, home, book } = await open('Ana');
    await scan();
    await screen.findByText(saved);
    page.close();
    await open('Boris', { home, book });
    await scan('Save the receipt');
    expect(await screen.findByText('Someone else in the household saved this one today.')).toBeInTheDocument();
    expect(book.receipts).toHaveLength(1);
  });

  it('waits over a reload, and is sent then', async () => {
    const { page, book } = await open('Ana');
    const save = vi.spyOn(book, 'createReceipt').mockImplementation(offline);
    await scan();
    expect(await screen.findByText(waiting)).toBeInTheDocument();
    page.close();
    save.mockRestore();
    openPage();
    expect(await screen.findByText(saved)).toBeInTheDocument();
    expect(book.receipts).toHaveLength(1);
  });

  it('is warned about before signing out, and cleared with it', async () => {
    const { page, book } = await open('Ana');
    const ana = gateway.cookie as string;
    vi.spyOn(book, 'createReceipt').mockImplementation(offline);
    await scan();
    await screen.findByText(waiting);
    expect(await page.account.unsent()).toBe(1);
    expect(await storageNames()).toContain(`checkme-receipts@${ana}`);

    await choose('Sign out');
    expect(await screen.findByText(lost)).toBeInTheDocument();
    await user.click(await button('Cancel'));
    await choose('Sign out');
    await screen.findByText(lost);
    await confirm('Sign out');
    expect(await signInButton()).toBeInTheDocument();
    await waitFor(async () => expect(await storageNames()).not.toContain(`checkme-receipts@${ana}`));
    expect(book.receipts).toEqual([]);
  });

  it('stays with its account when somebody else signs in, who does not send it', async () => {
    const { page, home, book } = await open('Ana');
    const save = vi.spyOn(book, 'createReceipt').mockImplementation(offline);
    await scan();
    await screen.findByText(waiting);
    page.close();
    save.mockRestore();
    gateway.cookie = null;
    const boris = await open('Boris', { home, book });
    expect(await boris.page.account.unsent()).toBe(0);
    expect(boris.page.account.getState().leftBehind).toMatchObject({ name: 'Ana', count: 1 });
    expect(book.receipts).toEqual([]);
  });

  it('is dropped when its account leaves the household', async () => {
    const { page, home, book } = await open('Ana');
    vi.spyOn(book, 'createReceipt').mockImplementation(offline);
    await scan();
    await screen.findByText(waiting);
    gateway.setMember(home, 'Boris', 'owner');
    expect(await page.account.leaveHousehold(home)).toBeNull();
    await waitFor(async () => expect(await page.account.unsent()).toBe(0));
  });

  it('is only ticked off for a household whose InventoryService keeps none', async () => {
    const { book } = await open('Ana');
    book.receipts = undefined;
    await user.click(await button('Scan'));
    await user.upload(await screen.findByLabelText('Photo from this device'), new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }));
    const sheet = await screen.findByRole('dialog', { name: 'Is this right?' });
    expect(within(sheet).queryByText(/EUR/)).not.toBeInTheDocument();
    await user.click(await button('Confirm (1)'));
    expect(await item('milk')).toBeChecked();
    expect(book.receiptCalls).toEqual([]);
  });
});

describe('the data of an account that was closed', () => {
  const unavailable = async () => new Response('{}', { status: 503 });

  it.each([['ana'], [null]])('is still counted, and nothing fails: owner %s', async (owner) => {
    const data = openDeviceData('', owner, unavailable);
    expect(await data.unsent()).toBe(0);
    data.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await data.unsent()).toBe(0);
    await data.sync();
    await data.receipts?.undo();
  });

  it('still has the receipt that waits', async () => {
    const data = openDeviceData('', 'ana', unavailable);
    await data.receipts?.save('home', { day: '2026-12-29', currency: 'EUR', total: 2.58, lines: [] });
    data.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await data.unsent()).toBe(1);
  });

  it('is dropped later when its page is closed while it leaves the household', async () => {
    const { page, home } = await open('Ana');
    await waitFor(() => expect(page.account.getState().documents[home]).toHaveLength(1));
    gateway.setMember(home, 'Boris', 'owner');
    const data = page.data.at(-1);
    vi.spyOn(data as DeviceData, 'forgetHousehold').mockRejectedValue(new DOMException('closed', 'InvalidStateError'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await page.account.leaveHousehold(home)).toBeNull();
    await waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('could not be dropped'), expect.anything()));
    expect(page.account.getState().documents[home]).toHaveLength(1); // noted, for the next start
    warn.mockRestore();
  });
});
