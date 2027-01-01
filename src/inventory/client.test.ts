import { describe, expect, it, vi } from 'vitest';
import { createInventoryApi, toStockItem } from './client';
import { createInsightsApi } from './insightsClient';

const RealRequest = Request;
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
          barcode: '4006381333931',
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
      value: [
        { id: 7, listId: '254aff23-20dd-4438-a07c-1569d28eb70e', name: 'Milk', quantity: 2, unit: 'l', barcode: '4006381333931', createdAt: '2026-12-14T08:00:00Z', suggestedItemId: 3 },
      ],
    });
  });

  it('reaches the inventory of a household on this origin, without a key', async () => {
    const requests: Request[] = [];
    const answers = [json(200, []), json(404, { status: 404, code: 'not_found' }), new Response(null, { status: 401 })];
    const send = async (request: Request): Promise<Response> => {
      requests.push(request);
      const answer = answers.shift();
      if (answer === undefined) {
        throw new TypeError('Failed to fetch');
      }
      return answer;
    };
    const own = vi.fn();
    const api = createInventoryApi({ householdId: 'a1b2', send }, own);

    expect(await api.getItems()).toEqual({ ok: true, value: [] });
    // Each failure says that there is no address or key to check.
    expect(await api.getItems()).toEqual({ ok: false, status: 404, code: 'not_found', ofHousehold: true });
    expect(await api.dismissIntake(7)).toEqual({ ok: false, status: 401, ofHousehold: true });
    expect(await api.getLocations()).toEqual({ ok: false, status: 0, ofHousehold: true });

    expect(requests.map((x) => new URL(x.url).pathname)).toEqual([
      '/parties/a1b2/inventory/api/Items',
      '/parties/a1b2/inventory/api/Items',
      '/parties/a1b2/inventory/api/intake/7/dismiss',
      '/parties/a1b2/inventory/api/Locations',
    ]);
    expect(requests.every((x) => new URL(x.url).origin === window.location.origin && x.cache === 'no-store')).toBe(true);
    expect(requests.some((x) => x.headers.has('X-Api-Key'))).toBe(false);
    expect(own).not.toHaveBeenCalled();
  });

  it('posts an assignment and returns the item the purchase went into', async () => {
    const { requests, api } = recording(() => json(200, { entry: { id: 7, status: 'assigned' }, movement: { id: 1, itemId: 42 } }));

    const result = await api.assignIntake(7, { newItem: { name: 'Basil', baseUnit: 'g' }, quantity: 30, unit: 'g', locationIds: [1] });

    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe('http://inventory.test:5190/api/intake/7/assign');
    expect(await requests[0].json()).toEqual({ newItem: { name: 'Basil', baseUnit: 'g' }, quantity: 30, unit: 'g', locationIds: [1] });
    expect(result).toEqual({ ok: true, value: { itemId: 42 } });
  });

  it.each([
    ['answers for them', false],
    ['has no answers, being older', true],
  ])('sends a photo as a form with one field per candidate and reads what it shows from a server that %s', async (_, old) => {
    let form: unknown;
    const post = vi.spyOn(globalThis, 'Request').mockImplementation(function (url: RequestInfo | URL, init?: RequestInit) {
      form = init?.body;
      return new RealRequest(url, { method: init?.method, headers: init?.headers });
    } as never);
    const { requests, api } = recording(() =>
      json(200, {
        ...(old ? {} : { kind: 'receipt' }),
        items: [
          { name: 'Milk', quantity: 1.5, unit: 'l', barcode: '4006381333931', confidence: 0.9, matchedItemId: 3 },
          { name: 'Bread', quantity: null, unit: 'loaf', barcode: null, confidence: 0.4 },
        ],
        ...(old ? {} : { candidates: [{ index: 0, answer: 'unsure', item: 1 }, { index: 1, answer: 'no' }] }),
      }),
    );

    const result = await api.recognize(new Blob(['photo'], { type: 'image/jpeg' }), 'receipt', ['milk', 'rye bread'], 'bg');
    post.mockRestore();

    expect(requests[0].method).toBe('POST');
    expect(requests[0].url).toBe('http://inventory.test:5190/api/recognition');
    expect(requests[0].headers.get('X-Api-Key')).toBe('household-key');
    // The browser sets it, with the boundary of the form.
    expect(requests[0].headers.get('Content-Type')).toBeNull();
    const sent = form as FormData;
    expect(sent.get('mode')).toBe('receipt');
    expect(sent.getAll('candidates')).toEqual(['milk', 'rye bread']);
    expect(sent.getAll('language')).toEqual(['bg']);
    expect(sent.has('picture')).toBe(false);
    expect((sent.get('image') as File).type).toBe('image/jpeg');
    expect(result).toEqual({
      ok: true,
      value: {
        ...(old ? {} : { kind: 'receipt' }),
        items: [
          { name: 'Milk', quantity: 1.5, unit: 'l', barcode: '4006381333931', confidence: 0.9 },
          { name: 'Bread', quantity: null, unit: null, barcode: null, confidence: 0.4 },
        ],
        answers: old ? null : [{ index: 0, answer: 'unsure', item: 1 }, { index: 1, answer: 'no', item: null }],
      },
    });
  });

  it('sends what the user said about matches, at most 100 in a call, and stops at a refusal', async () => {
    const answers = Array.from({ length: 201 }, (_, i) => ({ candidate: `item ${i}`, product: `product ${i}`, same: i % 2 === 0 }));
    const { requests, api } = recording(() => new Response(null, { status: 204 }));
    expect(await api.rememberAnswers(answers)).toEqual({ ok: true, value: undefined });
    expect(requests.map((x) => `${x.method} ${x.url}`)).toEqual(Array(3).fill('PUT http://inventory.test:5190/api/recognition/answers'));
    const bodies = (await Promise.all(requests.map((x) => x.json()))) as { answers: unknown[] }[];
    expect(bodies.map((x) => x.answers.length)).toEqual([100, 100, 1]);
    expect(bodies.flatMap((x) => x.answers)).toEqual(answers);

    const old = recording(() => new Response(null, { status: 404 })); // an InventoryService without the call
    expect(await old.api.rememberAnswers(answers)).toEqual({ ok: false, status: 404 });
    expect(old.requests).toHaveLength(1);
  });

  it('sends the admin key with the calls for photo recognition only, and reads settings and usage', async () => {
    const { requests, api } = recording((request) =>
      request.url.endsWith('/usage')
        ? json(200, {
            ...{ month: '2026-12', photos: 42, inputTokens: 1000, outputTokens: 200, estimatedCost: 0.31, photosWithoutCost: 1 },
            ...{ currency: 'USD', byCaller: [], byModel: [] },
          })
        : json(200, {
            engines: [
              { name: 'claude', kind: 'anthropic', models: ['small', 'large'], needsKey: true, key: { last4: 'WXYZ', setAt: '2026-12-23T08:00:00Z', source: 'settings' } },
              { name: 'other', kind: 'anthropic', models: ['one'], needsKey: true, key: { source: 'configuration' } },
              { name: 'local', kind: 'openai-compatible', models: ['tiny'], needsKey: false, key: null },
            ],
            modes: { item: { engine: 'claude', model: 'small' } },
            monthlyPhotoLimit: 100,
          }),
    );
    const admin = api.recognitionAdmin('admin-key');

    expect(await admin.getSettings()).toEqual({
      ok: true,
      value: {
        engines: [
          { name: 'claude', kind: 'anthropic', models: ['small', 'large'], needsKey: true, key: { last4: 'WXYZ', setAt: '2026-12-23T08:00:00Z', isConfigured: false } },
          { name: 'other', kind: 'anthropic', models: ['one'], needsKey: true, key: { last4: null, setAt: null, isConfigured: true } },
          { name: 'local', kind: 'openai-compatible', models: ['tiny'], needsKey: false, key: null },
        ],
        modes: { item: { engine: 'claude', model: 'small' }, receipt: null, cart: null, shelf: null },
        monthlyPhotoLimit: 100,
        monthlyCostLimit: null,
      },
    });
    expect(await admin.getUsage()).toEqual({
      ok: true,
      value: { month: '2026-12', photos: 42, estimatedCost: 0.31, photosWithoutCost: 1, currency: 'USD' },
    });
    await api.getCapabilities();
    expect(requests.map((x) => [x.method, x.url, x.headers.get('X-Api-Key'), x.headers.get('X-Admin-Key')])).toEqual([
      ['GET', 'http://inventory.test:5190/api/recognition/settings', 'household-key', 'admin-key'],
      ['GET', 'http://inventory.test:5190/api/recognition/usage', 'household-key', 'admin-key'],
      ['GET', 'http://inventory.test:5190/api/capabilities', 'household-key', null],
    ]);
  });

  it.each([
    [undefined, null],
    [{ plan: 'free', unlimited: false, photos: 10, left: 0 }, { plan: 'free', limit: { photos: 10, left: 0 } }],
    [{ plan: 'unlimited', unlimited: true }, { plan: 'unlimited', limit: null }],
  ])('reads what the plan of a household includes (%#)', async (recognitionAllowance, allowance) => {
    const { api } = recording(() => json(200, { productLookup: false, recognition: true, recognitionAllowance }));
    expect(await api.getCapabilities()).toEqual({ ok: true, value: { productLookup: false, recognition: true, modes: [], pictures: false, allowance } });
  });

  it('reads whether pictures of what is looked for on a shelf can go along', async () => {
    const { api } = recording(() => json(200, { recognition: true, recognitionModes: ['shelf'], recognitionPictures: true }));
    expect(await api.getCapabilities()).toMatchObject({ value: { pictures: true } });
  });

  it('reads which kinds of photos can be recognised, and passes over one it does not know', async () => {
    const { api } = recording(() => json(200, { productLookup: false, recognition: true, recognitionModes: ['auto', 'shelf', 'fridge', 'receipt'] }));
    expect(await api.getCapabilities()).toMatchObject({ value: { modes: ['receipt', 'shelf', 'auto'] } });
  });

  it('sends pictures of what is looked for on a shelf, each named by the position of its name, and reads whether it is that pack', async () => {
    let form: unknown;
    const post = vi.spyOn(globalThis, 'Request').mockImplementation(function (url: RequestInfo | URL, init?: RequestInit) {
      form = init?.body;
      return new RealRequest(url, { method: init?.method, headers: init?.headers });
    } as never);
    const box = { x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 };
    const { api } = recording(() => json(200, { items: [], candidates: [{ index: 2, answer: 'yes', boxes: [{ ...box, pack: 'same' }] }] }));
    const picture = (text: string) => new Blob([text], { type: 'image/jpeg' });
    const pictures = [{ index: 0, picture: picture('a') }, { index: 2, picture: picture('ccc') }];
    const result = await api.recognize(picture('photo'), 'shelf', ['a', 'b', 'c'], 'en', undefined, pictures);
    post.mockRestore();
    const sent = (form as FormData).getAll('picture') as File[];
    expect(sent.map(({ name, size, type }) => [name, size, type])).toEqual([['0', 1, 'image/jpeg'], ['2', 3, 'image/jpeg']]);
    expect(result).toMatchObject({ value: { answers: [{ index: 2, boxes: [{ ...box, pack: 'same' }] }] } });
  });

  it('reads where the photo of a shelf shows what was asked for', async () => {
    const boxes = [{ x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 }];
    // Node's Request takes no FormData of jsdom; what is sent has a test above.
    const post = vi.spyOn(globalThis, 'Request').mockImplementation(function (url: RequestInfo | URL, init?: RequestInit) {
      return new RealRequest(url, { method: init?.method, headers: init?.headers });
    } as never);
    const { api } = recording(() =>
      json(200, { items: [], candidates: [{ index: 1, answer: 'yes', seen: 'Milka Oreo', boxes }, { index: 3, answer: 'unsure', boxes }] }),
    );
    const result = await api.recognize(new Blob(['photo'], { type: 'image/jpeg' }), 'shelf', ['a', 'b', 'c', 'd'], 'en');
    post.mockRestore();
    expect(result).toEqual({
      ok: true,
      value: {
        items: [],
        answers: [
          { index: 1, answer: 'yes', item: null, seen: 'Milka Oreo', boxes },
          { index: 3, answer: 'unsure', item: null, seen: null, boxes },
        ],
      },
    });
  });

  it('reads and changes whose key is used, and sends back every mode', async () => {
    const small = { engine: 'claude', model: 'small' };
    const { requests, api } = recording((request) =>
      request.method === 'PUT' ? new Response(null, { status: 204 }) : json(200, { engines: [], modes: { shelf: small }, usesKey: 'included' }),
    );
    const admin = api.recognitionAdmin(null);
    const settings = await admin.getSettings();
    const modes = { item: null, receipt: null, cart: null, shelf: small };
    expect(settings).toEqual({ ok: true, value: { engines: [], modes, monthlyPhotoLimit: null, monthlyCostLimit: null, usesKey: 'included' } });
    await admin.saveChoices({ modes, monthlyPhotoLimit: null, monthlyCostLimit: null, usesKey: 'own' });
    expect(await requests[1].json()).toEqual({ modes: { shelf: small }, usesKey: 'own' });
  });

  it('sends no key at all for a household, and says that a refusal was one of a household', async () => {
    const requests: Request[] = [];
    const send = async (request: Request): Promise<Response> => {
      requests.push(request);
      return json(403, { title: 'Owners only.', status: 403, code: 'owner_only' }, 'application/problem+json');
    };
    const admin = createInventoryApi({ householdId: 'home', send }).recognitionAdmin(null);
    const refused = { ok: false, status: 403, title: 'Owners only.', code: 'owner_only', ofHousehold: true };
    expect(await admin.getSettings()).toEqual(refused);
    expect(await admin.getUsage()).toEqual(refused);
    expect(await admin.setKey('claude', 'sk-1')).toEqual(refused);
    expect(await admin.test('claude')).toEqual(refused);
    const base = `${window.location.origin}/parties/home/inventory/api/recognition`;
    expect(requests.map((x) => x.url)).toEqual([
      `${base}/settings`,
      `${base}/usage`,
      `${base}/settings/engines/claude/key`,
      `${base}/settings/engines/claude/test`,
    ]);
    expect(requests.flatMap((x) => [x.headers.get('X-Api-Key'), x.headers.get('X-Admin-Key')])).toEqual(Array(8).fill(null));
  });

  it('sets, tests and removes the key of an engine, and leaves out what is off or has no limit', async () => {
    const { requests, api } = recording((request) =>
      request.method === 'POST' ? json(200, { ok: false, code: 'key_refused' }) : new Response(null, { status: 204 }),
    );
    const admin = api.recognitionAdmin('admin-key');
    const done = { ok: true, value: undefined };

    expect(await admin.setKey('my engine', 'sk-1')).toEqual(done);
    expect(await admin.test('my engine')).toEqual({ ok: true, value: { ok: false, code: 'key_refused' } });
    expect(await admin.removeKey('my engine')).toEqual(done);
    const small = { engine: 'claude', model: 'small' };
    expect(await admin.saveChoices({ modes: { item: small, receipt: null, cart: small, shelf: null }, monthlyPhotoLimit: 0, monthlyCostLimit: null })).toEqual(done);

    const engine = 'http://inventory.test:5190/api/recognition/settings/engines/my%20engine';
    expect(requests.map((x) => `${x.method} ${x.url}`)).toEqual([
      `PUT ${engine}/key`,
      `POST ${engine}/test`,
      `DELETE ${engine}/key`,
      'PUT http://inventory.test:5190/api/recognition/settings',
    ]);
    expect(requests.map((x) => x.headers.get('X-Admin-Key'))).toEqual(Array(4).fill('admin-key'));
    expect(await requests[0].json()).toEqual({ key: 'sk-1' });
    expect(await requests[3].json()).toEqual({ modes: { item: small, cart: small }, monthlyPhotoLimit: 0 });
  });

  it('reads the code of a refused admin call, with or without a body in the answer', async () => {
    const { api } = recording((request) =>
      request.method === 'PUT'
        ? json(401, { title: 'Unauthorized.', status: 401, code: 'unauthorized' }, 'application/problem+json')
        : new Response(null, { status: 502 }),
    );
    const admin = api.recognitionAdmin('admin-key');
    expect(await admin.setKey('claude', 'sk-1')).toEqual({ ok: false, status: 401, title: 'Unauthorized.', code: 'unauthorized' });
    expect(await admin.removeKey('claude')).toEqual({ ok: false, status: 502 });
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

  it('reads whose barcode it is when a purchase goes to another item (409)', async () => {
    const problem = { title: 'Barcode belongs to another item.', status: 409, code: 'barcode-taken', entryStatus: 'pending' };
    const { api } = recording(() =>
      json(409, { ...problem, barcode: '4006381333931', itemId: 7, itemName: 'Oat milk' }, 'application/problem+json'),
    );

    expect(await api.assignIntake(1, { itemId: 1, quantity: 1, unit: 'l', locationIds: [] })).toEqual({
      ok: false,
      ...problem,
      barcode: '4006381333931',
      itemName: 'Oat milk',
    });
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
      memberId: 'acc1',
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
      sourceRef: null,
      memberId: 'acc1',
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
      value: [
        {
          id: 3,
          name: 'Milk',
          amount: 1.75,
          baseUnit: 'l',
          defaultConsumptionUnit: 'ml',
          allowedUnits: ['ml', 'l'],
          locations: [],
          reorderThreshold: null,
          reorderMode: 'off',
          madeBy: null,
        },
      ],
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
      value: [{ id: 20, name: 'Pancakes', servings: 4, lines: [{ id: 1, itemId: 3, quantity: 300, unit: 'ml' }], product: null }],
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

  it('reads, saves and deletes a recipe with what it makes, and adds an item', async () => {
    const product = { itemId: 5, quantity: 12, unit: 'pcs', mode: 'forStock' } as const;
    const stored = {
      ...{ id: 20, name: 'Muffins', servings: 1, createdAt: '2026-12-14T08:00:00Z', updatedAt: '2026-12-14T08:00:00Z' },
      lines: [{ id: 1, itemId: 3, quantity: 500, unit: 'g' }],
      product,
    };
    const { requests, api } = recording((request) =>
      request.method === 'DELETE'
        ? new Response(null, { status: 204 })
        : request.url.endsWith('/Items')
          ? json(201, { id: 5, name: 'Magnet', baseUnit: 'pcs', amount: 0, allowedUnits: ['pcs'], locations: [], reorderMode: 'off', madeBy: null })
          : json(200, stored),
    );
    const recipe = { id: 20, name: 'Muffins', servings: 1, lines: stored.lines, product };
    const request = { name: 'Muffins', servings: 1, lines: [{ itemId: 3, quantity: 500, unit: 'g' }], product };

    expect(await api.getRecipe(20)).toEqual({ ok: true, value: recipe });
    expect(await api.createRecipe(request)).toEqual({ ok: true, value: recipe });
    expect((await api.replaceRecipe(20, { ...request, product: null })).ok).toBe(true);
    expect(await api.deleteRecipe(20)).toEqual({ ok: true, value: undefined });
    expect(await api.createItem('Magnet', 'pcs')).toMatchObject({ ok: true, value: { id: 5, name: 'Magnet', madeBy: null } });

    expect(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      'GET /api/recipes/20',
      'POST /api/recipes',
      'PUT /api/recipes/20',
      'DELETE /api/recipes/20',
      'POST /api/Items',
    ]);
    expect(await requests[1].json()).toEqual(request);
    expect(await requests[2].json()).toEqual({ name: 'Muffins', servings: 1, lines: request.lines });
    expect(await requests[4].json()).toEqual({ name: 'Magnet', baseUnit: 'pcs', amount: 0 });
  });

  it('sends how much there is of a new item, and the best-before date of what comes in', async () => {
    const { requests, api } = recording(() => json(201, { id: 5, name: 'Rice', amount: 1.5, baseUnit: 'kg' }));
    await api.createItem('Rice', 'kg', { amount: 1.5, expiresAt: '2027-03-01' });
    await api.recordMovement(5, { quantity: 1, unit: 'kg', reason: 'intake', expiresAt: '2027-04-01' }, 'k-3');
    expect(await requests[0].json()).toEqual({ name: 'Rice', baseUnit: 'kg', amount: 1.5, expiresAt: '2027-03-01' });
    expect(await requests[1].json()).toEqual({ quantity: 1, unit: 'kg', reason: 'intake', expiresAt: '2027-04-01' });
  });

  it('records, lists and undoes a sale, and leaves out recordShort unless it is wanted', async () => {
    const row = {
      ...{ id: 4, createdAt: '2026-12-30T08:00:00Z', memberId: 'acc1', undoneAt: null, undoneByMemberId: null },
      items: [
        {
          ...{ itemId: 5, itemName: 'Latte', quantity: 2, unit: 'pcs', recipeId: 21 },
          lines: [{ itemId: 4, quantity: 500, unit: 'ml', baseUnit: 'l', taken: 0.1, missing: 0.4 }],
        },
      ],
      missing: [{ itemId: 4, quantity: 0.4, baseUnit: 'l' }],
    };
    const { requests, api } = recording((request) => json(request.url.endsWith('/sales') && request.method === 'POST' ? 201 : 200, request.method === 'GET' ? [row] : row));
    const expected = {
      ...{ id: 4, createdAt: '2026-12-30T08:00:00Z', memberId: 'acc1', undoneAt: null, undoneByMemberId: null },
      items: [{ itemId: 5, name: 'Latte', quantity: 2, unit: 'pcs', recipeId: 21, lines: row.items[0].lines }],
      missing: [{ itemId: 4, quantity: 0.4, unit: 'l' }],
    };
    const items = [{ itemId: 5, quantity: 2, unit: 'pcs' }] as const;

    expect(await api.createSale({ items, recordShort: false }, 'k-1')).toEqual({ ok: true, value: expected });
    expect(await api.createSale({ items, recordShort: true }, 'k-2')).toEqual({ ok: true, value: expected });
    expect(await api.getSales()).toEqual({ ok: true, value: [expected] });
    expect(await api.undoSale(4)).toEqual({ ok: true, value: expected });

    const root = 'http://inventory.test:5190/api/sales';
    expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([`POST ${root}`, `POST ${root}`, `GET ${root}`, `POST ${root}/4/undo`]);
    expect(requests.map(({ headers }) => headers.get('Idempotency-Key'))).toEqual(['k-1', 'k-2', null, null]);
    expect(await requests[0].json()).toEqual({ items });
    expect(await requests[1].json()).toEqual({ items, recordShort: true });
  });

  it('reads what was paid on a receipt, and leaves out what was not read', async () => {
    const post = vi.spyOn(globalThis, 'Request').mockImplementation(function (url: RequestInfo | URL, init?: RequestInit) {
      return new RealRequest(url, { method: init?.method, headers: init?.headers });
    } as never);
    const receipts = [{ shop: 'dm', date: '2026-12-29', currency: 'EUR', total: 29.75 }, { shop: null, total: 0 }, {}];
    const { api } = recording(() =>
      json(200, { kind: 'receipt', items: [{ name: 'Milk', paid: 2.58, confidence: 1 }, { name: 'Bread', paid: null, confidence: 1 }], receipt: receipts.shift() }),
    );
    const read = () => api.recognize(new Blob(['photo']), 'auto', [], 'en');
    const bare = { quantity: null, unit: null, barcode: null, confidence: 1 };
    expect(await read()).toEqual({
      ok: true,
      value: {
        ...{ kind: 'receipt', answers: null, items: [{ ...bare, name: 'Milk', paid: 2.58 }, { ...bare, name: 'Bread' }] },
        receipt: { shop: 'dm', date: '2026-12-29', currency: 'EUR', total: 29.75 },
      },
    });
    expect(await read()).toMatchObject({ value: { receipt: { total: 0 } } });
    expect(await read()).toMatchObject({ value: { receipt: {} } });
    post.mockRestore();
  });

  it('saves a receipt with its key, reads and deletes it, and says when it is there already', async () => {
    const receipt = { shop: 'dm', day: '2026-12-29', currency: 'EUR', total: 2.58, fiscalId: 'f', lines: [{ name: 'Milk', quantity: 2, unit: 'l', paid: 2.58 }] } as const;
    const conflict = { status: 409, title: 'Saved.', code: 'receipt-exists', receiptId: 7, savedAt: '2026-12-29T18:10:00Z' };
    const saved = { id: 7, ...receipt, createdAt: conflict.savedAt, memberId: 'ana' };
    const answers = [json(200, { receipts: [], page: 1 }), json(201, saved), json(409, conflict, 'application/problem+json'), json(200, saved), new Response(null, { status: 204 })];
    const { requests, api } = recording(() => answers.shift() ?? new Response(null, { status: 404 }));

    expect(await api.findReceipts()).toEqual({ ok: true, value: undefined });
    expect(await api.createReceipt(receipt, 'k-1')).toEqual({ ok: true, value: { id: 7, memberId: 'ana' } });
    expect(await api.createReceipt(receipt, 'k-2')).toEqual({ ok: false, ...conflict });
    expect(await api.getReceipt(7)).toEqual({ ok: true, value: { id: 7, memberId: 'ana' } });
    expect(await api.deleteReceipt(7)).toEqual({ ok: true, value: undefined });
    expect(await api.findReceipts()).toEqual({ ok: false, status: 404 });

    const root = 'http://inventory.test:5190/api/receipts';
    expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
      ...[`GET ${root}?pageSize=1`, `POST ${root}`, `POST ${root}`, `GET ${root}/7`, `DELETE ${root}/7`, `GET ${root}?pageSize=1`],
    ]);
    expect(requests.map(({ headers }) => headers.get('Idempotency-Key'))).toEqual([null, 'k-1', 'k-2', null, null, null]);
    expect(await requests[1].json()).toEqual(receipt);
  });

  it('records, lists and undoes a batch, and sends lines and a date only when there are any', async () => {
    const row = {
      ...{ id: 6, createdAt: '2026-12-30T08:00:00Z', memberId: null, undoneAt: null, undoneByMemberId: null },
      ...{ recipeId: 20, recipeName: 'Muffins', itemId: 3, good: 20, failed: 2, unit: 'pcs', expiresOn: '2027-01-31' },
      lines: [{ itemId: 1, quantity: 916.667, unit: 'g' }],
    };
    const { requests, api } = recording((request) => json(200, request.method === 'GET' ? [row] : row));
    const expected = Object.fromEntries(Object.entries(row).filter(([name]) => name !== 'recipeId'));

    const batch = { recipeId: 20, good: 20, failed: 2 };
    expect(await api.createBatch({ ...batch, expiresOn: null, lines: null }, 'k-1')).toEqual({ ok: true, value: expect.objectContaining(expected) });
    await api.createBatch({ ...batch, expiresOn: '2027-01-31', lines: [] }, 'k-2');
    expect(await api.getBatches()).toEqual({ ok: true, value: [expect.objectContaining(expected)] });
    await api.undoBatch(6);

    const root = 'http://inventory.test:5190/api/batches';
    expect(requests.map(({ method, url }) => `${method} ${url}`)).toEqual([`POST ${root}`, `POST ${root}`, `GET ${root}`, `POST ${root}/6/undo`]);
    expect(requests.map(({ headers }) => headers.get('Idempotency-Key'))).toEqual(['k-1', 'k-2', null, null]);
    expect(await requests[0].json()).toEqual(batch);
    expect(await requests[1].json()).toEqual({ ...batch, expiresOn: '2027-01-31', lines: [] });
  });

  it('reads what a sale is short of, though its lines have no number yet', async () => {
    const shortfalls = [{ itemId: 4, baseUnit: 'ml', available: 100, required: 500 }];
    const { api } = recording(() => json(409, { status: 409, code: 'insufficient-stock', shortfalls }, 'application/problem+json'));
    expect(await api.createSale({ items: [{ itemId: 5, quantity: 2, unit: 'pcs' }], recordShort: false }, 'k')).toEqual(
      expect.objectContaining({ ok: false, status: 409, code: 'insufficient-stock', shortfalls }),
    );
  });

  it('reads which recipe makes an item already', async () => {
    const { api } = recording(() =>
      json(409, { title: 'Another recipe makes this item.', status: 409, code: 'recipe-product-taken', recipeId: 20, recipeName: 'Muffins' }),
    );
    expect(await api.createRecipe({ name: 'Buns', servings: 1, lines: [], product: null })).toEqual({
      ...{ ok: false, status: 409, title: 'Another recipe makes this item.', code: 'recipe-product-taken', recipeName: 'Muffins' },
    });
  });

  it('reports no response as status 0 and a refused key as 401', async () => {
    const offline = createInventoryApi(settings, () => Promise.reject(new TypeError('Failed to fetch')));
    const refused = recording(() => new Response(null, { status: 401 })).api;

    const noResponse = await offline.getLocations();
    const unauthorized = await refused.getItems();

    expect(noResponse).toEqual({ ok: false, status: 0 });
    expect(unauthorized).toEqual({ ok: false, status: 401 });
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
      reorderThreshold: null,
      reorderMode: 'off',
      madeBy: null,
    });
  });

  it('takes suggest as the reorder mode of an item with a threshold and no mode', () => {
    expect(toStockItem({ id: 1, name: 'Milk', baseUnit: 'l', reorderThreshold: 1 })).toMatchObject({
      reorderThreshold: 1,
      reorderMode: 'suggest',
    });
    expect(toStockItem({ id: 1, name: 'Milk', baseUnit: 'l', reorderThreshold: 1, reorderMode: 'auto' }).reorderMode).toBe('auto');
  });

  it('lists open reorder suggestions, accepts one and dismisses one', async () => {
    const stored = {
      id: 5,
      itemId: 1,
      name: 'Milk',
      baseUnit: 'l',
      amount: 0.5,
      threshold: 1,
      status: 'suggested',
      listItemId: '00000000-0000-4000-8000-000000000005',
      isOpen: true,
      createdAt: '2026-12-14T09:00:00Z',
      updatedAt: '2026-12-14T09:00:00Z',
      closedAt: null,
      pushAttempts: 0,
      lastPushAttemptAt: null,
      lastPushError: null,
      pushedAt: null,
    };
    const { requests, api } = recording((request) => {
      if (request.method === 'GET') {
        return json(200, [stored]);
      }
      return request.url.endsWith('/accept')
        ? json(200, { ...stored, status: 'queued', pushAttempts: 1, lastPushError: 'source_unavailable' })
        : json(200, { ...stored, status: 'dismissed' });
    });

    const listed = await api.getReorderSuggestions();
    const accepted = await api.acceptReorderSuggestion(5);
    const dismissed = await api.dismissReorderSuggestion(5);

    const mapped = {
      id: 5,
      itemId: 1,
      name: 'Milk',
      baseUnit: 'l',
      amount: 0.5,
      threshold: 1,
      status: 'suggested',
      isOpen: true,
      createdAt: '2026-12-14T09:00:00Z',
      pushAttempts: 0,
      lastPushError: null,
    };
    expect(listed).toEqual({ ok: true, value: [mapped] });
    expect(accepted).toEqual({ ok: true, value: { ...mapped, status: 'queued', pushAttempts: 1, lastPushError: 'source_unavailable' } });
    expect(dismissed).toEqual({ ok: true, value: { ...mapped, status: 'dismissed' } });
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET http://inventory.test:5190/api/reorder/suggestions',
      'POST http://inventory.test:5190/api/reorder/suggestions/5/accept',
      'POST http://inventory.test:5190/api/reorder/suggestions/5/dismiss',
    ]);
  });

  it('reads the status and openness of a reorder suggestion from a 409', async () => {
    const { api } = recording(() =>
      json(
        409,
        {
          status: 409,
          title: 'Reorder suggestion is closed.',
          detail: "Reorder suggestion 5 is closed: the item's stock went back above its threshold.",
          suggestionStatus: 'suggested',
          isOpen: false,
        },
        'application/problem+json',
      ),
    );

    expect(await api.dismissReorderSuggestion(5)).toEqual({
      ok: false,
      status: 409,
      title: 'Reorder suggestion is closed.',
      detail: "Reorder suggestion 5 is closed: the item's stock went back above its threshold.",
      suggestionStatus: 'suggested',
      isOpen: false,
    });
  });

  it('finds the item a barcode is linked to', async () => {
    const { requests, api } = recording((request) =>
      request.url.endsWith('/4006381333931')
        ? json(200, { id: 3, name: 'Milk', baseUnit: 'l', barcodes: [{ code: '4006381333931' }] })
        : json(404, { status: 404, title: 'Barcode not found.' }, 'application/problem+json'),
    );

    expect(await api.getItemByBarcode('4006381333931')).toMatchObject({ ok: true, value: { id: 3, name: 'Milk' } });
    expect(requests[0].url).toBe('http://inventory.test:5190/api/Items/by-barcode/4006381333931');
    expect(await api.getItemByBarcode('96385074')).toEqual({ ok: false, status: 404, title: 'Barcode not found.' });
  });

  it('reads what expires and what is left of each date, and records what was thrown away', async () => {
    const stock = { itemId: 1, itemName: 'Milk', expiresAt: '2027-01-02', isPast: false, amount: 2, unit: 'l', locations: [{ id: 10, name: 'Fridge' }] };
    const item = { id: 1, name: 'Milk', baseUnit: 'l', amount: 3 };
    const movement = { ...{ id: 9, itemId: 1, delta: -2, reason: 'consumption', enteredQuantity: -2, enteredUnit: 'l' }, ...{ createdAt: '2026-12-30T08:00:00Z', amountAfter: 1 } };
    const answers = [
      json(200, [stock]),
      json(200, [{ ...item, portions: [{ expiresAt: '2027-01-02', amount: 2 }, { expiresAt: null, amount: 1 }] }, { ...item, portions: [] }, item]),
      json(200, { ...movement, expiresAt: '2027-01-02', waste: true }),
      json(200, [{ ...movement, expiresAt: null, waste: false }]),
    ];
    const { requests, api } = recording(() => answers.shift() as Response);

    expect(await api.getExpiring()).toEqual({
      ok: true,
      value: [{ itemId: 1, itemName: 'Milk', expiresAt: '2027-01-02', amount: 2, unit: 'l', locations: [{ id: 10, name: 'Fridge' }] }],
    });
    const items = await api.getItems();
    // The last one is from an InventoryService that does not keep dates apart.
    expect(items.ok && items.value.map(({ portions }) => portions)).toEqual([
      [{ expiresAt: '2027-01-02', amount: 2 }, { expiresAt: null, amount: 1 }],
      [],
      undefined,
    ]);
    expect(await api.discard(1, { quantity: 2, unit: 'l', expiresAt: '2027-01-02' }, 'k-1')).toMatchObject({
      ok: true,
      value: { id: 9, reason: 'consumption', amountAfter: 1, expiresAt: '2027-01-02', waste: true },
    });
    const history = await api.getMovements(1);
    expect(history.ok && Object.keys(history.value[0])).not.toEqual(expect.arrayContaining(['expiresAt']));
    expect(history.ok && Object.keys(history.value[0])).not.toEqual(expect.arrayContaining(['waste']));

    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    const asked = new URL(requests[0].url);
    expect([asked.pathname, Object.fromEntries(asked.searchParams)]).toEqual(['/api/expiring', { days: '7', timeZone }]);
    expect(`${requests[2].method} ${new URL(requests[2].url).pathname}`).toBe('POST /api/Items/1/discard');
    expect(requests[2].headers.get('Idempotency-Key')).toBe('k-1');
    expect(await requests[2].json()).toEqual({ quantity: 2, unit: 'l', expiresAt: '2027-01-02' });
  });

  it('reads what runs out when, and sends what the household says about it', async () => {
    const answers = [
      json(200, {
        items: [
          { key: 'item-1', itemId: 1, name: 'Flour', kind: 'use', runsOutOn: '2027-01-01', earliest: '2026-12-31', latest: '2027-01-04', isOut: false, use: { weeks: 8, averagePerWeek: 1500, spreadPerWeek: 200, unit: 'g' }, purchases: null, snoozedUntil: null, off: false },
          { key: 'name-ab', itemId: null, name: 'Milk', kind: 'purchases', runsOutOn: '2027-01-02', earliest: '2027-01-01', latest: '2027-01-03', isOut: false, use: null, purchases: { count: 9, last: '2026-12-29', days: 4.2 }, snoozedUntil: '2027-01-06', off: false },
          { key: 'item-2', itemId: 2, name: 'Tea', kind: 'none', off: true },
        ],
        ask: { itemId: 3, name: 'Rice', lastRecorded: '2026-11-01' },
      }),
      json(200, { items: null, ask: null }),
      ...Array.from({ length: 4 }, () => new Response(null, { status: 204 })),
      new Response(null, { status: 404 }),
    ];
    const { requests, api } = recording(() => answers.shift() as Response);
    const nothing = { runsOutOn: null, earliest: null, latest: null, isOut: false, use: null, purchases: null, snoozedUntil: null, off: false };
    expect(await api.getForecast()).toEqual({
      ok: true,
      value: {
        items: [
          { ...nothing, key: 'item-1', itemId: 1, name: 'Flour', runsOutOn: '2027-01-01', earliest: '2026-12-31', latest: '2027-01-04', use: { averagePerWeek: 1500, unit: 'g' } },
          { ...nothing, key: 'name-ab', itemId: null, name: 'Milk', runsOutOn: '2027-01-02', earliest: '2027-01-01', latest: '2027-01-03', purchases: { last: '2026-12-29', days: 4.2 }, snoozedUntil: '2027-01-06' },
          { ...nothing, key: 'item-2', itemId: 2, name: 'Tea', off: true },
        ],
        ask: { itemId: 3, name: 'Rice' },
      },
    });
    expect(await api.getForecast()).toEqual({ ok: true, value: { items: [], ask: null } });
    expect(await api.snoozeForecast('item-1', '2027-01-06')).toEqual({ ok: true, value: undefined });
    await api.snoozeForecast('item-1', null);
    await api.switchOffForecast('name-ab');
    await api.answerForecastQuestion(3, 'little');
    expect(await api.getForecast()).toMatchObject({ ok: false, status: 404 });
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    expect(new URL(requests[0].url).searchParams.get('timeZone')).toBe(timeZone);
    const sent = requests.slice(2, 6).map(async (request) => [request.method, new URL(request.url).pathname, await request.text()]);
    expect(await Promise.all(sent)).toEqual([
      ['PUT', '/api/forecast/item-1/snooze', '{"until":"2027-01-06"}'],
      ['PUT', '/api/forecast/item-1/snooze', '{"until":null}'],
      ['PUT', '/api/forecast/name-ab/off', ''],
      ['POST', '/api/forecast/ask', '{"itemId":3,"answer":"little"}'],
    ]);
  });

  it('sets reorder settings by writing back the item it just read with only those two fields changed', async () => {
    const item = {
      id: 1,
      name: 'Milk',
      description: 'Semi-skimmed',
      typeId: 2,
      amount: 1.5,
      baseUnit: 'l',
      defaultConsumptionUnit: 'ml',
      conversions: [],
      reorderThreshold: null,
      reorderMode: 'off',
      madeBy: { recipeId: 20, recipeName: 'Milk', mode: 'forStock' },
      allowedUnits: ['ml', 'l'],
      barcodes: [{ code: '4006381333931', packQuantity: 1, packUnit: 'l' }],
      createdAt: '2026-12-01T08:00:00Z',
      updatedAt: '2026-12-14T08:00:00Z',
      expiresAt: null,
      locations: [{ id: 10, name: 'Fridge' }],
    };
    const { requests, api } = recording(async (request) =>
      request.method === 'GET' ? json(200, item) : json(200, { ...(await request.clone().json()), allowedUnits: ['ml', 'l'], madeBy: item.madeBy }),
    );

    const result = await api.updateReorderSettings(1, { threshold: 0.75, mode: 'auto' });

    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      'GET http://inventory.test:5190/api/Items/1',
      'PUT http://inventory.test:5190/api/Items/1',
    ]);
    const writable = Object.fromEntries(Object.entries(item).filter(([key]) => !['allowedUnits', 'barcodes', 'madeBy'].includes(key)));
    expect(await requests[1].json()).toEqual({ ...writable, reorderThreshold: 0.75, reorderMode: 'auto' });
    expect(result).toEqual({
      ok: true,
      value: {
        id: 1,
        name: 'Milk',
        baseUnit: 'l',
        amount: 1.5,
        defaultConsumptionUnit: 'ml',
        allowedUnits: ['ml', 'l'],
        locations: [{ id: 10, name: 'Fridge' }],
        reorderThreshold: 0.75,
        reorderMode: 'auto',
        madeBy: { recipeId: 20, recipeName: 'Milk', mode: 'forStock' },
      },
    });
  });

  it('does not write when the item is gone and reads a plain-text 400 as the detail', async () => {
    const gone = recording(() => json(404, { status: 404, title: 'Not Found' }, 'application/problem+json'));
    const refused = recording((request) =>
      request.method === 'GET'
        ? json(200, { id: 1, name: 'Milk', amount: 1, baseUnit: 'l' })
        : new Response("Reorder mode 'auto' needs a reorder threshold.", { status: 400, headers: { 'Content-Type': 'text/plain' } }),
    );

    expect(await gone.api.updateReorderSettings(1, { threshold: null, mode: 'off' })).toEqual({ ok: false, status: 404, title: 'Not Found' });
    expect(gone.requests).toHaveLength(1);
    const failure = await refused.api.updateReorderSettings(1, { threshold: null, mode: 'auto' });
    expect(failure).toEqual({ ok: false, status: 400, detail: "Reorder mode 'auto' needs a reorder threshold." });
  });

  it('reads, switches and sorts the basket, in the time zone of the device', async () => {
    const answers = [
      json(200, { enabled: true }),
      new Response(null, { status: 204 }),
      json(200, {
        weeks: [{ start: '2026-12-28', groups: [{ group: 'fish', products: ['Trout'] }, { group: 'insects', products: ['Crickets'] }], unsorted: ['X1'] }],
        weeksWithPurchases: 1,
        unsorted: ['X1'],
      }),
      new Response(null, { status: 204 }),
    ];
    const { requests, api } = recording(() => answers.shift() as Response);
    expect(await api.getBasketEnabled()).toEqual({ ok: true, value: true });
    expect(await api.setBasketEnabled(false)).toEqual({ ok: true, value: undefined });
    // A group that is new to the client is none.
    const week = { start: '2026-12-28', groups: { fish: ['Trout'] }, unsorted: ['X1', 'Crickets'] };
    expect(await api.getBasket(4)).toEqual({ ok: true, value: { weeks: [week], weeksWithPurchases: 1 } });
    expect(await api.setFoodGroup('X1', 'legumesNuts')).toEqual({ ok: true, value: undefined });

    expect(requests.map((x) => `${x.method} ${new URL(x.url).pathname}`)).toEqual([
      'GET /api/insights/settings',
      'PUT /api/insights/settings',
      'GET /api/insights/basket',
      'PUT /api/insights/groups',
    ]);
    expect(await requests[1].json()).toEqual({ enabled: false });
    expect(Object.fromEntries(new URL(requests[2].url).searchParams)).toEqual({ weeks: '4', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    expect(await requests[3].json()).toEqual({ groups: [{ name: 'X1', group: 'legumesNuts' }] });
  });

  it('reads the basket in UTC when the server does not know the time zone', async () => {
    const answers = [json(400, { title: 'One or more validation errors occurred.' }), json(200, { weeks: [], weeksWithPurchases: 0 })];
    const { requests, api } = recording(() => answers.shift() as Response);
    expect(await api.getBasket(4)).toEqual({ ok: true, value: { weeks: [], weeksWithPurchases: 0 } });
    expect(requests.map((x) => new URL(x.url).searchParams.has('timeZone'))).toEqual([true, false]);
  });

  it('reads trends and the history of an item in the time zone of the device, else in UTC', async () => {
    const trends = { by: 'month', periods: [{ start: '2026-12-01', purchases: 3 }], items: [], products: [{ itemId: 5, name: 'Latte', unit: 'pcs', sold: [2] }] };
    const history = { itemId: 5, unit: 'pcs', by: 'week', periods: [{ start: '2026-12-28', stock: 4 }], averageUsePerWeek: null };
    const wrong = { title: 'One or more validation errors occurred.' };
    const answers = [json(200, trends), json(400, wrong), json(200, history), json(404, { title: 'Item not found.' })];
    const { requests, api } = recording(() => answers.shift() as Response);
    expect(await api.insights(createInsightsApi).getTrends('month', '2026-09-01')).toEqual({ ok: true, value: trends });
    expect(await api.insights(createInsightsApi).getItemHistory(5, 'week')).toEqual({ ok: true, value: history });
    expect(await api.insights(createInsightsApi).getItemHistory(6, 'week')).toMatchObject({ ok: false, status: 404 });
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    expect(requests.map((x) => [new URL(x.url).pathname, Object.fromEntries(new URL(x.url).searchParams)])).toEqual([
      ['/api/insights/trends', { by: 'month', from: '2026-09-01', timeZone }],
      ['/api/Items/5/history', { by: 'week', timeZone }],
      ['/api/Items/5/history', { by: 'week' }],
      ['/api/Items/6/history', { by: 'week', timeZone }],
    ]);
  });

  it('reads spending in the time zone of the device, receipts by page, one receipt, and the prices of an item', async () => {
    const spending = { by: 'month', periods: [], currencies: [], priceChanges: { up: [], down: [] }, products: [] };
    const receipt = { id: 9, shop: 'dm', day: '2026-12-28', currency: 'EUR', total: 3.49, lineCount: 1 };
    const line = { id: 91, name: 'Butter', quantity: 250, unit: 'g', paid: 3.49, itemId: 5, listId: null, sourceItemId: null };
    const price = { source: 'receipt', receiptId: 9, lineId: 91, day: '2026-12-28', shop: 'dm', paid: 3.49, currency: 'EUR', quantity: 250, unit: 'g', unitPrice: 13.96, priceUnit: 'kg', problem: null };
    const answers = [
      json(200, spending),
      json(200, { receipts: [receipt], page: 2, pageSize: 20, count: 21 }),
      json(200, { ...receipt, fiscalId: 'x*1', lines: [line, { id: 92, name: 'Bag', quantity: 1, unit: 'box' }], other: 0, createdAt: '2026-12-28T10:00:00Z', memberId: null }),
      json(200, { itemId: 5, current: price, prices: [price, { source: 'entered', day: '2026-11-02', paid: 2, currency: 'EUR', quantity: 1, unit: 'kg', unitPrice: 2, priceUnit: 'kg' }] }),
    ];
    const { requests, api: all } = recording(() => answers.shift() as Response);
    const api = all.insights(createInsightsApi);
    expect(await api.getSpending('month', '2026-07-01')).toEqual({ ok: true, value: spending });
    const summary = { id: 9, shop: 'dm', day: '2026-12-28', currency: 'EUR', total: 3.49 };
    expect(await api.getReceipts(2)).toEqual({ ok: true, value: { receipts: [summary], count: 21 } });
    expect(await api.readReceipt(9)).toEqual({
      ok: true,
      value: { ...summary, fiscalId: 'x*1', lines: [line, { id: 92, name: 'Bag', quantity: 1, unit: null, paid: null, itemId: null, listId: null, sourceItemId: null }] },
    });
    const bought = { day: '2026-12-28', shop: 'dm', line: { receiptId: 9, lineId: 91 }, paid: 3.49, currency: 'EUR', quantity: 250, unit: 'g', unitPrice: 13.96, priceUnit: 'kg' };
    expect(await api.getPrices(5)).toEqual({
      ok: true,
      value: [bought, { day: '2026-11-02', shop: null, line: null, paid: 2, currency: 'EUR', quantity: 1, unit: 'kg', unitPrice: 2, priceUnit: 'kg' }],
    });
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    expect(requests.map((x) => [new URL(x.url).pathname, Object.fromEntries(new URL(x.url).searchParams)])).toEqual([
      ['/api/insights/spending', { by: 'month', from: '2026-07-01', timeZone }],
      ['/api/receipts', { page: '2', pageSize: '20' }],
      ['/api/receipts/9', {}],
      ['/api/Items/5/prices', {}],
    ]);
  });

  it('puts a receipt right, enters a purchase, and keeps the size of a pack without touching the rest of the item', async () => {
    const item = {
      ...{ id: 5, name: 'Flour', baseUnit: 'g', amount: 700, barcodes: ['1'], allowedUnits: ['g', 'kg', 'l'], locationIds: [2], priceUnit: 'kg', sellingPrice: 2.5 },
      conversions: [{ unit: 'l', unitAmount: 1, baseAmount: 600 }, { unit: 'pcs', unitAmount: 1, baseAmount: 1000 }],
      ...{ expiresAt: '2027-01-02', portions: [{ expiresAt: '2027-01-02', quantity: 700 }], madeBy: null },
    };
    const sized = { ...item, allowedUnits: ['g', 'kg', 'l', 'pcs'] };
    const answers = [json(200, { id: 9, lines: [] }), json(200, { itemId: 5, prices: [] }), json(200, item), json(200, sized), json(404, { title: 'Not Found' })];
    const { requests, api: all } = recording(() => answers.shift() as Response);
    const api = all.insights(createInsightsApi);
    const change = { shop: '', lines: [{ id: 91, itemId: 5, clear: ['paid' as const] }] };
    expect(await api.changeReceipt(9, change)).toMatchObject({ ok: true, value: { id: 9, lines: [] } });
    expect(await api.enterPurchase(5, { paid: 2, quantity: 1, unit: 'kg', day: '2026-12-30' })).toEqual({ ok: true, value: [] });
    expect(await api.setPackSize(5, { unit: 'pcs', unitAmount: 1, baseAmount: 500 })).toMatchObject({ ok: true, value: { allowedUnits: ['pcs', 'g', 'kg', 'l'] } });
    expect(await api.setPackSize(6, { unit: 'pcs', unitAmount: 1, baseAmount: 500 })).toMatchObject({ ok: false, status: 404 });

    expect(requests.map((x) => `${x.method} ${new URL(x.url).pathname}`)).toEqual([
      ...['PATCH /api/receipts/9', 'PUT /api/Items/5/price', 'GET /api/Items/5', 'PUT /api/Items/5', 'GET /api/Items/6'],
    ]);
    expect(await requests[0].json()).toEqual(change);
    expect(await requests[1].json()).toEqual({ paid: 2, quantity: 1, unit: 'kg', date: '2026-12-30' });
    expect(await requests[3].json()).toEqual({
      ...{ id: 5, name: 'Flour', baseUnit: 'g', amount: 700, locationIds: [2], sellingPrice: 2.5, expiresAt: '2027-01-02' },
      conversions: [item.conversions[0], { unit: 'pcs', unitAmount: 1, baseAmount: 500 }],
    });
  });

  it('reads what a recipe costs, and what a batch cost', async () => {
    const purchase = { day: '2026-12-20', shop: null, line: { receiptId: 9, lineId: 92 }, paid: 3, currency: 'EUR', quantity: 1, unit: null, unitPrice: null, priceUnit: 'pcs' };
    const missing = { itemId: 2, itemName: 'Eggs', reason: 'noUnit', purchase: { source: 'receipt', ...purchase, line: undefined, receiptId: 9, lineId: 92, problem: 'noUnit' } };
    const cost = {
      ...{ recipeId: 20, currency: 'EUR', quantity: 12, unit: 'pcs', material: 0.45, other: 0.6, total: 1.05, perPiece: 0.09, priceUnit: 'pcs', complete: false },
      lines: [
        { lineId: 1, itemId: 1, itemName: 'Flour', quantity: 500, unit: 'g', cost: 0.45, complete: true, madeByRecipeId: null },
        { lineId: 2, itemId: 2, itemName: 'Eggs', quantity: 2, unit: 'pcs', cost: null, complete: false },
      ],
      // Once in a line, and once in the recipe of another one.
      missing: [missing, { ...missing, forItemId: 7 }],
    };
    const batch = { id: 6, recipeName: 'Muffins', itemId: 3, good: 3, failed: 1, unit: 'pcs', lines: [], cost: { currency: 'EUR', total: 4.4, perPiece: 1.47, priceUnit: 'pcs', complete: true } };
    const answers = [json(200, cost), json(200, [batch, { ...batch, cost: null }]), json(404, null)];
    const { requests, api } = recording(() => answers.shift() as Response);
    const insights = api.insights(createInsightsApi);
    expect(await insights.getRecipeCost(20)).toEqual({
      ok: true,
      value: {
        ...{ currency: 'EUR', quantity: 12, unit: 'pcs', other: 0.6, total: 1.05, perPiece: 0.09, priceUnit: 'pcs', complete: false },
        lines: [
          { lineId: 1, itemId: 1, name: 'Flour', quantity: 500, unit: 'g', cost: 0.45, complete: true },
          { lineId: 2, itemId: 2, name: 'Eggs', quantity: 2, unit: 'pcs', cost: null, complete: false },
        ],
        missing: [{ itemId: 2, name: 'Eggs', reason: 'noUnit', purchase }],
      },
    });
    const batches = await api.getBatches();
    expect(batches.ok && batches.value.map((x) => x.cost)).toEqual([{ currency: 'EUR', total: 4.4, perPiece: 1.47, complete: true }, undefined]);
    expect(await insights.getRecipeCost(21)).toMatchObject({ ok: false, status: 404 });
    expect(new URL(requests[0].url).pathname).toBe('/api/recipes/20/cost');
  });

  it('sets the other costs and the selling price without touching the rest of the recipe and the item', async () => {
    const lines = [{ itemId: 4, quantity: 45, unit: 'g' }];
    const product = { itemId: 5, quantity: 1, unit: 'pcs', mode: 'forStock' };
    const recipe = { id: 21, name: 'Phone stand', servings: 1, createdAt: '2026-12-14T08:00:00Z', lines: [{ id: 3, ...lines[0] }], product, otherCost: 0.1 };
    const item = { id: 5, name: 'Phone stand', baseUnit: 'pcs', amount: 7, allowedUnits: ['pcs'], priceUnit: 'pcs', reorderThreshold: 2, reorderMode: 'auto' };
    const answers = [json(200, recipe), json(200, { ...recipe, otherCost: 0.2 }), json(200, recipe), json(200, { ...recipe, otherCost: null }), json(200, item), json(200, { ...item, sellingPrice: 3 })];
    const { requests, api: all } = recording(() => answers.shift() as Response);
    const api = all.insights(createInsightsApi);
    expect(await api.setOtherCost(21, 0.2)).toMatchObject({ ok: true, value: { id: 21, otherCost: 0.2 } });
    const without = await api.setOtherCost(21, null);
    expect(without.ok && 'otherCost' in without.value).toBe(false);
    expect(await api.setSellingPrice(5, 3)).toMatchObject({ ok: true, value: { id: 5, amount: 7, sellingPrice: 3 } });
    expect(requests.map((x) => `${x.method} ${new URL(x.url).pathname}`)).toEqual([
      ...['GET /api/recipes/21', 'PUT /api/recipes/21', 'GET /api/recipes/21', 'PUT /api/recipes/21', 'GET /api/Items/5', 'PUT /api/Items/5'],
    ]);
    expect(await requests[1].json()).toEqual({ name: 'Phone stand', servings: 1, lines, product, otherCost: 0.2 });
    expect(await requests[3].json()).toEqual({ name: 'Phone stand', servings: 1, lines, product });
    expect(await requests[5].json()).toEqual({ id: 5, name: 'Phone stand', baseUnit: 'pcs', amount: 7, reorderThreshold: 2, reorderMode: 'auto', sellingPrice: 3 });
  });
});
