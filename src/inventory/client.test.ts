import { describe, expect, it } from 'vitest';
import { createInventoryApi, describeFailure, toStockItem } from './client';

const settings = { baseUrl: 'http://inventory.test:5190/', apiKey: 'household-key' };

function json(status: number, body: unknown, contentType = 'application/json'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': contentType } });
}

function recording(respond: (request: Request) => Response | Promise<Response>) {
  const requests: Request[] = [];
  const fetchImpl = async (request: Request): Promise<Response> => {
    requests.push(request);
    return respond(request);
  };
  return { requests, api: createInventoryApi(settings, fetchImpl) };
}

describe('InventoryService client', () => {
  it('sends the API key to the saved address and reads pending intake', async () => {
    const { requests, api } = recording(() =>
      json(200, [
        {
          id: 7,
          listId: '254aff23-20dd-4438-a07c-1569d28eb70e',
          sourceItemId: '00000000-0000-4000-8000-000000000001',
          name: 'Milk',
          quantity: 2,
          unit: 'l',
          status: 'pending',
          createdAt: '2026-12-14T08:00:00Z',
          suggestedItemId: 3,
        },
      ]),
    );

    const result = await api.getPendingIntake();

    expect(requests[0].method).toBe('GET');
    expect(requests[0].url).toBe('http://inventory.test:5190/api/intake?status=pending');
    expect(requests[0].headers.get('X-Api-Key')).toBe('household-key');
    expect(result).toEqual({
      ok: true,
      value: [{ id: 7, name: 'Milk', quantity: 2, unit: 'l', createdAt: '2026-12-14T08:00:00Z', suggestedItemId: 3 }],
    });
  });

  it('posts an assignment and returns the item the purchase went into', async () => {
    const { requests, api } = recording(() => json(200, { entry: { id: 7, status: 'assigned' }, movement: { id: 1, itemId: 42 } }));

    const result = await api.assignIntake(7, { newItem: { name: 'Basil', baseUnit: 'g' }, quantity: 30, unit: 'g', locationIds: [1] });

    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe('http://inventory.test:5190/api/intake/7/assign');
    expect(await requests[0].json()).toEqual({ newItem: { name: 'Basil', baseUnit: 'g' }, quantity: 30, unit: 'g', locationIds: [1] });
    expect(result).toEqual({ ok: true, value: { itemId: 42 } });
  });

  it('reads the allowed units of a 422 and the entry status of a 409', async () => {
    const { api } = recording((request) =>
      request.url.endsWith('/assign')
        ? json(
            422,
            { title: 'Unit not allowed for this item.', status: 422, unit: 'pcs', allowedUnits: ['ml', 'l', 'cups'] },
            'application/problem+json',
          )
        : json(409, { title: 'Intake entry is assigned.', status: 409, entryStatus: 'assigned' }, 'application/problem+json'),
    );

    expect(await api.assignIntake(1, { itemId: 1, quantity: 1, unit: 'pcs', locationIds: [] })).toEqual({
      ok: false,
      status: 422,
      title: 'Unit not allowed for this item.',
      allowedUnits: ['ml', 'l'],
    });
    expect(await api.dismissIntake(1)).toEqual({ ok: false, status: 409, title: 'Intake entry is assigned.', entryStatus: 'assigned' });
  });

  it('records a movement with its idempotency key and reads the history', async () => {
    const row = {
      id: 9,
      itemId: 3,
      delta: -0.25,
      enteredQuantity: -250,
      enteredUnit: 'ml',
      reason: 'consumption',
      sourceRef: null,
      note: 'cereal',
      idempotencyKey: 'k-1',
      createdAt: '2026-12-14T09:00:00Z',
      amountAfter: 1.75,
    };
    const { requests, api } = recording((request) => json(200, request.method === 'POST' ? row : [row]));
    const expected = {
      id: 9,
      itemId: 3,
      delta: -0.25,
      enteredQuantity: -250,
      enteredUnit: 'ml',
      reason: 'consumption',
      note: 'cereal',
      createdAt: '2026-12-14T09:00:00Z',
      amountAfter: 1.75,
    };

    const recorded = await api.recordMovement(3, { quantity: -250, unit: 'ml', reason: 'consumption', note: 'cereal' }, 'k-1');
    const history = await api.getMovements(3);

    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe('http://inventory.test:5190/api/Items/3/movements');
    expect(requests[0].headers.get('Idempotency-Key')).toBe('k-1');
    expect(requests[0].headers.get('X-Api-Key')).toBe('household-key');
    expect(await requests[0].json()).toEqual({ quantity: -250, unit: 'ml', reason: 'consumption', note: 'cereal' });
    expect(recorded).toEqual({ ok: true, value: expected });
    expect(requests[1].method).toBe('GET');
    expect(requests[1].url).toBe('http://inventory.test:5190/api/Items/3/movements');
    expect(history).toEqual({ ok: true, value: [expected] });
  });

  it('reads the shortfall of a 409 and the amount of an item', async () => {
    const { api } = recording((request) =>
      request.method === 'POST'
        ? json(
            409,
            {
              title: 'Not enough stock.',
              status: 409,
              code: 'insufficient-stock',
              baseUnit: 'l',
              available: 0.5,
              required: 1,
            },
            'application/problem+json',
          )
        : json(200, [{ id: 3, name: 'Milk', amount: 1.75, baseUnit: 'l', defaultConsumptionUnit: 'ml', allowedUnits: ['ml', 'l'] }]),
    );

    expect(await api.recordMovement(3, { quantity: -1, unit: 'l', reason: 'sale' }, 'k-2')).toEqual({
      ok: false,
      status: 409,
      title: 'Not enough stock.',
      code: 'insufficient-stock',
      baseUnit: 'l',
      available: 0.5,
      required: 1,
    });
    expect(await api.getItems()).toEqual({
      ok: true,
      value: [{ id: 3, name: 'Milk', amount: 1.75, baseUnit: 'l', defaultConsumptionUnit: 'ml', allowedUnits: ['ml', 'l'], locations: [] }],
    });
  });

  it('reports no response as status 0 and a refused key as 401', async () => {
    const offline = createInventoryApi(settings, () => Promise.reject(new TypeError('Failed to fetch')));
    const refused = recording(() => new Response(null, { status: 401 })).api;

    const noResponse = await offline.getLocations();
    const unauthorized = await refused.getItems();

    expect(noResponse).toEqual({ ok: false, status: 0 });
    expect(unauthorized).toEqual({ ok: false, status: 401 });
    expect(describeFailure({ ok: false, status: 401 })).toBe('InventoryService refused the API key. Check the settings.');
  });

  it('falls back to the base unit when an item lists no known units', () => {
    expect(toStockItem({ id: 1, name: 'Salt', baseUnit: 'g', allowedUnits: null, locations: null })).toEqual({
      id: 1,
      name: 'Salt',
      baseUnit: 'g',
      amount: 0,
      defaultConsumptionUnit: null,
      allowedUnits: ['g'],
      locations: [],
    });
  });
});
