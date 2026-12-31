// What an owner or a member of a business calls for the pages Today and Money, over HTTP and as InventoryService answers
// (INV-110, INV-112, INV-117): the day, files to take away, spending, receipts, and what a photo says.
import type { InventoryResult, ReceiptRequest, RecognitionMode } from '../inventory/client';
import type { ReceiptChange, SentSpending } from '../inventory/insightsClient';
import { inBaseUnit, round3 } from '../inventory/shortage';
import { dayOf } from '../receipts/day';
import { toCents } from '../receipts/money';
import type { FakeInventoryApi } from './fakeInventory';

const json = (status: number, body: unknown): Response => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Today as BusinessDayService works it out. */
function todayOf(api: FakeInventoryApi): unknown {
  const day = dayOf(new Date());
  const isToday = ({ createdAt, undoneAt }: { readonly createdAt: string; readonly undoneAt: string | null }): boolean => undoneAt === null && dayOf(new Date(createdAt)) === day;
  const itemOf = (id: number) => api.items.find((x) => x.id === id);
  const sold = new Map<number, { itemId: number; name: string; quantity: number; unit: string; turnover: number | null; quantityWithoutPrice: number }>();
  for (const { itemId, name, quantity, unit } of api.sales.filter(isToday).flatMap(({ items }) => items)) {
    const item = itemOf(itemId);
    const amount = item === undefined ? quantity : (inBaseUnit({ itemId, quantity, unit }, item) ?? quantity);
    const priced = item?.baseUnit === 'g' || item?.baseUnit === 'ml' ? amount / 1000 : amount;
    const known = sold.get(itemId) ?? { itemId, name: item?.name ?? name, quantity: 0, unit: item?.baseUnit ?? unit, turnover: null, quantityWithoutPrice: 0 };
    sold.set(itemId, {
      ...known,
      quantity: round3(known.quantity + amount),
      ...(item?.sellingPrice === undefined
        ? { quantityWithoutPrice: round3(known.quantityWithoutPrice + amount) }
        : { turnover: ((known.turnover ?? 0) * 100 + toCents(priced * item.sellingPrice)) / 100 }),
    });
  }
  const lines = [...sold.values()].sort((a, b) => a.name.localeCompare(b.name));
  const now = api.items.map((item) => ({
    ...{ itemId: item.id, name: item.name, amount: item.amount, unit: item.baseUnit, threshold: item.reorderThreshold, runsOutOn: api.runsOut[item.id] ?? null },
    atThreshold: item.reorderThreshold !== null && item.amount <= item.reorderThreshold,
    isMade: item.madeBy !== null || api.recipes.some(({ product }) => product?.itemId === item.id),
  }));
  return {
    ...{ day, sold: lines, currency: 'EUR' },
    turnover: lines.reduce((sum, { turnover }) => sum + toCents(turnover ?? 0), 0) / 100,
    turnoverComplete: lines.every(({ quantityWithoutPrice }) => quantityWithoutPrice === 0),
    made: [...api.batches]
      .filter(isToday)
      .reverse()
      .map(({ id, recipeName, itemId, good, failed, unit, createdAt, memberId }) => ({ batchId: id, recipeName, itemId, itemName: itemOf(itemId)?.name ?? null, good, failed, unit, createdAt, memberId })),
    products: now.filter(({ isMade }) => isMade),
    lowMaterials: now.filter(({ isMade, atThreshold, runsOutOn }) => !isMade && (atThreshold || runsOutOn !== null)),
    useSoon: [],
  };
}

/** Null for a call of another page. */
export async function answerDay(api: FakeInventoryApi, request: Request, call: string): Promise<Response | null> {
  const send = <T>(result: InventoryResult<T>, toJson: (value: T) => unknown = (value) => value): Response =>
    result.ok ? json(result.value === undefined ? 204 : 200, toJson(result.value)) : result.status === 0 ? Response.error() : json(result.status, { ...result, ok: undefined });
  const query = new URL(request.url).searchParams;
  const [, number] = /^receipts\/(\d+)$/.exec(call) ?? [];
  const id = Number(number);
  switch (`${request.method} ${number === undefined ? call : 'receipts/#'}`) {
    case 'GET business/today':
      return send(await api.getToday(), () => todayOf(api));
    case 'GET business/files/sales':
    case 'GET business/files/batches':
    case 'GET business/files/receipts': {
      const file = await api.getFile(call.split('/')[2], Object.fromEntries(query));
      return file.ok ? new Response(file.value, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } }) : send(file);
    }
    case 'GET insights/spending':
      return send<SentSpending>(await api.getSpending(query.get('by') as 'week' | 'month', query.get('from') ?? ''));
    case 'GET capabilities':
      return send(await api.getCapabilities(), ({ productLookup, recognition, modes, pictures, allowance }) => ({
        ...{ productLookup, recognition, recognitionModes: modes, recognitionPictures: pictures },
        ...(allowance !== null && { recognitionAllowance: { plan: allowance.plan, unlimited: allowance.limit === null, ...allowance.limit } }),
      }));
    case 'POST recognition': {
      const form = await request.formData();
      const candidates = form.getAll('candidates').map(String);
      const photo = form.get('image') as Blob;
      return send(await api.recognize(photo, String(form.get('mode')) as RecognitionMode, candidates, String(form.get('language'))), ({ answers, ...value }) => ({ ...value, candidates: answers }));
    }
    case 'GET receipts':
      return send(await api.getReceipts(Number(query.get('page') ?? 1)));
    case 'POST receipts':
      return send(await api.createReceipt((await request.json()) as ReceiptRequest, request.headers.get('Idempotency-Key') ?? ''), ({ id: saved, memberId }) => ({ id: saved, memberId }));
    case 'GET receipts/#':
      return send(await api.readReceipt(id));
    case 'PATCH receipts/#':
      return send(await api.changeReceipt(id, (await request.json()) as ReceiptChange));
    case 'DELETE receipts/#':
      return send(await api.deleteReceipt(id));
    default:
      return null;
  }
}
