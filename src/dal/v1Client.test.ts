import { describe, expect, it, vi } from 'vitest';
import { HttpError, ItemState, V1Client } from './v1Client';

function fakeFetch(status: number, body = '') {
  return vi.fn<typeof fetch>(async () => new Response(body === '' ? null : body, { status }));
}

describe('V1Client', () => {
  it('sends the item state as JSON to the encoded item URL', async () => {
    const fetchFn = fakeFetch(202, '"milk & eggs"');
    const client = new V1Client('https://api.example', fetchFn);

    await client.setItemState('list-1', 'milk & eggs', ItemState.Done);

    expect(fetchFn).toHaveBeenCalledWith('https://api.example/api/v1/lists/list-1/items/milk%20%26%20eggs/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: '2',
    });
  });

  it('returns the parsed list', async () => {
    const list = { id: 'list-1', outstanding: ['a'], done: [], timestamp: '2026-01-01T00:00:00Z' };
    const client = new V1Client('', fakeFetch(200, JSON.stringify(list)));

    await expect(client.getList('list-1')).resolves.toEqual(list);
  });

  it('accepts an empty body', async () => {
    const client = new V1Client('', fakeFetch(204));

    await expect(client.removeItem('list-1', 'a')).resolves.toBeUndefined();
  });

  it('throws HttpError on a non-2xx status', async () => {
    const client = new V1Client('', fakeFetch(404));

    await expect(client.getList('missing')).rejects.toBeInstanceOf(HttpError);
  });
});
