import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, proposal, stockItem } from '../test/fakeInventory';
import type { Recipe } from './client';
import { inventorySettingsKey, type InventorySettings } from './settings';

const saved: InventorySettings = { baseUrl: 'http://inventory.test:5190', apiKey: 'household-key' };

const milk = stockItem(1, 'Milk', { baseUnit: 'l', amount: 2, defaultConsumptionUnit: 'ml' });
const flour = stockItem(2, 'Flour', { baseUnit: 'g', amount: 750 });
const eggs = stockItem(3, 'Eggs', { amount: 6 });

const breakfast = () =>
  proposal(
    1,
    [
      { itemId: 1, quantity: 250, unit: 'ml' },
      { itemId: 3, quantity: 2, unit: 'pcs' },
    ],
    { note: 'Breakfast' },
  );
const sale = () => proposal(2, [{ itemId: 2, quantity: 0.5, unit: 'kg' }], { kind: 'sale', note: null });

const pancakes: Recipe = {
  id: 20,
  name: 'Pancakes',
  servings: 4,
  product: null,
  lines: [
    { id: 1, itemId: 1, quantity: 300, unit: 'ml' },
    { id: 2, itemId: 2, quantity: 125, unit: 'g' },
    { id: 3, itemId: 3, quantity: 1, unit: 'pcs' },
  ],
};
const omelette: Recipe = { id: 21, name: 'Omelette', servings: 1, product: null, lines: [{ id: 4, itemId: 3, quantity: 3, unit: 'pcs' }] };

function renderDeductions(api: FakeInventoryApi, hash = '#/inventory/deductions') {
  localStorage.setItem(inventorySettingsKey, JSON.stringify(saved));
  window.history.replaceState(null, '', `/${hash}`);
  const user = userEvent.setup();
  render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
  return { user };
}

const card = (title: string) => screen.getByRole('region', { name: title });
const findCard = (title: string) => screen.findByRole('region', { name: title });
const line = (region: HTMLElement, item: string) => within(region).getByRole('group', { name: item });
const quantity = (region: HTMLElement, item: string) => within(line(region, item)).getByRole('textbox', { name: 'Quantity' });
const unitButtons = (region: HTMLElement, item: string) =>
  within(within(line(region, item)).getByRole('group', { name: 'Unit' }))
    .getAllByRole('button')
    .map((b) => b.textContent);
const pressedUnit = (region: HTMLElement, item: string) =>
  within(within(line(region, item)).getByRole('group', { name: 'Unit' }))
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.textContent);
const press = (region: HTMLElement, name: string) => within(region).getByRole('button', { name });
const status = () => screen.findByRole('status');

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => import('./InventorySection'));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('deductions list', () => {
  it('opens from the Deductions tab and lists proposed consumption with each line', async () => {
    const api = new FakeInventoryApi({
      items: [milk, flour, eggs],
      proposals: [breakfast(), sale(), proposal(3, [{ itemId: 2, quantity: 1, unit: 'g' }], { status: 'confirmed', note: 'Old' })],
    });
    const { user } = renderDeductions(api, '#/inventory/stock');
    await screen.findByRole('list', { name: 'Items' });

    await user.click(screen.getByRole('tab', { name: 'Deductions' }));

    expect(window.location.hash).toBe('#/inventory/deductions');
    const first = await findCard('Breakfast');
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'From a recipe',
      'Breakfast',
      'Sale deduction',
    ]);
    expect(within(first).getByText(/^Manual ·/)).toBeInTheDocument();
    expect(quantity(first, 'Milk')).toHaveValue('250');
    expect(pressedUnit(first, 'Milk')).toEqual(['ml']);
    expect(unitButtons(first, 'Milk')).toEqual(['ml', 'l']);
    expect(within(line(first, 'Milk')).getByText(/2 l in stock/)).toBeInTheDocument();
    expect(quantity(first, 'Eggs')).toHaveValue('2');
    expect(quantity(card('Sale deduction'), 'Flour')).toHaveValue('0.5');
    expect(pressedUnit(card('Sale deduction'), 'Flour')).toEqual(['kg']);
    expect(screen.queryByRole('region', { name: 'Old' })).not.toBeInTheDocument();
    expect(api.calls).toContain('getProposals');
  });

  it('says when there is nothing to confirm', async () => {
    renderDeductions(new FakeInventoryApi({ items: [milk] }));

    expect(await screen.findByText('Nothing to confirm.')).toBeInTheDocument();
  });

  it('explains a failed load and tries again', async () => {
    const api = new FakeInventoryApi({ items: [milk], proposals: [breakfast()] });
    api.failNext.set('getProposals', { ok: false, status: 401 });
    const { user } = renderDeductions(api);

    expect(await screen.findByText('InventoryService refused the API key. Check the settings.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await findCard('Breakfast')).toBeInTheDocument();
  });
});

describe('editing lines', () => {
  it('saves a new quantity and unit for a line', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [breakfast()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Breakfast');
    expect(press(region, 'Save changes')).toBeDisabled();

    await user.clear(quantity(region, 'Milk'));
    await user.type(quantity(region, 'Milk'), '0,3');
    await user.click(within(line(region, 'Milk')).getByRole('button', { name: 'l' }));
    await user.click(press(region, 'Save changes'));

    expect(await within(region).findByText('Changes saved.')).toBeInTheDocument();
    expect(api.replaced).toEqual([
      {
        proposalId: 1,
        lines: [
          { itemId: 1, quantity: 0.3, unit: 'l' },
          { itemId: 3, quantity: 2, unit: 'pcs' },
        ],
      },
    ]);
    expect(quantity(region, 'Milk')).toHaveValue('0.3');
    expect(pressedUnit(region, 'Milk')).toEqual(['l']);
    expect(press(region, 'Save changes')).toBeDisabled();
    // Nothing is used until the proposal is confirmed.
    expect(api.items.find((x) => x.id === 1)?.amount).toBe(2);
  });

  it('checks the quantity before sending anything', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [breakfast()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Breakfast');

    await user.clear(quantity(region, 'Eggs'));
    await user.click(press(region, 'Confirm'));
    expect(within(line(region, 'Eggs')).getByText('Enter the quantity.')).toBeInTheDocument();

    await user.type(quantity(region, 'Eggs'), '1.2345');
    await user.click(press(region, 'Save changes'));
    expect(within(line(region, 'Eggs')).getByText('Use a number with up to 3 decimals.')).toBeInTheDocument();

    expect(api.calls).not.toContain('replaceProposalLines');
    expect(api.calls).not.toContain('confirmProposal');
  });

  it('shows the 422 unit error on the line and narrows its units', async () => {
    // The item's units changed on the server after the screen loaded.
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [breakfast()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Breakfast');
    api.items = api.items.map((x) => (x.id === 1 ? { ...x, allowedUnits: ['ml'] } : x));

    await user.click(within(line(region, 'Milk')).getByRole('button', { name: 'l' }));
    await user.click(press(region, 'Save changes'));

    expect(await within(line(region, 'Milk')).findByRole('alert')).toHaveTextContent('Milk cannot be measured in l. Use ml.');
    expect(unitButtons(region, 'Milk')).toEqual(['ml', 'l']);
    await user.click(within(line(region, 'Milk')).getByRole('button', { name: 'ml' }));
    expect(unitButtons(region, 'Milk')).toEqual(['ml']);
    expect(api.replaced).toEqual([]);
  });
});

describe('confirm and reject', () => {
  it('confirms a proposal: the stock is used up and the proposal leaves the list', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [breakfast(), sale()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Breakfast');

    await user.click(press(region, 'Confirm'));

    expect(await status()).toHaveTextContent('Confirmed “Breakfast”. Used Milk 250 ml, Eggs 2 pcs.');
    expect(screen.queryByRole('region', { name: 'Breakfast' })).not.toBeInTheDocument();
    expect(card('Sale deduction')).toBeInTheDocument();
    expect(api.items.map((x) => [x.name, x.amount])).toEqual([
      ['Milk', 1.75],
      ['Flour', 750],
      ['Eggs', 4],
    ]);
    expect(api.movements.map((m) => [m.itemId, m.delta, m.reason, m.note])).toEqual([
      [1, -0.25, 'consumption', 'Breakfast'],
      [3, -2, 'consumption', 'Breakfast'],
    ]);
    expect(api.proposals.find((p) => p.id === 1)?.status).toBe('confirmed');
  });

  it('saves unsaved edits before confirming', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [sale()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Sale deduction');

    await user.click(within(line(region, 'Flour')).getByRole('button', { name: 'g' }));
    await user.clear(quantity(region, 'Flour'));
    await user.type(quantity(region, 'Flour'), '200');
    await user.click(press(region, 'Confirm'));

    expect(await status()).toHaveTextContent('Confirmed “Sale deduction”. Used Flour 200 g.');
    expect(api.replaced).toEqual([{ proposalId: 2, lines: [{ itemId: 2, quantity: 200, unit: 'g' }] }]);
    expect(api.calls.filter((c) => c === 'replaceProposalLines' || c === 'confirmProposal')).toEqual([
      'replaceProposalLines',
      'confirmProposal',
    ]);
    expect(api.items.find((x) => x.id === 2)?.amount).toBe(550);
    expect(api.movements.map((m) => m.reason)).toEqual(['sale']);
  });

  it('shows every short line from a 409 and uses nothing', async () => {
    const api = new FakeInventoryApi({
      items: [milk, flour, eggs],
      proposals: [
        proposal(
          4,
          [
            { itemId: 1, quantity: 2.5, unit: 'l' },
            { itemId: 2, quantity: 100, unit: 'g' },
            { itemId: 3, quantity: 4, unit: 'pcs' },
            { itemId: 3, quantity: 4, unit: 'pcs' },
          ],
          { note: 'Big bake' },
        ),
      ],
    });
    const { user } = renderDeductions(api);
    const region = await findCard('Big bake');

    await user.click(press(region, 'Confirm'));

    expect(await within(region).findByText('Not enough stock for 2 lines. Nothing was used.')).toBeInTheDocument();
    expect(within(line(region, 'Milk')).getByText('Short: 2 l in stock, this takes 2.5 l.')).toBeInTheDocument();
    expect(within(line(region, 'Flour')).queryByText(/^Short:/)).not.toBeInTheDocument();
    const eggLines = within(region).getAllByRole('group', { name: 'Eggs' });
    expect(within(eggLines[0]).queryByText(/^Short:/)).not.toBeInTheDocument();
    expect(within(eggLines[1]).getByText('Short: 2 pcs in stock, this takes 4 pcs.')).toBeInTheDocument();
    expect(api.movements).toEqual([]);
    expect(api.items.map((x) => x.amount)).toEqual([2, 750, 6]);
    expect(api.proposals[0].status).toBe('proposed');

    // Fix the short lines and confirm again.
    await user.clear(quantity(region, 'Milk'));
    await user.type(quantity(region, 'Milk'), '1.5');
    expect(within(region).queryByText(/^Short:/)).not.toBeInTheDocument();
    await user.clear(within(eggLines[1]).getByRole('textbox', { name: 'Quantity' }));
    await user.type(within(eggLines[1]).getByRole('textbox', { name: 'Quantity' }), '2');
    await user.click(press(region, 'Confirm'));

    expect(await status()).toHaveTextContent('Confirmed “Big bake”.');
    expect(api.items.map((x) => x.amount)).toEqual([0.5, 650, 0]);
  });

  it('shows the shortfall against the lines saved just before the confirm', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [breakfast()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Breakfast');

    await user.clear(quantity(region, 'Eggs'));
    await user.type(quantity(region, 'Eggs'), '7');
    await user.click(press(region, 'Confirm'));

    expect(await within(line(region, 'Eggs')).findByText('Short: 6 pcs in stock, this takes 7 pcs.')).toBeInTheDocument();
    expect(api.replaced).toHaveLength(1);
    expect(press(region, 'Save changes')).toBeDisabled();
  });

  it('rejects a proposal without using stock', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [breakfast()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Breakfast');

    await user.click(press(region, 'Reject'));

    expect(await status()).toHaveTextContent('Rejected “Breakfast”. No stock was used.');
    expect(await screen.findByText('Nothing to confirm.')).toBeInTheDocument();
    expect(api.proposals[0].status).toBe('rejected');
    expect(api.movements).toEqual([]);
  });

  it('drops a proposal that was decided elsewhere', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [breakfast()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Breakfast');
    api.proposals = api.proposals.map((p) => ({ ...p, status: 'rejected' }));

    await user.click(press(region, 'Confirm'));

    expect(await status()).toHaveTextContent('“Breakfast” was already rejected elsewhere.');
    expect(screen.queryByRole('region', { name: 'Breakfast' })).not.toBeInTheDocument();
  });

  it('explains a proposal whose lines are gone and a failed call', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], proposals: [breakfast()] });
    const { user } = renderDeductions(api);
    const region = await findCard('Breakfast');

    api.failNext.set('confirmProposal', { ok: false, status: 409, code: 'proposal-empty', title: 'Consumption proposal has no lines.' });
    await user.click(press(region, 'Confirm'));
    expect(await within(region).findByText('This deduction has no lines left: their items were deleted. Reject it.')).toBeInTheDocument();

    api.failNext.set('rejectProposal', { ok: false, status: 0 });
    await user.click(press(region, 'Reject'));
    expect(await within(region).findByText(/Could not reach InventoryService/)).toBeInTheDocument();
    expect(card('Breakfast')).toBeInTheDocument();
  });
});

describe('proposing a recipe', () => {
  it('scales the picked recipe to the servings and lists the new proposal', async () => {
    const api = new FakeInventoryApi({ items: [milk, flour, eggs], recipes: [pancakes, omelette] });
    const { user } = renderDeductions(api);
    const form = await screen.findByRole('form', { name: 'From a recipe' });
    const picker = within(form).getByRole('combobox', { name: 'Recipe' });
    expect(within(picker).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Omelette (1 serving)',
      'Pancakes (4 servings)',
    ]);

    await user.selectOptions(picker, 'Pancakes (4 servings)');
    expect(within(form).getByRole('textbox', { name: 'Servings' })).toHaveValue('4');
    await user.clear(within(form).getByRole('textbox', { name: 'Servings' }));
    await user.type(within(form).getByRole('textbox', { name: 'Servings' }), '6');
    await user.click(within(form).getByRole('button', { name: 'Propose' }));

    expect(await status()).toHaveTextContent('Proposed Pancakes for 6 servings. Check the lines, then confirm.');
    expect(api.proposed).toEqual([{ recipeId: 20, servings: 6 }]);
    const region = await findCard('Pancakes for 6 servings');
    expect(within(region).getByText(/^Recipe ·/)).toBeInTheDocument();
    expect(quantity(region, 'Milk')).toHaveValue('450');
    expect(quantity(region, 'Flour')).toHaveValue('187.5');
    expect(quantity(region, 'Eggs')).toHaveValue('1.5');
    expect(within(form).getByRole('textbox', { name: 'Servings' })).toHaveValue('4');

    await user.click(press(region, 'Confirm'));
    await waitFor(() => expect(api.items.map((x) => x.amount)).toEqual([1.55, 562.5, 4.5]));
  });

  it('checks the servings', async () => {
    const api = new FakeInventoryApi({ items: [eggs], recipes: [omelette] });
    const { user } = renderDeductions(api);
    const form = await screen.findByRole('form', { name: 'From a recipe' });
    const servings = within(form).getByRole('textbox', { name: 'Servings' });

    for (const typed of ['0', '1.5']) {
      await user.clear(servings);
      await user.type(servings, typed);
      await user.click(within(form).getByRole('button', { name: 'Propose' }));
      expect(within(form).getByText('Use a whole number of 1 or more.')).toBeInTheDocument();
    }
    expect(api.proposed).toEqual([]);
  });

  it('explains a recipe with no lines left and one that is gone', async () => {
    const empty: Recipe = { ...omelette, lines: [] };
    const api = new FakeInventoryApi({ items: [eggs], recipes: [empty, pancakes] });
    const { user } = renderDeductions(api);
    const form = await screen.findByRole('form', { name: 'From a recipe' });

    await user.click(within(form).getByRole('button', { name: 'Propose' }));
    expect(await within(form).findByText('Omelette has no lines left: their items were deleted.')).toBeInTheDocument();

    api.recipes = [pancakes];
    await user.click(within(form).getByRole('button', { name: 'Propose' }));
    expect(await status()).toHaveTextContent('Omelette is no longer in InventoryService.');
    expect(within(within(form).getByRole('combobox', { name: 'Recipe' })).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Pancakes (4 servings)',
    ]);
    expect(within(form).getByRole('textbox', { name: 'Servings' })).toHaveValue('4');
  });

  it('says when there are no recipes', async () => {
    renderDeductions(new FakeInventoryApi({ items: [milk] }));

    expect(await screen.findByText('No recipes yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Propose' })).not.toBeInTheDocument();
  });
});
