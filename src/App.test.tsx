import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { LocalStorageRepo } from './dal/LocalStorageRepo';
import { V1Client, type CheckList } from './dal/v1Client';
import { PersistenceService } from './services/PersistenceService';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';

function setup(stored: CheckList) {
  localStorage.setItem('list', JSON.stringify(stored));
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (init?.method === 'GET' && url.endsWith(`/api/v1/Lists/${listId}`)) {
      return new Response(JSON.stringify(stored), { status: 200 });
    }
    return new Response(null, { status: 202 });
  });
  const service = new PersistenceService(new V1Client('https://api.test', fetchFn), new LocalStorageRepo());
  render(<App service={service} />);
  return { fetchFn };
}

describe('App', () => {
  it('shows the stored list', async () => {
    setup({ id: listId, outstanding: ['milk'], done: ['bread'], timestamp: new Date() });

    expect(await screen.findByText('milk')).toBeInTheDocument();
    expect(screen.getByText('bread')).toBeInTheDocument();
  });

  it('ticks an item off and tells the API', async () => {
    const user = userEvent.setup();
    const { fetchFn } = setup({ id: listId, outstanding: ['milk'], done: [], timestamp: new Date() });

    await user.click(await screen.findByText('milk'));

    const done = document.querySelector('.main__done') as HTMLElement;
    expect(await within(done).findByText('milk')).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledWith(
      `https://api.test/api/v1/lists/${listId}/items/milk/state`,
      expect.objectContaining({ method: 'PUT', body: '2' }),
    );
  });

  it('adds an item from the search field', async () => {
    const user = userEvent.setup();
    setup({ id: listId, outstanding: [], done: [], timestamp: new Date() });

    await user.type(await screen.findByLabelText('Add or search'), 'eggs{Enter}');

    const outstanding = document.querySelector('.main__outstanding') as HTMLElement;
    expect(await within(outstanding).findByText('eggs')).toBeInTheDocument();
  });
});
