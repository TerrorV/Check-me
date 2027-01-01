// What gets into the stock of a business (CM-146): an item added by hand, a list connected on "Put away", and what was ticked
// off there; for an owner, a member and staff.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { readWantedPhoto } from '../../account/accountStorage';
import type { IntakeEntry } from '../../inventory/client';
import { languageKey } from '../../i18n/languages';
import { button, freshBrowserPerTest, gateway, openPortal, user } from '../../test/accountPages';
import { FakeInventoryApi, stockItem } from '../../test/fakeInventory';
import { businessLanguages } from '../texts';

freshBrowserPerTest();
await businessLanguages.load('en');

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const shelf = { id: 1, name: 'Shelf' };
const flour: Partial<IntakeEntry> = { id: 31, name: 'Flour', quantity: 2, unit: 'kg', barcode: null, suggestedItemId: null };

let bakery = '';
let api: FakeInventoryApi;
beforeEach(() => {
  bakery = gateway.business('Rye & Co', ['Ana', 'Boris', 'Vera'], { Vera: 'staff' });
  api = new FakeInventoryApi({ items: [stockItem(3, 'Flour', { baseUnit: 'kg', amount: 5 })], locations: [shelf] });
  gateway.counters.set(bakery, api);
});

async function open(as: 'Ana' | 'Boris' | 'Vera', hash = '#/stock') {
  gateway.signIn(as);
  const page = openPortal(hash);
  await screen.findByRole('navigation');
  return page;
}

describe.each(['Ana', 'Boris'] as const)('%s', (who) => {
  it('adds an item with its amount and place, and comes to what it costs', async () => {
    api.items = [];
    await open(who);
    expect(await screen.findByText(/^There is nothing in stock yet\. “Add item” is for .* “Bring in a spreadsheet” for/)).toBeInTheDocument();
    const add = await button('Add item');
    expect(add).toHaveClass('MuiButton-contained');
    await user.click(add);
    const dialog = within(await screen.findByRole('dialog', { name: 'Add item' }));
    await user.type(dialog.getByLabelText('Name'), 'Sugar');
    await user.type(dialog.getByLabelText('Quantity'), '3');
    await user.click(dialog.getByRole('button', { name: 'kg' }));
    await user.type(dialog.getByLabelText('Place (optional)'), 'Shelf');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('dialog', { name: 'Sugar' })).toBeInTheDocument();
    expect(api.items).toEqual([expect.objectContaining({ name: 'Sugar', baseUnit: 'kg', amount: 3, locations: [shelf] })]);
  });

  it('adds to an item that is there, and stays at the table', async () => {
    await open(who);
    await user.click(await button('Add item'));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add item' }));
    await user.type(dialog.getByLabelText('Name'), 'flour');
    await user.type(dialog.getByLabelText('Quantity'), '2');
    await user.click(dialog.getByRole('button', { name: 'Add to this item' }));
    expect(await screen.findByText(/^In stock now: Flour, 7.kg\.$/)).toBeInTheDocument();
    expect(api.items).toEqual([expect.objectContaining({ name: 'Flour', amount: 7 })]);
  });

  it('connects a list on “Put away”, and puts away what was ticked off', async () => {
    gateway.list(listId, bakery, [], { name: 'Supplies' });
    await open(who);
    await user.click(await screen.findByRole('link', { name: 'Put away' }));
    gateway.changeDocument(listId, { name: 'Supplier' }); // somebody else, meanwhile
    await user.click(await button('Connect “Supplies”'));
    expect(await screen.findByText(/^“(Supplies|Supplier)” is connected\./)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Connect a list' })).not.toBeInTheDocument();
    expect(gateway.document(listId)).toMatchObject({ name: 'Supplier', feedsInventory: true });
    api.entries = [{ ...base, ...flour } as IntakeEntry];
    await user.click(await button('Refresh'));
    const card = within(await screen.findByRole('region', { name: 'Flour' }));
    await user.click(card.getByRole('button', { name: 'Put away' }));
    expect(await screen.findByText(/^Put away Flour/)).toBeInTheDocument();
    expect(api.items.reduce((sum, { amount }) => sum + amount, 0)).toBe(7);
  });
});

/** What every entry has. */
const base = { note: null, memberId: null, tickedAt: '2026-12-31T10:00:00Z', createdAt: '2026-12-31T10:00:00Z', status: 'pending' };

it('makes the first list, connected', async () => {
  await open('Ana', '#/stock/putaway');
  await user.click(await button('Make the list “Shopping”'));
  await waitFor(() => expect(gateway.documentsOf(bakery)).toEqual([expect.objectContaining({ kind: 'list', name: 'Shopping', feedsInventory: true })]));
  expect(screen.queryByRole('region', { name: 'Connect a list' })).not.toBeInTheDocument();
});

it('a photo starts in the app for the household, with the list that is connected', async () => {
  api.capabilities = { ...api.capabilities, recognition: true, modes: ['auto'] };
  gateway.list(listId, bakery, [], { name: 'Supplies', feedsInventory: true });
  await open('Ana');
  await user.click(await button('Photo or receipt'));
  expect(readWantedPhoto()).toEqual({ listId, purpose: 'bought' });
});

describe('staff', () => {
  it('add no item and connect no list, and are told whom to ask', async () => {
    gateway.list(listId, bakery, [], { name: 'Supplies' });
    await open('Vera');
    await screen.findByRole('link', { name: 'Put away' });
    expect(screen.queryByRole('button', { name: /^Add item|^Scan|^Photo/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Put away' }));
    expect(await screen.findByText('What is ticked off on a connected list arrives here. If nothing comes, ask an owner or a member to connect a list on this page.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Connect|^Make/ })).not.toBeInTheDocument();
    expect(gateway.calls.filter(({ path }) => path.includes('/documents'))).toEqual([]);
  });

  it('put away into an item that is there, and make none', async () => {
    api.entries = [{ ...base, ...flour, suggestedItemId: 3 } as IntakeEntry, { ...base, ...flour, id: 32, name: 'Yeast' } as IntakeEntry];
    await open('Vera', '#/stock/putaway');
    const yeast = within(await screen.findByRole('region', { name: 'Yeast' }));
    await user.click(yeast.getByRole('button', { name: 'Put away' }));
    expect(yeast.getByText('Pick the item. Only an owner or a member can make a new one.')).toBeInTheDocument();
    expect(yeast.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
    expect(api.assigned).toEqual([]);
    await user.click(within(screen.getByRole('region', { name: 'Flour' })).getByRole('button', { name: 'Put away' }));
    expect(await screen.findByText(/^Put away Flour/)).toBeInTheDocument();
    expect(api.items).toEqual([expect.objectContaining({ name: 'Flour', amount: 7 })]);
  });

  it('are told in an empty stock who adds the first', async () => {
    api.items = [];
    await open('Vera');
    expect(await screen.findByText('There is nothing in stock yet. An owner or a member has to add the products and materials first.')).toBeInTheDocument();
  });
});

it.each([
  ['bg', 'Добави продукт', 'Прибиране', 'Свържи „Supplies“'],
  ['es', 'Añadir producto', 'Colocar', 'Conectar «Supplies»'],
] as const)('is worded in %s', async (language, add, putAway, connect) => {
  await businessLanguages.load(language);
  localStorage.setItem(languageKey, language);
  gateway.list(listId, bakery, [], { name: 'Supplies' });
  await open('Ana');
  expect(await button(add)).toBeInTheDocument();
  await user.click(await screen.findByRole('link', { name: putAway }));
  expect(await button(connect)).toBeInTheDocument();
});
