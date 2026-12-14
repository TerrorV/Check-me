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
      unit: 'pcs',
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

  it('lists, edits, confirms and rejects consumption proposals', async () => {
    const stored = {
      id: 12,
      kind: 'recipe',
      note: 'Pancakes for 6 servings',
      status: 'proposed',
      createdAt: '2026-12-14T09:00:00Z',
      updatedAt: '2026-12-14T09:00:00Z',
      decidedAt: null,
      lines: [{ id: 31, itemId: 3, quantity: 450, unit: 'ml' }],
    };
    const confirmed = { ...stored, status: 'confirmed', decidedAt: '2026-12-14T09:05:00Z' };
    const { requests, api } = recording((request) => {
      if (request.url.endsWith('/confirm')) {
        return json(200, { proposal: confirmed, movements: [{ id: 1, itemId: 3, delta: -0.45 }] });
      }
      if (request.url.endsWith('/reject')) {
        return json(200, { ...stored, status: 'rejected' });
      }
      return json(200, request.method === 'GET' ? [stored] : stored);
    });
    const expected = {
      id: 12,
      kind: 'recipe',
      note: 'Pancakes for 6 servings',
      status: 'proposed',
      createdAt: '2026-12-14T09:00:00Z',
      lines: [{ id: 31, itemId: 3, quantity: 450, unit: 'ml' }],
    };

    expect(await api.getProposals('proposed')).toEqual({ ok: true, value: [expected] });
    expect(await api.replaceProposalLines(12, [{ itemId: 3, quantity: 450, unit: 'ml' }])).toEqual({ ok: true, value: expected });
    expect(await api.confirmProposal(12)).toEqual({ ok: true, value: { ...expected, status: 'confirmed' } });
    expect(await api.rejectProposal(12)).toEqual({ ok: true, value: { ...expected, status: 'rejected' } });

    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET http://inventory.test:5190/api/consumption/proposals?status=proposed',
      'PUT http://inventory.test:5190/api/consumption/proposals/12/lines',
      'POST http://inventory.test:5190/api/consumption/proposals/12/confirm',
      'POST http://inventory.test:5190/api/consumption/proposals/12/reject',
    ]);
    expect(await requests[1].json()).toEqual({ lines: [{ itemId: 3, quantity: 450, unit: 'ml' }] });
    expect(requests.every((r) => r.headers.get('X-Api-Key') === 'household-key')).toBe(true);
  });

  it('reads every short line of a 409 on confirm and the status of a decided proposal', async () => {
    const { api } = recording((request) =>
      request.url.endsWith('/confirm')
        ? json(
            409,
            {
              title: 'Not enough stock.',
              status: 409,
              code: 'insufficient-stock',
              proposalStatus: 'proposed',
              shortfalls: [
                { lineId: 31, itemId: 3, baseUnit: 'l', available: 0.2, required: 0.45 },
                { lineId: 32, itemId: 4, baseUnit: 'cups', available: 0, required: 2 },
                { lineId: 'x' },
              ],
            },
            'application/problem+json',
          )
        : json(409, { title: 'Consumption proposal is confirmed.', status: 409, code: 'proposal-decided', proposalStatus: 'confirmed' }),
    );

    expect(await api.confirmProposal(12)).toEqual({
      ok: false,
      status: 409,
      title: 'Not enough stock.',
      code: 'insufficient-stock',
      proposalStatus: 'proposed',
      shortfalls: [
        { lineId: 31, itemId: 3, baseUnit: 'l', available: 0.2, required: 0.45 },
        { lineId: 32, itemId: 4, baseUnit: 'cups', available: 0, required: 2 },
      ],
    });
    expect(await api.rejectProposal(12)).toEqual({
      ok: false,
      status: 409,
      title: 'Consumption proposal is confirmed.',
      code: 'proposal-decided',
      proposalStatus: 'confirmed',
    });
  });

  it('lists recipes and proposes one for some servings', async () => {
    const recipe = {
      id: 20,
      name: 'Pancakes',
      servings: 4,
      createdAt: '2026-12-14T08:00:00Z',
      updatedAt: '2026-12-14T08:00:00Z',
      lines: [{ id: 1, itemId: 3, quantity: 300, unit: 'ml' }],
    };
    const { requests, api } = recording((request) =>
      request.method === 'GET'
        ? json(200, [recipe])
        : json(201, { id: 13, kind: 'recipe', note: null, status: 'proposed', createdAt: '2026-12-14T09:00:00Z', lines: [] }),
    );

    expect(await api.getRecipes()).toEqual({
      ok: true,
      value: [{ id: 20, name: 'Pancakes', servings: 4, lines: [{ id: 1, itemId: 3, quantity: 300, unit: 'ml' }] }],
    });
    expect(await api.proposeRecipe(20, 6)).toEqual({
      ok: true,
      value: { id: 13, kind: 'recipe', note: null, status: 'proposed', createdAt: '2026-12-14T09:00:00Z', lines: [] },
    });
    expect(requests[0].url).toBe('http://inventory.test:5190/api/recipes');
    expect(requests[1].method).toBe('POST');
    expect(requests[1].url).toBe('http://inventory.test:5190/api/recipes/20/propose');
    expect(await requests[1].json()).toEqual({ servings: 6 });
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
