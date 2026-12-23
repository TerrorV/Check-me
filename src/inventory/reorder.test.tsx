import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi, stockItem, suggestion, type ShoppingListPush } from '../test/fakeInventory';
import { inventorySettingsKey, type InventorySettings } from './settings';

const saved: InventorySettings = { baseUrl: 'http://inventory.test:5190', apiKey: 'household-key' };
const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';

const milk = stockItem(1, 'Milk', { baseUnit: 'l', amount: 0.5, reorderThreshold: 1, reorderMode: 'suggest' });
const flour = stockItem(2, 'Flour', { baseUnit: 'g', amount: 200, reorderThreshold: 250, reorderMode: 'auto' });
const eggs = stockItem(3, 'Eggs', { amount: 2, reorderThreshold: 4, reorderMode: 'suggest' });
const salt = stockItem(4, 'Salt', { baseUnit: 'g', amount: 500 });

function renderReorder(api: FakeInventoryApi, hash = '#/inventory/reorder') {
  localStorage.setItem(inventorySettingsKey, JSON.stringify(saved));
  window.history.replaceState(null, '', `/${hash}`);
  const store = new MemoryListStore({ lists: [{ id: listId, items: [] }] });
  const user = userEvent.setup();
  render(<App store={store} inventoryApi={() => api} />);
  return { user, store };
}

/** A shopping list behind the fake InventoryService that adds each pushed suggestion to `store`'s open list. */
function listIn(store: MemoryListStore): ShoppingListPush {
  return async (pushed) => {
    await store.add(pushed.name);
    return 'added';
  };
}

const card = (name: string) => screen.getByRole('region', { name });
const findCard = (name: string) => screen.findByRole('region', { name });
const section = (name: string) => screen.getByRole('region', { name });
const titles = (region: HTMLElement) =>
  within(region)
    .getAllByRole('heading', { level: 3 })
    .map((h) => h.textContent);
const press = (region: HTMLElement, name: string) => within(region).getByRole('button', { name });
const status = () => screen.findByRole('status');
const modeButtons = (region: HTMLElement) => within(within(region).getByRole('group', { name: 'Reorder mode' })).getAllByRole('button');
const pressedMode = (region: HTMLElement) =>
  modeButtons(region)
    .filter((b) => b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.textContent);

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() => import('./InventorySection'));

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('reorder suggestions', () => {
  it('opens from the Reorder tab and lists open suggestions by where they stand', async () => {
    const api = new FakeInventoryApi({
      items: [milk, flour, eggs, salt],
      suggestions: [
        suggestion(1, milk),
        suggestion(2, flour, { status: 'queued', pushAttempts: 2, lastPushError: 'source_unavailable' }),
        suggestion(3, eggs, { status: 'pushed', amount: 3 }),
        suggestion(4, salt, { status: 'dismissed', threshold: 600 }),
        suggestion(5, milk, { isOpen: false, amount: 0.25 }),
      ],
    });
    const { user } = renderReorder(api, '#/inventory/stock');
    await screen.findByRole('list', { name: 'Items' });

    await user.click(screen.getByRole('tab', { name: 'Reorder' }));

    expect(window.location.hash).toBe('#/inventory/reorder');
    await findCard('Milk');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'To decide',
      'Waiting for the shopping list',
      'On the shopping list',
    ]);
    expect(titles(section('To decide'))).toEqual(['Milk']);
    expect(titles(section('Waiting for the shopping list'))).toEqual(['Flour']);
    expect(titles(section('On the shopping list'))).toEqual(['Eggs']);
    expect(card('Milk')).toHaveTextContent('Ran low at 0.5 l; reorder at or below 1 l. Now 0.5 l in stock.');
    expect(press(card('Milk'), 'Add to shopping list')).toBeEnabled();
    expect(press(card('Milk'), 'Dismiss')).toBeEnabled();
    expect(card('Flour')).toHaveTextContent(
      'Not on the shopping list yet: the shopping list could not be reached. InventoryService tries again on its next round.',
    );
    expect(press(card('Flour'), 'Try again')).toBeEnabled();
    expect(card('Eggs')).toHaveTextContent('Ran low at 3 pcs; reorder at or below 4 pcs. Now 2 pcs in stock.');
    expect(card('Eggs')).toHaveTextContent('On the shopping list.');
    expect(within(card('Eggs')).queryByRole('button', { name: 'Add to shopping list' })).not.toBeInTheDocument();
    expect(within(card('Eggs')).queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Salt' })).not.toBeInTheDocument();
  });

  it('accepts a suggestion: the item appears on the shopping list, once', async () => {
    const api = new FakeInventoryApi({ items: [milk], suggestions: [suggestion(1, milk)] });
    const { user, store } = renderReorder(api, `#/l/${listId}`);
    api.pushToList = listIn(store);
    await user.click(await screen.findByRole('button', { name: 'Inventory' }));
    await user.click(await screen.findByRole('tab', { name: 'Reorder' }));

    await user.click(press(await findCard('Milk'), 'Add to shopping list'));

    expect(await status()).toHaveTextContent('Milk is on the shopping list.');
    expect(titles(section('On the shopping list'))).toEqual(['Milk']);
    expect(within(card('Milk')).queryByRole('button', { name: 'Add to shopping list' })).not.toBeInTheDocument();
    expect(api.suggestions[0].status).toBe('pushed');
    expect(api.pushedToList).toEqual([1]);

    await user.click(screen.getByRole('button', { name: 'Shopping list' }));

    expect(window.location.hash).toBe(`#/l/${listId}`);
    const outstanding = await screen.findByRole('list', { name: 'Outstanding' });
    expect(within(outstanding).getAllByRole('checkbox').map((x) => x.textContent)).toEqual(['Milk']);
  });

  it('keeps a suggestion queued when the shopping list is down, and tries again', async () => {
    let down = true;
    const api = new FakeInventoryApi({ items: [milk], suggestions: [suggestion(1, milk)] });
    const { user, store } = renderReorder(api);
    await store.open(listId);
    const push = listIn(store);
    api.pushToList = (s) => (down ? Promise.resolve('source_unavailable') : push(s));

    await user.click(press(await findCard('Milk'), 'Add to shopping list'));

    expect(await status()).toHaveTextContent(
      'Milk is not on the shopping list yet: the shopping list could not be reached. InventoryService tries again on its next round.',
    );
    expect(titles(section('Waiting for the shopping list'))).toEqual(['Milk']);
    expect(store.getList()?.items).toEqual([]);

    down = false;
    await user.click(press(card('Milk'), 'Try again'));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Milk is on the shopping list.'));
    expect(titles(section('On the shopping list'))).toEqual(['Milk']);
    expect(store.getList()?.items.map((i) => i.name)).toEqual(['Milk']);
  });

  it('says when InventoryService has no shopping list to put it on', async () => {
    const api = new FakeInventoryApi({ items: [milk], suggestions: [suggestion(1, milk)] });
    const { user } = renderReorder(api);

    await user.click(press(await findCard('Milk'), 'Add to shopping list'));

    expect(await status()).toHaveTextContent(
      'Milk is queued for the shopping list. InventoryService adds it once its shopping list is set up.',
    );
    expect(card('Milk')).toHaveTextContent('Waiting for InventoryService to put it on the shopping list.');
  });

  it('dismisses a suggestion', async () => {
    const api = new FakeInventoryApi({ items: [milk, eggs], suggestions: [suggestion(1, milk), suggestion(2, eggs)] });
    const { user } = renderReorder(api);

    await user.click(press(await findCard('Milk'), 'Dismiss'));

    expect(await status()).toHaveTextContent(
      'Dismissed Milk. It is suggested again after its stock goes back above the threshold and drops again.',
    );
    expect(screen.queryByRole('region', { name: 'Milk' })).not.toBeInTheDocument();
    expect(titles(section('To decide'))).toEqual(['Eggs']);
    expect(api.suggestions.find((s) => s.id === 1)?.status).toBe('dismissed');
  });

  it('dismisses a queued suggestion before it reaches the list', async () => {
    const api = new FakeInventoryApi({ items: [flour], suggestions: [suggestion(2, flour, { status: 'queued' })] });
    const { user } = renderReorder(api);

    expect(await findCard('Flour')).toHaveTextContent('Waiting for InventoryService to put it on the shopping list.');
    await user.click(press(card('Flour'), 'Dismiss'));

    expect(await screen.findByText(/Nothing to reorder\./)).toBeInTheDocument();
    expect(api.suggestions[0].status).toBe('dismissed');
  });

  it('drops a suggestion that closed or was dismissed elsewhere (409) and moves one already on the list', async () => {
    const api = new FakeInventoryApi({
      items: [milk, flour, eggs],
      suggestions: [suggestion(1, milk), suggestion(2, flour, { status: 'queued' }), suggestion(3, eggs)],
    });
    const { user } = renderReorder(api);
    await findCard('Milk');
    // Meanwhile: Milk's stock went back up, Flour reached the list, Eggs was dismissed on another device.
    api.suggestions = [
      { ...api.suggestions[0], isOpen: false },
      { ...api.suggestions[1], status: 'pushed' },
      { ...api.suggestions[2], status: 'dismissed' },
    ];

    await user.click(press(card('Milk'), 'Add to shopping list'));
    expect(await status()).toHaveTextContent('Milk is back above its reorder threshold. Nothing to reorder.');
    expect(screen.queryByRole('region', { name: 'Milk' })).not.toBeInTheDocument();

    await user.click(press(card('Flour'), 'Dismiss'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Flour is already on the shopping list.'));
    expect(titles(section('On the shopping list'))).toEqual(['Flour']);

    await user.click(press(card('Eggs'), 'Add to shopping list'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Eggs was dismissed elsewhere.'));
    expect(screen.queryByRole('region', { name: 'Eggs' })).not.toBeInTheDocument();
  });

  it('drops a suggestion InventoryService no longer has (404) and shows other failures on the card', async () => {
    const api = new FakeInventoryApi({ items: [milk, eggs], suggestions: [suggestion(1, milk), suggestion(2, eggs)] });
    const { user } = renderReorder(api);
    await findCard('Milk');
    api.failNext.set('acceptReorderSuggestion', { ok: false, status: 0 });

    await user.click(press(card('Milk'), 'Add to shopping list'));

    expect(await within(card('Milk')).findByText(/Could not reach InventoryService/)).toBeInTheDocument();
    expect(api.suggestions[0].status).toBe('suggested');

    api.suggestions = api.suggestions.filter((s) => s.id !== 2);
    await user.click(press(card('Eggs'), 'Dismiss'));

    expect(await status()).toHaveTextContent('The suggestion for Eggs is no longer in InventoryService.');
    expect(screen.queryByRole('region', { name: 'Eggs' })).not.toBeInTheDocument();
  });

  it('says when there is nothing to reorder', async () => {
    renderReorder(new FakeInventoryApi({ items: [milk], suggestions: [suggestion(1, milk, { status: 'dismissed' })] }));

    expect(
      await screen.findByText(
        'Nothing to reorder. Items show up here when their stock drops to their reorder threshold; set one on the Stock tab.',
      ),
    ).toBeInTheDocument();
  });

  it('explains a failed load and tries again', async () => {
    const api = new FakeInventoryApi({ items: [milk], suggestions: [suggestion(1, milk)] });
    api.failNext.set('getReorderSuggestions', { ok: false, status: 401 });
    const { user } = renderReorder(api);

    expect(await screen.findByText('InventoryService refused the API key. Check the settings.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await findCard('Milk')).toBeInTheDocument();
  });

  it("edits the item's threshold from its card; a threshold under the stock closes the suggestion", async () => {
    const api = new FakeInventoryApi({ items: [milk, eggs], suggestions: [suggestion(1, milk), suggestion(2, eggs)] });
    const { user } = renderReorder(api);
    await user.click(press(await findCard('Milk'), 'Threshold'));
    const settings = within(card('Milk')).getByRole('form', { name: 'Reorder' });
    expect(within(settings).getByRole('textbox', { name: 'Reorder at or below' })).toHaveValue('1');
    expect(pressedMode(settings)).toEqual(['Suggest']);

    await user.clear(within(settings).getByRole('textbox', { name: 'Reorder at or below' }));
    await user.type(within(settings).getByRole('textbox', { name: 'Reorder at or below' }), '0.25');
    await user.click(within(settings).getByRole('button', { name: 'Save reorder' }));

    expect(await status()).toHaveTextContent('Saved. Milk is suggested for the shopping list at or below 0.25 l.');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Milk' })).not.toBeInTheDocument());
    expect(titles(section('To decide'))).toEqual(['Eggs']);
    expect(api.reorderUpdates).toEqual([{ itemId: 1, settings: { threshold: 0.25, mode: 'suggest' } }]);
  });
});

describe('reorder settings on an item', () => {
  async function openItem(api: FakeInventoryApi, name: string) {
    const rendered = renderReorder(api, '#/inventory/stock');
    await screen.findByRole('list', { name: 'Items' });
    await rendered.user.click(within(screen.getByRole('list', { name: 'Items' })).getByRole('button', { name: new RegExp(`^${name}`) }));
    const view = screen.getByRole('region', { name });
    return { ...rendered, view, form: within(view).getByRole('form', { name: 'Reorder' }) };
  }
  const threshold = (form: HTMLElement) => within(form).getByRole('textbox', { name: 'Reorder at or below' });

  it('sets a threshold and mode; a first threshold starts as Suggest', async () => {
    const api = new FakeInventoryApi({ items: [salt] });
    const { user, form, view } = await openItem(api, 'Salt');
    expect(form).toHaveTextContent('Reorder is off for Salt.');
    expect(threshold(form)).toHaveValue('');
    expect(pressedMode(form)).toEqual(['Off']);
    expect(modeButtons(form).map((b) => b.textContent)).toEqual(['Off', 'Suggest', 'Auto']);

    await user.type(threshold(form), '250,5');
    expect(pressedMode(form)).toEqual(['Suggest']);
    await user.click(within(form).getByRole('button', { name: 'Auto' }));
    expect(form).toHaveTextContent('Goes on the shopping list by itself.');
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));

    expect(await within(view).findByRole('status')).toHaveTextContent(
      'Saved. Salt goes on the shopping list by itself at or below 250.5 g.',
    );
    expect(api.reorderUpdates).toEqual([{ itemId: 4, settings: { threshold: 250.5, mode: 'auto' } }]);
    expect(threshold(form)).toHaveValue('250.5');
    expect(pressedMode(form)).toEqual(['Auto']);
    expect(form).toHaveTextContent('Salt goes on the shopping list by itself at or below 250.5 g.');
  });

  it('turns reorder off and clears the threshold', async () => {
    const api = new FakeInventoryApi({ items: [{ ...milk, amount: 3 }] });
    const { user, form } = await openItem(api, 'Milk');
    expect(form).toHaveTextContent('Milk is suggested for the shopping list at or below 1 l.');

    await user.click(within(form).getByRole('button', { name: 'Off' }));
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));
    await waitFor(() => expect(api.reorderUpdates).toHaveLength(1));
    expect(api.reorderUpdates[0].settings).toEqual({ threshold: 1, mode: 'off' });

    await user.clear(threshold(form));
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));
    await waitFor(() => expect(api.reorderUpdates).toHaveLength(2));
    expect(api.reorderUpdates[1].settings).toEqual({ threshold: null, mode: 'off' });
    expect(form).toHaveTextContent('Reorder is off for Milk.');
  });

  it('checks the threshold before sending and shows what InventoryService refused', async () => {
    const api = new FakeInventoryApi({ items: [salt] });
    const { user, form } = await openItem(api, 'Salt');

    await user.click(within(form).getByRole('button', { name: 'Suggest' }));
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));
    expect(within(form).getByText('Suggest needs a threshold.')).toBeInTheDocument();

    await user.type(threshold(form), '-1');
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));
    expect(within(form).getByText('Use 0 or more, with up to 3 decimals.')).toBeInTheDocument();

    await user.clear(threshold(form));
    await user.type(threshold(form), '0.0001');
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));
    expect(within(form).getByText('Use 0 or more, with up to 3 decimals.')).toBeInTheDocument();
    expect(api.reorderUpdates).toEqual([]);

    api.failNext.set('updateReorderSettings', {
      ok: false,
      status: 400,
      detail: 'Reorder threshold must be non-negative with at most three decimal places.',
    });
    await user.clear(threshold(form));
    await user.type(threshold(form), '0');
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));
    expect(await within(form).findByText('That did not work: InventoryService answered with error 400.')).toBeVisible();
    const detail = within(form).getByText('Reorder threshold must be non-negative with at most three decimal places.');
    expect(detail).not.toBeVisible();
    await user.click(within(form).getByText('Details'));
    expect(detail).toBeVisible();
    expect(detail).toHaveAttribute('lang', 'en');
  });

  it('suggests the item on the Reorder tab once a threshold puts it at or below', async () => {
    const api = new FakeInventoryApi({ items: [{ ...salt, amount: 100 }] });
    const { user, form } = await openItem(api, 'Salt');

    await user.type(threshold(form), '150');
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));
    await screen.findByText(/Saved\. Salt is suggested/);
    await user.click(screen.getByRole('tab', { name: 'Reorder' }));

    expect(await findCard('Salt')).toHaveTextContent('Ran low at 100 g; reorder at or below 150 g. Now 100 g in stock.');
    expect(titles(section('To decide'))).toEqual(['Salt']);
  });

  it('goes back to the items when the item is gone (404)', async () => {
    const api = new FakeInventoryApi({ items: [salt, milk] });
    const { user, form } = await openItem(api, 'Salt');
    api.items = api.items.filter((x) => x.id !== salt.id);

    await user.type(threshold(form), '100');
    await user.click(within(form).getByRole('button', { name: 'Save reorder' }));

    expect(await screen.findByText('Salt is no longer in InventoryService.')).toBeInTheDocument();
    await screen.findByRole('list', { name: 'Items' });
  });
});
