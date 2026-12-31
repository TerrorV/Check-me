// No price reaches a screen of staff (CM-138): every place of the portal is opened, with amounts of money that occur nowhere else.
// The server keeps prices from staff; so do the pages, should it once forget to.
import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Recipe } from '../inventory/client';
import { dayAfter } from '../inventory/expiry';
import { languageKey, languages } from '../i18n/languages';
import { dayOf } from '../receipts/day';
import { freshBrowserPerTest, gateway, openPortal, user } from '../test/accountPages';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import { businessLanguages } from './texts';

freshBrowserPerTest();
await businessLanguages.load('en');

const today = dayOf(new Date());
const now = new Date().toISOString();
const rolls: Recipe = {
  ...{ id: 1, name: 'Rolls', servings: 1, otherCost: 91.97 },
  ...{ product: { itemId: 1, quantity: 20, unit: 'pcs', mode: 'forStock' }, lines: [{ id: 11, itemId: 2, quantity: 500, unit: 'g' }] },
};
/** Every amount of money begins with a 9 and two digits of its own; no amount of anything else does. */
const money = /9[1-9][.,]\d\d|EUR|€|\$/;

let bakery = '';
let api: FakeInventoryApi;
beforeEach(() => {
  bakery = gateway.business('Rye & Co', ['Ana', 'Boris', 'Vera'], { Vera: 'staff' });
  const by = gateway.accountId('Vera');
  api = new FakeInventoryApi({
    items: [
      stockItem(1, 'Roll', { amount: 8, barcodes: ['3800123456786'], sellingPrice: 97.31, reorderThreshold: 10, madeBy: { recipeId: 1, recipeName: 'Rolls', mode: 'forStock' } }),
      stockItem(2, 'Flour', { baseUnit: 'g', amount: 200, reorderThreshold: 1000, sellingPrice: 92.17, portions: [{ expiresAt: dayAfter(today, 2), amount: 200 }] }),
    ],
    recipes: [rolls],
    sales: [
      {
        ...{ id: 1, createdAt: now, memberId: by, undoneAt: null, undoneByMemberId: null, missing: [] },
        items: [{ itemId: 1, quantity: 3, unit: 'pcs', name: 'Roll', recipeId: null, lines: [{ itemId: 1, quantity: 3, unit: 'pcs', baseUnit: 'pcs', taken: 3, missing: 0 }] }],
      },
    ],
    batches: [
      {
        ...{ id: 1, createdAt: now, memberId: by, undoneAt: null, undoneByMemberId: null, recipeName: 'Rolls', itemId: 1, good: 18, failed: 2, unit: 'pcs', expiresOn: null, lines: [] },
        cost: { currency: 'EUR', total: 95.43, perPiece: 94.71, complete: true },
      },
    ],
    receipts: [{ shop: 'Mill & Sons', day: today, currency: 'EUR', total: 93.4, lines: [{ name: 'FLOUR T500', quantity: 1, unit: 'kg', paid: 93.4, itemId: 2 }] }],
  });
  gateway.counters.set(bakery, api);
});

/** All that is on the screen or read out from it, the values of fields included. */
const shown = (): string => {
  const page = document.body.cloneNode(true) as HTMLElement;
  page.querySelectorAll('style, script, svg').forEach((x) => x.remove());
  const attributes = [...page.querySelectorAll('*')].flatMap((x) => ['aria-label', 'title', 'alt', 'placeholder'].map((name) => x.getAttribute(name) ?? ''));
  return [page.textContent, ...attributes, ...[...document.querySelectorAll('input, textarea')].map((x) => (x as HTMLInputElement).value)].join('\n');
};
const places = ['#/today', '#/sell', '#/sell/last', '#/make', '#/make/last', '#/stock', '#/stock/1', '#/stock/2', '#/stock/import', '#/money', '#/money/spending', '#/money/files', '#/team'];

/** Nothing is being read any more, and nothing changes. */
async function settled(): Promise<void> {
  let before = '';
  await waitFor(
    () => {
      const [last, text] = [before, shown()];
      before = text;
      expect(document.querySelector('[role="progressbar"]')).toBeNull();
      expect(document.querySelector('main')).not.toBeEmptyDOMElement();
      expect(text).toBe(last);
    },
    { interval: 100 },
  );
}

/** Opens every place, and what a tap opens in it. Gives where there was money, if only for a moment, and which. */
async function walk(): Promise<ReadonlyMap<string, string>> {
  const found = new Map<string, string>();
  let at = '';
  const look = (): void => {
    const [amount] = money.exec(shown()) ?? [];
    if (amount !== undefined) {
      found.set(at, amount);
    }
  };
  const observer = new MutationObserver(look);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  for (const hash of places) {
    act(() => void (window.location.hash = hash));
    at = hash;
    await settled();
    look();
    if (hash === '#/sell' || hash === '#/make') {
      at = `${hash}, a tap`;
      await user.click((await screen.findAllByRole('button', { name: /^Roll/ }))[0]);
      await settled();
      look();
    }
    if (hash === '#/make') {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
  }
  observer.disconnect();
  return found;
}

describe('a screen of staff', () => {
  it.each(languages.flatMap((language) => [[language, false] as const, [language, true] as const]))('has no price in %s, also when the server sends them: %s', async (language, isLeaking) => {
    gateway.forgetsToHidePrices = isLeaking;
    localStorage.setItem(languageKey, language);
    gateway.signIn('Vera');
    openPortal('#/today');
    await screen.findByRole('navigation');
    expect([...(await walk())]).toEqual([]);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/9[1-9]\.\d\d|"sellingPrice"|"otherCost"/);
    expect(gateway.calls.filter(({ path }) => /business\/|insights|receipts|prices|costs?\b|documents|invitations|recognition/.test(path.split('/api/').at(-1) ?? ''))).toEqual([]);
  });

  it('has none that whoever became staff had seen here before', async () => {
    gateway.signIn('Boris');
    openPortal('#/today');
    await screen.findByRole('navigation');
    // The same walk finds them for a member: it would for staff.
    expect([...(await walk()).keys()]).toEqual(expect.arrayContaining(['#/today', '#/sell', '#/sell, a tap', '#/stock', '#/stock/1', '#/money/spending']));
    act(() => void (window.location.hash = '#/today'));
    gateway.setMember(bakery, 'Boris', 'staff');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Money' })).not.toBeInTheDocument());
    expect([...(await walk())]).toEqual([]);
  });
});
