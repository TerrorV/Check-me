// What an owner or a member of a business calls for the page Stock, over HTTP and as InventoryService answers (INV-116,
// INV-117): items, places, recipes with what they cost, prices, the file of the stock, and items from a spreadsheet.
import type { InventoryResult, Recipe, RecipeRequest, StockItem } from '../inventory/client';
import type { ItemPrice } from '../inventory/insightsClient';
import type { ImportedRow, ImportRow } from '../business/stock/stockClient';
import type { Unit } from '../store/types';
import { sameDimension, stockItem, toBase, type FakeInventoryApi } from './fakeInventory';

const json = (status: number, body: unknown): Response => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const keyOf = (name: string): string => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
const isUnit = (unit: string): unit is Unit => ['pcs', 'g', 'kg', 'ml', 'l'].includes(unit);
const priceUnitOf = (unit: Unit): Unit => (unit === 'g' ? 'kg' : unit === 'ml' ? 'l' : unit);
const priceOf = (api: FakeInventoryApi, item: StockItem): number | null => api.pricesOf(item).find(({ unitPrice }) => unitPrice !== null)?.unitPrice ?? null;

function fileOf(api: FakeInventoryApi): string {
  const cell = (value: unknown): string => {
    const text = value == null ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const rows = [...api.items]
    .sort((a, b) => keyOf(a.name).localeCompare(keyOf(b.name)) || a.id - b.id)
    .map((item) => {
      const price = priceOf(api, item);
      const place = item.locations.map(({ name }) => name).join(', ');
      return [item.name, item.amount, item.baseUnit, place, item.reorderThreshold, price?.toFixed(2), priceUnitOf(item.baseUnit), item.sellingPrice, 'EUR', ''];
    });
  return `\uFEFF${[['name', 'amount', 'unit', 'place', 'threshold', 'price', 'priceUnit', 'sellingPrice', 'currency', 'expires'], ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}

/** One row as ItemImportService plans it. */
function plan(api: FakeInventoryApi, row: ImportRow, isRepeated: boolean): ImportedRow & { readonly item: StockItem | undefined } {
  const name = row.name.trim();
  const same = api.items.filter((item) => keyOf(item.name) === keyOf(name));
  const item = same.length === 1 && !isRepeated ? same[0] : undefined;
  const errors: { field: ImportedRow['changes'][number]; reason: ImportedRow['errors'][number]['reason'] }[] = [];
  if (name === '' || isRepeated || same.length > 1 || name.length > 200) {
    errors.push({ field: 'name', reason: name === '' ? 'missing' : isRepeated ? 'repeated' : same.length > 1 ? 'ambiguous' : 'tooLong' });
  }
  const unit = row.unit ?? item?.baseUnit ?? 'pcs';
  if (!isUnit(unit)) {
    errors.push({ field: 'unit', reason: 'unknownUnit' });
  } else if (item !== undefined && !sameDimension(item.baseUnit).includes(unit)) {
    errors.push({ field: 'unit', reason: 'unitNotAllowed' });
  }
  const isRounded = (value: number, decimals: number): boolean => value >= 0 && Number(value.toFixed(decimals)) === value;
  (['amount', 'threshold'] as const).filter((field) => row[field] !== undefined && !isRounded(row[field], 3)).forEach((field) => errors.push({ field, reason: 'invalidNumber' }));
  if (row.price !== undefined && !isRounded(row.price, 2)) {
    errors.push({ field: 'price', reason: 'invalidNumber' });
  }
  const none = { name, changes: [], before: null, after: null, lowersAmount: false, makesPlace: false, errors, item };
  if (errors.length > 0) {
    return { ...none, status: 'wrong' };
  }
  const baseUnit = item?.baseUnit ?? unit;
  const place = item === undefined || item.locations.length === 0 ? null : item.locations.map((x) => x.name).join(', ');
  const before = item === undefined ? null : { amount: item.amount, unit: baseUnit, place, threshold: item.reorderThreshold, price: priceOf(api, item), priceUnit: priceUnitOf(baseUnit) };
  const after = {
    ...{ unit: baseUnit, priceUnit: priceUnitOf(baseUnit) },
    amount: row.amount === undefined ? (before?.amount ?? 0) : toBase(row.amount, unit, baseUnit),
    threshold: row.threshold === undefined ? (before?.threshold ?? null) : toBase(row.threshold, unit, baseUnit),
    place: row.place === undefined || item?.locations.some((x) => keyOf(x.name) === keyOf(row.place ?? '')) === true ? place : row.place.trim(),
    price: row.price ?? before?.price ?? null,
  };
  const changes = [
    ...(item === undefined ? (['name', 'unit'] as const) : []),
    ...(['amount', 'place', 'threshold', 'price'] as const).filter((field) => after[field] !== (before === null ? (field === 'amount' ? 0 : null) : before[field])),
  ];
  return {
    ...{ ...none, changes, before, after },
    status: item === undefined ? 'new' : changes.length > 0 ? 'changed' : 'unchanged',
    lowersAmount: before !== null && after.amount < before.amount,
    makesPlace: changes.includes('place') && !api.locations.some((x) => keyOf(x.name) === keyOf(after.place ?? '')),
  };
}

function importItems(api: FakeInventoryApi, { rows, apply = false, allowLowerAmounts = false }: { rows: readonly ImportRow[]; apply?: boolean; allowLowerAmounts?: boolean }): Response {
  if (rows.length === 0 || rows.length > 2000) {
    return json(400, { title: 'One or more validation errors occurred.' });
  }
  const seen = new Set<string>();
  const planned = rows.map((row) => {
    const key = keyOf(row.name);
    const isRepeated = key !== '' && seen.has(key);
    seen.add(key);
    return plan(api, row, isRepeated);
  });
  const sent = planned.map(({ item, ...row }, i) => ({ row: i + 1, itemId: item?.id ?? null, ...row }));
  const isWrong = planned.some(({ status }) => status === 'wrong');
  const isLower = planned.some(({ lowersAmount }) => lowersAmount) && !allowLowerAmounts;
  if (apply && (isWrong || isLower)) {
    return json(isWrong ? 422 : 409, { code: isWrong ? 'wrong-rows' : 'lowers-amounts', title: 'Some rows are wrong.', result: { applied: false, rows: sent } });
  }
  for (const { item, after, status, changes, name } of apply ? planned : []) {
    if (after === null || status === 'unchanged') {
      continue;
    }
    const place = after.place ?? '';
    if (changes.includes('place') && !api.locations.some((x) => keyOf(x.name) === keyOf(place))) {
      api.locations = [...api.locations, { id: Math.max(0, ...api.locations.map(({ id }) => id)) + 1, name: place }];
    }
    const known = item ?? stockItem(Math.max(0, ...api.items.map(({ id }) => id)) + 1, name, { baseUnit: after.unit as Unit });
    const next: StockItem = {
      ...known,
      amount: after.amount,
      ...(changes.includes('threshold') && { reorderThreshold: after.threshold, reorderMode: known.reorderThreshold === null ? 'suggest' : known.reorderMode }),
      ...(changes.includes('place') && { locations: api.locations.filter((x) => keyOf(x.name) === keyOf(place)) }),
    };
    api.items = item === undefined ? [...api.items, next] : api.items.map((x) => (x.id === next.id ? next : x));
    if (changes.includes('price') && after.price !== null) {
      api.entered.set(next.id, { paid: after.price, quantity: 1, unit: after.priceUnit as Unit, day: '2026-12-30' });
    }
  }
  return json(200, { applied: apply, rows: sent });
}

const toPrice = ({ line, ...price }: ItemPrice): unknown => ({ ...price, receiptId: line?.receiptId, lineId: line?.lineId });

/** Null for a call of another page. */
export async function answerStock(api: FakeInventoryApi, request: Request, call: string, toItem: (item: StockItem) => unknown): Promise<Response | null> {
  const send = <T>(result: InventoryResult<T>, toJson: (value: T) => unknown = (value) => value): Response =>
    result.ok ? json(200, toJson(result.value)) : result.status === 0 ? Response.error() : json(result.status, { ...result, ok: undefined });
  const [, of, number, rest = ''] = /^(Items|recipes)\/(\d+)(?:\/(.+))?$/.exec(call) ?? [];
  const id = Number(number);
  const body = async <T>(): Promise<T> => (await request.json()) as T;
  const [, barcode] = /^barcodes\/(\d+)$/.exec(rest) ?? [];
  if (request.method === 'PUT' && barcode !== undefined) {
    return send(await api.linkBarcode(id, barcode), toItem);
  }
  const [, entryId = '', doing] = /^intake\/(\d+)\/(assign|dismiss)$/.exec(call) ?? [];
  if (doing !== undefined) {
    const done = doing === 'assign' ? await api.assignIntake(Number(entryId), await body()) : await api.dismissIntake(Number(entryId));
    return send<unknown>(done);
  }
  const [, product] = /^products\/(\d+)$/.exec(call) ?? [];
  if (product !== undefined) {
    return send(await api.getProduct(product));
  }
  switch (`${request.method} ${of === undefined ? call : `${of}/# ${rest}`.trim()}`) {
    case 'GET business/files/stock': {
      const known = await api.getPrices(api.items[0]?.id ?? 0); // refuses what the test wants refused
      return known.ok || known.status === 404 ? new Response(fileOf(api), { headers: { 'Content-Type': 'text/csv' } }) : send(known);
    }
    case 'GET intake':
      return send(await api.getPendingIntake());
    case 'GET expiring':
      return send(await api.getExpiring());
    case 'GET capabilities':
      return send(await api.getCapabilities(), ({ modes, ...capabilities }) => ({ ...capabilities, recognitionModes: modes, recognitionPictures: false, allowance: undefined }));
    case 'POST Items/import':
      return importItems(api, await body());
    case 'POST Items': {
      const { name, baseUnit, ...stock } = await body<{ name: string; baseUnit: Unit; amount: number; expiresAt?: string }>();
      return send(await api.createItem(name, baseUnit, stock), toItem);
    }
    case 'GET Items/#': {
      const item = (await api.getItems()) as InventoryResult<StockItem[]>;
      const found = item.ok ? item.value.find((x) => x.id === id) : undefined;
      return found === undefined ? json(404, { title: 'Not Found' }) : json(200, toItem(found));
    }
    case 'PUT Items/#': {
      const { sellingPrice, reorderThreshold = null, reorderMode = 'off' } = await body<Partial<StockItem>>();
      const saved = await api.updateReorderSettings(id, { threshold: reorderThreshold, mode: reorderMode });
      return saved.ok ? send(await api.setSellingPrice(id, sellingPrice ?? null), toItem) : send(saved);
    }
    case 'PUT Items/# locations':
      return send(await api.setPlaces(id, await body<readonly number[]>()), toItem);
    case 'GET Items/# prices':
      return send(await api.getPrices(id), (prices) => ({ prices: prices.map(toPrice) }));
    case 'PUT Items/# price': {
      const { date, ...purchase } = await body<{ paid: number; quantity: number; unit: Unit; date: string }>();
      return send(await api.enterPurchase(id, { ...purchase, day: date }), (prices) => ({ prices: prices.map(toPrice) }));
    }
    case 'GET Locations':
      return send(await api.getLocations());
    case 'POST Locations':
      return send(await api.createPlace((await body<{ name: string }>()).name));
    case 'POST recipes':
      return send(await api.createRecipe(toRequest(await body())));
    case 'GET recipes/#':
      return send(await api.getRecipe(id));
    case 'PUT recipes/#':
      return send(await api.replaceRecipe(id, toRequest(await body())));
    case 'DELETE recipes/#': {
      const gone = await api.deleteRecipe(id);
      return gone.ok ? json(204, null) : send(gone);
    }
    case 'GET recipes/# cost':
      return send(await api.getRecipeCost(id), ({ lines, missing, ...cost }) => ({
        ...cost,
        lines: lines.map(({ name, ...line }) => ({ ...line, itemName: name })),
        missing: missing.map(({ name, purchase, ...one }) => ({ ...one, itemName: name, purchase: purchase === null ? null : toPrice(purchase) })),
      }));
    default:
      return null;
  }
}

const toRequest = ({ product = null, ...recipe }: Omit<RecipeRequest, 'product'> & { readonly product?: Recipe['product'] }): RecipeRequest => ({ ...recipe, product });
