// In-memory InventoryService for component tests: the intake rules of INV-033, the movement rules of
// INV-022/INV-023 (sign per reason, unit check with 422, no negative stock, idempotency keys) and the consumption and
// recipe rules of INV-041/INV-042/INV-103 (a name once, an item made by one recipe and never from itself, edit only while proposed, confirm all lines or none with every shortfall listed,
// confirm twice writes once, recipes scaled to the servings asked for) and the reorder rules of INV-050..052 (threshold
// and mode with their 400s, one open suggestion per low item, accept pushes once with a fixed list item id, a failed
// push stays queued, dismiss only before the push, a closed suggestion refuses both) and the sale and batch rules of
// INV-104/INV-105 (all or nothing, what is made to order takes its recipe's lines, a key counts once, recordShort takes
// what is there, undo once and not when the product is gone) and the dates of INV-113 (what goes out takes the oldest first,
// what is thrown away only its own date) that the screens rely on.
import type {
  AssignIntakeRequest,
  Basket,
  Batch,
  BatchRequest,
  CandidateAnswer,
  CandidatePicture,
  Capabilities,
  ConsumptionLine,
  ConsumptionProposal,
  ConsumptionStatus,
  DiscardRequest,
  ExpiringStock,
  FoodGroup,
  Forecast,
  IntakeEntry,
  InventoryApi,
  InventoryFailure,
  InventoryResult,
  ItemForecast,
  MatchAnswer,
  MovementRequest,
  OpeningStock,
  PeriodLength,
  Product,
  ProposalLine,
  RecognitionAdmin,
  RecognitionMode,
  Recognition,
  RecognizedItem,
  Recipe,
  RecipeRequest,
  ReceiptRequest,
  RecognizedReceipt,
  ReorderSettings,
  ReorderSuggestion,
  Sale,
  SavedReceipt,
  SaleRequest,
  Shortfall,
  StockAnswer,
  StockItem,
  StockLocation,
  StockMovement,
  UnitConversion,
} from '../inventory/client';
import {
  receiptsPerPage,
  sameKind,
  type EnteredPurchase,
  type InsightsApi,
  type ItemPrice,
  type Receipt,
  type ReceiptChange,
  type ReceiptPage,
  type RecipeCost,
  type SentHistory,
  type SentSpending,
  type SentTrends,
} from '../inventory/insightsClient';
import type { PlacesApi } from '../inventory/placesClient';
import { daysSince } from '../receipts/day';
import type { Unit } from '../store/types';
import type { FakeBasket } from './fakeBasket';
import type { FakeRecognitionService } from './fakeRecognition';
import { asReceipt, batchCostOf, changed, newestFirst, pricesOf, recipeCostOf, spendingOf, type GivenSpending, type KeptReceipt, type Priced } from './fakeSpending';
import type { FakeTrends } from './fakeTrends';

const dimensions: readonly (readonly Unit[])[] = [['pcs'], ['g', 'kg'], ['ml', 'l']];

/** Units of the base unit's dimension (no per-item conversions in the fake). */
export function sameDimension(unit: Unit): readonly Unit[] {
  return dimensions.find((d) => d.includes(unit)) ?? [unit];
}

/** Factor of each unit to the first unit of its dimension. */
const factors: Record<Unit, number> = { pcs: 1, g: 1, kg: 1000, ml: 1, l: 1000 };

/** `quantity` of `unit` in `baseUnit`, rounded to thousandths like the ledger; same dimension only. */
export function toBase(quantity: number, unit: Unit, baseUnit: Unit): number {
  return Math.round(((quantity * factors[unit]) / factors[baseUnit]) * 1000) / 1000;
}

/** By name on the list: the answer, and the position of the product meant. */
export type Answers = Readonly<Record<string, readonly ['yes' | 'unsure', number]>>;

/** A product in a photo for tests: certain, without amount or barcode. */
export function recognized(name: string, extra: Partial<RecognizedItem> = {}): RecognizedItem {
  return { name, quantity: null, unit: null, barcode: null, confidence: 1, ...extra };
}

/** A stock item for tests: base unit pcs, nothing in stock, no locations, units of the base unit's dimension. */
export function stockItem(id: number, name: string, extra: Partial<StockItem> = {}): StockItem {
  const baseUnit = extra.baseUnit ?? 'pcs';
  return {
    id,
    name,
    baseUnit,
    amount: 0,
    defaultConsumptionUnit: null,
    allowedUnits: sameDimension(baseUnit),
    locations: [],
    reorderThreshold: null,
    reorderMode: 'off',
    madeBy: null,
    ...extra,
  };
}

/** An estimate for tests (INV-114): from purchases every four days, the last one two days ago; or none, without a day. */
export function estimate(name: string, runsOutOn: string | null, extra: Partial<ItemForecast> = {}): ItemForecast {
  return {
    ...{ key: `name-${name}`, itemId: null, name, runsOutOn, earliest: runsOutOn, latest: runsOutOn, isOut: false, use: null },
    purchases: runsOutOn === null || extra.use != null ? null : { last: '2026-12-28', days: 4 },
    ...{ snoozedUntil: null, off: false },
    ...extra,
  };
}

/** An open reorder suggestion for tests: status suggested, nothing pushed yet. */
export function suggestion(id: number, item: StockItem, extra: Partial<ReorderSuggestion> = {}): ReorderSuggestion {
  return {
    id,
    itemId: item.id,
    name: item.name,
    baseUnit: item.baseUnit,
    amount: item.amount,
    threshold: item.reorderThreshold ?? 0,
    status: 'suggested',
    isOpen: true,
    createdAt: '2026-12-14T09:00:00Z',
    pushAttempts: 0,
    lastPushError: null,
    ...extra,
  };
}

/** The shopping list behind InventoryService: takes a pushed suggestion, or names the push error. */
export type ShoppingListPush = (suggestion: ReorderSuggestion) => Promise<'added' | 'source_unavailable' | 'list_not_found'>;

/** A proposed proposal for tests: kind manual, no note, lines numbered from `id * 100`. */
export function proposal(id: number, lines: readonly ConsumptionLine[], extra: Partial<ConsumptionProposal> = {}): ConsumptionProposal {
  return {
    id,
    kind: 'manual',
    note: null,
    status: 'proposed',
    createdAt: '2026-12-14T09:00:00Z',
    lines: lines.map((line, index) => ({ id: id * 100 + index, ...line })),
    ...extra,
  };
}

/** Rounds half away from zero to three decimal places, like InventoryService. */
function round3(value: number): number {
  return (Math.sign(value) * Math.round(Math.abs(value) * 1000)) / 1000;
}

/**
 * The item after so much came in (with this date) or went out: from its oldest date first, or from this one only. An item
 * without portions is in a service from before INV-113, and stays that way.
 */
function moved(item: StockItem, delta: number, expiresAt: string | null = null, onlyThatDate = false): StockItem {
  const amount = round3(item.amount + delta);
  if (item.portions === undefined) {
    return { ...item, amount };
  }
  let portions = item.portions.some((x) => x.expiresAt === expiresAt) || delta <= 0 ? item.portions : [...item.portions, { expiresAt, amount: 0 }];
  if (delta > 0) {
    portions = portions.map((x) => (x.expiresAt === expiresAt ? { ...x, amount: round3(x.amount + delta) } : x));
  } else {
    let left = -delta;
    portions = portions.map((x) => {
      const taken = onlyThatDate && x.expiresAt !== expiresAt ? 0 : Math.min(left, x.amount);
      left = round3(left - taken);
      return { ...x, amount: round3(x.amount - taken) };
    });
  }
  const byDate = portions.filter((x) => x.amount > 0).sort((a, b) => (a.expiresAt ?? '9999').localeCompare(b.expiresAt ?? '9999'));
  return { ...item, amount, portions: byDate };
}

const recipeNotFound: InventoryFailure = { ok: false, status: 404, title: 'Recipe not found.' };

/** `getToday` and `getFile`: the calls of the pages Today and Money of the portal, which fakeDay.ts answers. */
type Method = keyof InventoryApi | keyof InsightsApi | keyof PlacesApi | 'getToday' | 'getFile';

export class FakeInventoryApi implements InventoryApi, InsightsApi, PlacesApi {
  entries: IntakeEntry[];
  items: StockItem[];
  /** Item id per linked barcode (INV-070). */
  barcodes: Readonly<Record<string, number>>;
  capabilities: Capabilities;
  /** What the product lookup knows, per barcode; others answer 404. */
  products: Readonly<Record<string, Product>>;
  /** The service behind photo recognition; with one, it says whether photos can be recognised. */
  readonly recognition: FakeRecognitionService | undefined;
  /** What every photo shows. */
  inPhoto: readonly RecognizedItem[];
  /** What every photo answers for these names, with the position in `inPhoto`; others get a no. Null: a server without answers. */
  answers: Answers | null = null;
  /** Where the photo of a shelf shows these names; others are not on it. */
  onShelf: Readonly<Record<string, Pick<CandidateAnswer, 'answer' | 'seen' | 'boxes'>>> = {};
  /** Every recognize call, answered or not. */
  readonly recognitions: { photo: Blob; mode: RecognitionMode; candidates: readonly string[]; language: string; signal?: AbortSignal; pictures: readonly CandidatePicture[] }[] = [];
  /** What each rememberAnswers call brought, answered or not. */
  readonly remembered: (readonly MatchAnswer[])[] = [];
  locations: StockLocation[];
  readonly assigned: { entryId: number; request: AssignIntakeRequest }[] = [];
  readonly dismissed: number[] = [];
  movements: StockMovement[];
  /** Every recordMovement call with its key, accepted or not. */
  readonly recorded: { itemId: number; request: MovementRequest; idempotencyKey: string }[] = [];
  /** Every discard call with its key, answered or not. */
  readonly discarded: { itemId: number; request: DiscardRequest; idempotencyKey: string }[] = [];
  /** It keeps a date for each purchase (INV-113). */
  readonly hasDates: boolean;
  /** What runs out when (INV-114), as the test says; null: a service without it. */
  forecast: Forecast | null = null;
  /** For Today of a business: the day on which an item runs out, by its ID. */
  runsOut: Readonly<Record<number, string>> = {};
  /** Every file to take away that was asked for. */
  readonly files: { readonly kind: string; readonly query: Readonly<Record<string, string>> }[] = [];
  /** Every answer to the question of the day that counted. */
  readonly answered: { itemId: number; answer: StockAnswer }[] = [];
  private readonly byKey = new Map<string, { itemId: number; body: string; movement: StockMovement }>();
  private nextMovementId = 5000;
  readonly calls: Method[] = [];
  /** The next call of a method answers this failure instead. */
  readonly failNext = new Map<Method, InventoryFailure>();
  /** The next call of a method does its work, but its answer is lost. */
  readonly loseNext = new Set<Method>();
  private nextItemId = 1000;
  /** Newest first. */
  sales: Sale[];
  batches: Batch[];
  /** Every createSale and createBatch call with its key, accepted or not. */
  readonly sold: { request: SaleRequest; idempotencyKey: string }[] = [];
  readonly made: { request: BatchRequest; idempotencyKey: string }[] = [];
  /** The body and the ID of what each key recorded. */
  private readonly recordKeys = new Map<string, { body: string; id: number }>();
  private nextRecordId = 50;
  proposals: ConsumptionProposal[];
  recipes: Recipe[];
  /** Every replaceProposalLines call that was accepted. */
  readonly replaced: { proposalId: number; lines: readonly ConsumptionLine[] }[] = [];
  /** Every proposeRecipe call, accepted or not. */
  readonly proposed: { recipeId: number; servings: number }[] = [];
  private nextRecipeId = 400;
  private nextProposalId = 700;
  private nextLineId = 9000;
  /** Every suggestion, closed ones included; the API lists the open ones. */
  suggestions: ReorderSuggestion[];
  /** Suggestions the shopping list took, each once (the fixed list item id). */
  readonly pushedToList: number[] = [];
  /** Every accepted updateReorderSettings call. */
  readonly reorderUpdates: { itemId: number; settings: ReorderSettings }[] = [];
  private nextSuggestionId = 300;
  /** The shopping list; without one, accept only queues (no Intake:ListId). */
  pushToList: ShoppingListPush | undefined;
  /** What was ticked off lately; undefined for an InventoryService from before INV-106. */
  readonly basket: FakeBasket | undefined;
  /** Stock and sales over time; undefined for an InventoryService from before INV-107. */
  readonly trends: FakeTrends | undefined;

  /** What every photo is, and what it says as a receipt; absent for a server that reads no amounts (before INV-109). */
  receipt: RecognizedReceipt | undefined;
  /** What the household keeps, oldest first; undefined for an InventoryService from before INV-110. */
  receipts: KeptReceipt[] | undefined;
  spending: GivenSpending;
  /** The first day of each question about spending. */
  readonly spendingAsked: { readonly by: PeriodLength; readonly from: string }[] = [];
  /** Every changeReceipt call, accepted or not. */
  readonly receiptChanges: { receiptId: number; change: ReceiptChange }[] = [];
  /** What enterPurchase and setPackSize kept, by item. */
  readonly entered = new Map<number, EnteredPurchase>();
  readonly packSizes = new Map<number, readonly UnitConversion[]>();
  /** Every createReceipt call with its key, answered or not. */
  readonly receiptCalls: { request: ReceiptRequest; idempotencyKey: string }[] = [];
  private readonly receiptKeys = new Map<string, { body: string; id: number }>();
  private nextReceiptId = 80;

  constructor(
    init: {
      entries?: IntakeEntry[];
      items?: StockItem[];
      /** When left out: as the items have it. */
      hasDates?: boolean;
      barcodes?: Readonly<Record<string, number>>;
      capabilities?: Partial<Capabilities>;
      products?: Readonly<Record<string, Product>>;
      recognition?: FakeRecognitionService;
      inPhoto?: readonly RecognizedItem[];
      locations?: StockLocation[];
      movements?: StockMovement[];
      proposals?: ConsumptionProposal[];
      recipes?: Recipe[];
      suggestions?: ReorderSuggestion[];
      sales?: Sale[];
      batches?: Batch[];
      pushToList?: ShoppingListPush;
      basket?: FakeBasket;
      trends?: FakeTrends;
      receipt?: RecognizedReceipt;
      /** Kept already, oldest first; they get the IDs from 1 on. */
      receipts?: readonly ReceiptRequest[];
      spending?: GivenSpending;
    } = {},
  ) {
    this.entries = init.entries ?? [];
    this.receipt = init.receipt;
    this.receipts = init.receipts?.map((request, i) => ({ id: i + 1, memberId: null, savedAt: `${request.day}T18:00:00Z`, request })) ?? (init.receipt === undefined ? undefined : []);
    this.spending = init.spending ?? {};
    this.items = init.items ?? [];
    this.hasDates = init.hasDates ?? this.items.some(({ portions }) => portions !== undefined);
    this.barcodes = init.barcodes ?? {};
    this.capabilities = { productLookup: false, recognition: false, modes: [], pictures: false, allowance: null, ...init.capabilities };
    this.products = init.products ?? {};
    this.recognition = init.recognition;
    this.inPhoto = init.inPhoto ?? [];
    this.locations = init.locations ?? [];
    this.movements = init.movements ?? [];
    this.proposals = init.proposals ?? [];
    this.recipes = init.recipes ?? [];
    this.suggestions = init.suggestions ?? [];
    this.sales = init.sales ?? [];
    this.batches = init.batches ?? [];
    this.pushToList = init.pushToList;
    this.basket = init.basket;
    this.trends = init.trends;
  }

  /** 400 for a missing item, 422 for a unit the item does not accept, else undefined. */
  private checkLines(lines: readonly ConsumptionLine[]): InventoryFailure | undefined {
    for (const line of lines) {
      const item = this.items.find((x) => x.id === line.itemId);
      if (item === undefined) {
        return { ok: false, status: 400, title: 'Item not found.', detail: `Item ${line.itemId} was not found.` };
      }
      if (!(item.allowedUnits as readonly string[]).includes(line.unit)) {
        return {
          ok: false,
          status: 422,
          title: 'Unit not allowed for this item.',
          detail: `Unit '${line.unit}' is not allowed for item ${item.id}. Allowed units: ${item.allowedUnits.join(', ')}.`,
          unit: line.unit,
          allowedUnits: item.allowedUnits,
        };
      }
    }
    return undefined;
  }

  private withNewIds(lines: readonly ConsumptionLine[]): ProposalLine[] {
    return lines.map((line) => ({ id: this.nextLineId++, itemId: line.itemId, quantity: line.quantity, unit: line.unit }));
  }

  private decided(found: ConsumptionProposal): InventoryFailure {
    return {
      ok: false,
      status: 409,
      title: `Consumption proposal is ${found.status}.`,
      code: 'proposal-decided',
      proposalStatus: found.status,
    };
  }

  private store(updated: ConsumptionProposal): ConsumptionProposal {
    this.proposals = this.proposals.map((p) => (p.id === updated.id ? updated : p));
    return updated;
  }

  private injected(method: Method): InventoryFailure | undefined {
    this.calls.push(method);
    const failure = this.failNext.get(method);
    this.failNext.delete(method);
    return failure;
  }

  async getPendingIntake(): Promise<InventoryResult<IntakeEntry[]>> {
    return this.injected('getPendingIntake') ?? { ok: true, value: [...this.entries] };
  }

  async getItems(): Promise<InventoryResult<StockItem[]>> {
    return this.injected('getItems') ?? { ok: true, value: this.items.map((item) => ({ ...item, madeBy: this.makerOf(item.id) })) };
  }

  private makerOf(itemId: number): StockItem['madeBy'] {
    const maker = this.recipes.find((recipe) => recipe.product?.itemId === itemId);
    return maker?.product == null ? null : { recipeId: maker.id, recipeName: maker.name, mode: maker.product.mode };
  }

  private newItem(name: string, baseUnit: Unit): StockItem {
    return stockItem(this.nextItemId++, name.trim(), { baseUnit, ...(this.hasDates && { portions: [] }) });
  }

  async createItem(name: string, baseUnit: Unit, { amount, expiresAt }: OpeningStock = { amount: 0 }): Promise<InventoryResult<StockItem>> {
    const failure = this.injected('createItem');
    if (failure !== undefined) {
      return failure;
    }
    const created = moved(this.newItem(name, baseUnit), amount, expiresAt);
    this.items = [...this.items, created];
    if (amount > 0) {
      this.keep(created, amount, { reason: 'correction', sourceRef: 'item:create', ...(expiresAt !== undefined && { expiresAt }) });
    }
    return this.answer('createItem', created);
  }

  async createPlace(name: string): Promise<InventoryResult<StockLocation>> {
    const failure = this.injected('createPlace');
    if (failure !== undefined) {
      return failure;
    }
    const made = { id: Math.max(0, ...this.locations.map(({ id }) => id)) + 1, name };
    this.locations = [...this.locations, made];
    return { ok: true, value: made };
  }

  async setPlaces(itemId: number, placeIds: readonly number[]): Promise<InventoryResult<StockItem>> {
    return this.injected('setPlaces') ?? this.changed(itemId, { locations: this.locations.filter(({ id }) => placeIds.includes(id)) });
  }

  async linkBarcode(itemId: number, barcode: string): Promise<InventoryResult<StockItem>> {
    const failure = this.injected('linkBarcode');
    const owner = this.items.find(({ id }) => id === this.barcodes[barcode]);
    if (failure !== undefined) {
      return failure;
    }
    if (owner !== undefined && owner.id !== itemId) {
      return { ok: false, status: 409, title: 'Barcode belongs to another item.', code: 'barcode-taken', barcode, itemName: owner.name };
    }
    this.barcodes = { ...this.barcodes, [barcode]: itemId };
    return this.changed(itemId, { barcodes: Object.keys(this.barcodes).filter((code) => this.barcodes[code] === itemId) });
  }

  private changed(itemId: number, change: Partial<StockItem>): InventoryResult<StockItem> {
    this.items = this.items.map((item) => (item.id === itemId ? { ...item, ...change } : item));
    const item = this.items.find(({ id }) => id === itemId);
    return item === undefined ? { ok: false, status: 404, title: 'Item not found.' } : { ok: true, value: item };
  }

  async getItemByBarcode(barcode: string): Promise<InventoryResult<StockItem>> {
    const item = this.items.find((x) => x.id === this.barcodes[barcode]);
    return (
      this.injected('getItemByBarcode') ??
      (item === undefined ? { ok: false, status: 404, title: 'Barcode not found.' } : { ok: true, value: { ...item, madeBy: this.makerOf(item.id) } })
    );
  }

  async getCapabilities(): Promise<InventoryResult<Capabilities>> {
    return this.injected('getCapabilities') ?? { ok: true, value: { ...this.capabilities, ...this.recognition?.capabilities } };
  }

  recognitionAdmin(adminKey: string | null): RecognitionAdmin {
    this.calls.push('recognitionAdmin');
    if (this.recognition === undefined) {
      throw new Error('This test has no RecognitionService');
    }
    return this.recognition.admin(adminKey);
  }

  async getProduct(barcode: string): Promise<InventoryResult<Product>> {
    const product = this.products[barcode];
    return (
      this.injected('getProduct') ??
      (product === undefined ? { ok: false, status: 404, title: 'Product not found.' } : { ok: true, value: product })
    );
  }

  async recognize(
    photo: Blob,
    mode: RecognitionMode,
    candidates: readonly string[],
    language: string,
    signal?: AbortSignal,
    pictures: readonly CandidatePicture[] = [],
  ): Promise<InventoryResult<Recognition>> {
    this.recognitions.push({ photo, mode, candidates, language, signal, pictures });
    const value =
      mode === 'shelf' ? { items: [], answers: this.foundOnShelf(candidates, pictures) } : {
            ...(this.receipt !== undefined && { kind: 'receipt' as const, receipt: this.receipt }),
            items: [...this.inPhoto],
            answers: this.answersFor(candidates),
          };
    return this.injected('recognize') ?? { ok: true, value };
  }

  async rememberAnswers(answers: readonly MatchAnswer[]): Promise<InventoryResult<void>> {
    this.remembered.push(answers);
    return this.injected('rememberAnswers') ?? { ok: true, value: undefined };
  }

  /** As the server, it says nothing about the pack for a name without a picture, and "other" when `onShelf` does not say. */
  private foundOnShelf(candidates: readonly string[], pictures: readonly CandidatePicture[]): CandidateAnswer[] {
    return candidates.flatMap((name, index) => {
      if (!(name in this.onShelf)) {
        return [];
      }
      const { boxes = [], ...found } = this.onShelf[name];
      const hasPicture = pictures.some((x) => x.index === index);
      return [{ index, item: null, ...found, boxes: boxes.map(({ pack, ...box }) => (hasPicture ? { ...box, pack: pack ?? 'other' } : box)) }];
    });
  }

  private answersFor(candidates: readonly string[]): CandidateAnswer[] | null {
    const { answers } = this;
    return answers === null
      ? null
      : candidates.map((name, index) => {
          const [answer, item] = answers[name] ?? ['no', null];
          return { index, answer, item };
        });
  }

  async getLocations(): Promise<InventoryResult<StockLocation[]>> {
    return this.injected('getLocations') ?? { ok: true, value: [...this.locations] };
  }

  async assignIntake(entryId: number, request: AssignIntakeRequest): Promise<InventoryResult<{ itemId: number }>> {
    const failure = this.injected('assignIntake');
    if (failure !== undefined) {
      return failure;
    }
    if (!this.entries.some((e) => e.id === entryId)) {
      return { ok: false, status: 404, title: 'Intake entry not found.' };
    }
    let item = this.items.find((x) => x.id === request.itemId);
    if (request.newItem != null) {
      item = this.newItem(request.newItem.name, request.newItem.baseUnit as Unit);
    }
    if (item === undefined) {
      return { ok: false, status: 400, title: 'Item not found.' };
    }
    if (!item.allowedUnits.includes(request.unit as Unit)) {
      return { ok: false, status: 422, title: 'Unit not allowed for this item.', allowedUnits: item.allowedUnits };
    }
    const added = this.locations.filter((l) => request.locationIds.includes(l.id) && !item.locations.some((x) => x.id === l.id));
    const delta = toBase(request.quantity, request.unit as Unit, item.baseUnit);
    const updated: StockItem = { ...moved(item, delta, request.expiresAt), locations: [...item.locations, ...added] };
    this.items = [...this.items.filter((x) => x.id !== updated.id), updated];
    this.entries = this.entries.filter((e) => e.id !== entryId);
    this.assigned.push({ entryId, request });
    if (this.hasDates) {
      this.keep(updated, delta, { reason: 'intake', ...(request.expiresAt != null && { expiresAt: request.expiresAt }) });
    }
    return { ok: true, value: { itemId: updated.id } };
  }

  async dismissIntake(entryId: number): Promise<InventoryResult<void>> {
    const failure = this.injected('dismissIntake');
    if (failure !== undefined) {
      return failure;
    }
    if (!this.entries.some((e) => e.id === entryId)) {
      return { ok: false, status: 404, title: 'Intake entry not found.' };
    }
    this.entries = this.entries.filter((e) => e.id !== entryId);
    this.dismissed.push(entryId);
    return { ok: true, value: undefined };
  }

  async getMovements(itemId: number): Promise<InventoryResult<StockMovement[]>> {
    const failure = this.injected('getMovements');
    if (failure !== undefined) {
      return failure;
    }
    if (!this.items.some((x) => x.id === itemId)) {
      return { ok: false, status: 404, title: 'Item not found.' };
    }
    return { ok: true, value: this.movements.filter((m) => m.itemId === itemId) };
  }

  private keep({ id, baseUnit, amount }: StockItem, delta: number, extra: Pick<StockMovement, 'reason'> & Partial<StockMovement>): StockMovement {
    const movement: StockMovement = {
      ...{ id: this.nextMovementId++, itemId: id, delta, enteredQuantity: delta, enteredUnit: baseUnit },
      ...{ sourceRef: null, memberId: null, note: null, createdAt: new Date().toISOString(), amountAfter: amount },
      ...extra,
    };
    this.movements = [...this.movements, movement];
    return movement;
  }

  async getExpiring(): Promise<InventoryResult<ExpiringStock[]>> {
    const failure = this.injected('getExpiring') ?? (this.hasDates ? undefined : { ok: false, status: 404, title: 'Not found.' });
    if (failure !== undefined) {
      return failure;
    }
    const value = this.items.flatMap(({ id, name, baseUnit, locations, portions = [] }) =>
      portions.flatMap(({ expiresAt, amount }) =>
        expiresAt !== null && daysSince(expiresAt) >= -7 ? [{ itemId: id, itemName: name, expiresAt, amount, unit: baseUnit, locations }] : [],
      ),
    );
    return { ok: true, value: value.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt) || a.itemName.localeCompare(b.itemName)) };
  }

  async getForecast(): Promise<InventoryResult<Forecast>> {
    const failure = this.injected('getForecast');
    return failure ?? (this.forecast === null ? { ok: false, status: 404 } : { ok: true, value: this.forecast });
  }

  async snoozeForecast(key: string, until: string | null): Promise<InventoryResult<void>> {
    return this.injected('snoozeForecast') ?? this.chooseForecast(key, { snoozedUntil: until, off: false });
  }

  async switchOffForecast(key: string): Promise<InventoryResult<void>> {
    return this.injected('switchOffForecast') ?? this.chooseForecast(key, { snoozedUntil: null, off: true });
  }

  /** `none` leaves nothing in stock, and nothing more is asked that day. */
  async answerForecastQuestion(itemId: number, answer: StockAnswer): Promise<InventoryResult<void>> {
    const failure = this.injected('answerForecastQuestion');
    if (failure !== undefined || this.forecast === null) {
      return failure ?? { ok: false, status: 404 };
    }
    this.answered.push({ itemId, answer });
    this.forecast = { ...this.forecast, ask: null };
    if (answer === 'none') {
      this.items = this.items.map((item) => (item.id === itemId ? moved(item, -item.amount) : item));
    }
    return { ok: true, value: undefined };
  }

  private chooseForecast(key: string, choice: Pick<ItemForecast, 'snoozedUntil' | 'off'>): InventoryResult<void> {
    if (this.forecast?.items.some((item) => item.key === key) !== true) {
      return { ok: false, status: 404, title: 'Not found.' };
    }
    this.forecast = { ...this.forecast, items: this.forecast.items.map((item) => (item.key === key ? { ...item, ...choice } : item)) };
    return { ok: true, value: undefined };
  }

  async discard(itemId: number, request: DiscardRequest, idempotencyKey: string): Promise<InventoryResult<StockMovement>> {
    this.discarded.push({ itemId, request, idempotencyKey });
    const body = JSON.stringify(['discard', itemId, request]);
    const earlier = this.byKey.get(idempotencyKey);
    const item = this.items.find((x) => x.id === itemId);
    const failure = this.injected('discard');
    if (failure !== undefined || item === undefined) {
      return failure ?? { ok: false, status: 404, title: 'Item not found.' };
    }
    if (earlier !== undefined) {
      return earlier.body === body
        ? this.answer('discard', earlier.movement)
        : { ok: false, status: 409, title: 'Idempotency key already used.', code: 'idempotency-key-conflict' };
    }
    const { quantity, unit, expiresAt } = request;
    const required = toBase(quantity, unit, item.baseUnit);
    const available = item.portions?.find((x) => x.expiresAt === expiresAt)?.amount ?? 0;
    if (available < required) {
      return { ok: false, status: 409, title: 'Not enough stock.', code: 'insufficient-stock', baseUnit: item.baseUnit, available, required };
    }
    const updated = moved(item, -required, expiresAt, true);
    this.items = this.items.map((x) => (x.id === itemId ? updated : x));
    const movement = this.keep(updated, -required, { reason: 'consumption', waste: true, expiresAt, enteredQuantity: -quantity, enteredUnit: unit });
    this.byKey.set(idempotencyKey, { itemId, body, movement });
    return this.answer('discard', movement);
  }

  async recordMovement(itemId: number, request: MovementRequest, idempotencyKey: string): Promise<InventoryResult<StockMovement>> {
    this.recorded.push({ itemId, request, idempotencyKey });
    const failure = this.injected('recordMovement');
    if (failure !== undefined) {
      return failure;
    }
    const body = JSON.stringify([itemId, request]);
    const earlier = this.byKey.get(idempotencyKey);
    if (earlier !== undefined) {
      return earlier.body === body
        ? this.answer('recordMovement', earlier.movement)
        : { ok: false, status: 409, title: 'Idempotency key already used.', code: 'idempotency-key-conflict' };
    }
    const item = this.items.find((x) => x.id === itemId);
    if (item === undefined) {
      return { ok: false, status: 404, title: 'Item not found.' };
    }
    const sign = Math.sign(request.quantity);
    const wrongSign =
      sign === 0 ||
      (request.reason === 'intake' && sign < 0) ||
      ((request.reason === 'consumption' || request.reason === 'sale') && sign > 0);
    if (wrongSign) {
      return { ok: false, status: 400, title: 'Invalid movement.', detail: `${request.reason} has the wrong sign.` };
    }
    if (!item.allowedUnits.includes(request.unit)) {
      return { ok: false, status: 422, title: 'Unit not allowed for this item.', allowedUnits: item.allowedUnits };
    }
    const delta = toBase(request.quantity, request.unit, item.baseUnit);
    const amountAfter = Math.round((item.amount + delta) * 1000) / 1000;
    if (amountAfter < 0) {
      return {
        ok: false,
        status: 409,
        title: 'Not enough stock.',
        code: 'insufficient-stock',
        baseUnit: item.baseUnit,
        available: item.amount,
        required: -delta,
      };
    }
    const movement: StockMovement = {
      id: this.nextMovementId++,
      itemId,
      delta,
      enteredQuantity: request.quantity,
      enteredUnit: request.unit,
      reason: request.reason,
      sourceRef: null,
      memberId: null,
      note: request.note ?? null,
      createdAt: new Date().toISOString(),
      amountAfter,
      ...(request.expiresAt !== undefined && { expiresAt: request.expiresAt }),
    };
    this.items = this.items.map((x) => (x.id === itemId ? moved(x, delta, request.expiresAt) : x));
    this.movements = [...this.movements, movement];
    this.byKey.set(idempotencyKey, { itemId, body, movement });
    return this.answer('recordMovement', movement);
  }

  async getProposals(status: ConsumptionStatus): Promise<InventoryResult<ConsumptionProposal[]>> {
    return this.injected('getProposals') ?? { ok: true, value: this.proposals.filter((p) => p.status === status) };
  }

  async replaceProposalLines(proposalId: number, lines: readonly ConsumptionLine[]): Promise<InventoryResult<ConsumptionProposal>> {
    const failure = this.injected('replaceProposalLines');
    if (failure !== undefined) {
      return failure;
    }
    const found = this.proposals.find((p) => p.id === proposalId);
    if (found === undefined) {
      return { ok: false, status: 404, title: 'Consumption proposal not found.' };
    }
    if (found.status !== 'proposed') {
      return this.decided(found);
    }
    const invalid = this.checkLines(lines);
    if (invalid !== undefined) {
      return invalid;
    }
    this.replaced.push({ proposalId, lines });
    return { ok: true, value: this.store({ ...found, lines: this.withNewIds(lines) }) };
  }

  async confirmProposal(proposalId: number): Promise<InventoryResult<ConsumptionProposal>> {
    const failure = this.injected('confirmProposal');
    if (failure !== undefined) {
      return failure;
    }
    const found = this.proposals.find((p) => p.id === proposalId);
    if (found === undefined) {
      return { ok: false, status: 404, title: 'Consumption proposal not found.' };
    }
    if (found.status === 'confirmed') {
      return { ok: true, value: found };
    }
    if (found.status === 'rejected') {
      return this.decided(found);
    }
    if (found.lines.length === 0) {
      return { ok: false, status: 409, title: 'Consumption proposal has no lines.', code: 'proposal-empty', proposalStatus: 'proposed' };
    }
    const invalid = this.checkLines(found.lines);
    if (invalid !== undefined) {
      return invalid;
    }
    // Running stock per item in line order; a short line takes nothing, every short line is listed.
    const running = new Map(this.items.map((x) => [x.id, x.amount]));
    const shortfalls: Shortfall[] = [];
    const deltas: { line: ProposalLine; item: StockItem; delta: number }[] = [];
    for (const line of found.lines) {
      const item = this.items.find((x) => x.id === line.itemId)!;
      const required = toBase(line.quantity, line.unit as Unit, item.baseUnit);
      const available = running.get(item.id) ?? 0;
      if (available < required) {
        shortfalls.push({ lineId: line.id, itemId: item.id, baseUnit: item.baseUnit, available, required });
        continue;
      }
      running.set(item.id, round3(available - required));
      deltas.push({ line, item, delta: -required });
    }
    if (shortfalls.length > 0) {
      return { ok: false, status: 409, title: 'Not enough stock.', code: 'insufficient-stock', proposalStatus: 'proposed', shortfalls };
    }
    const after = new Map(this.items.map((x) => [x.id, x.amount]));
    for (const { line, item, delta } of deltas) {
      const amountAfter = round3((after.get(item.id) ?? 0) + delta);
      after.set(item.id, amountAfter);
      this.movements = [
        ...this.movements,
        {
          id: this.nextMovementId++,
          itemId: item.id,
          delta,
          enteredQuantity: -line.quantity,
          enteredUnit: line.unit as Unit,
          reason: found.kind === 'sale' ? 'sale' : 'consumption',
          sourceRef: `consumption:${found.id}`,
          memberId: null,
          note: found.note,
          createdAt: new Date().toISOString(),
          amountAfter,
        },
      ];
    }
    this.items = this.items.map((x) => moved(x, round3((after.get(x.id) ?? x.amount) - x.amount)));
    return { ok: true, value: this.store({ ...found, status: 'confirmed' }) };
  }

  async rejectProposal(proposalId: number): Promise<InventoryResult<ConsumptionProposal>> {
    const failure = this.injected('rejectProposal');
    if (failure !== undefined) {
      return failure;
    }
    const found = this.proposals.find((p) => p.id === proposalId);
    if (found === undefined) {
      return { ok: false, status: 404, title: 'Consumption proposal not found.' };
    }
    if (found.status === 'confirmed') {
      return this.decided(found);
    }
    return { ok: true, value: this.store({ ...found, status: 'rejected' }) };
  }

  async getRecipes(): Promise<InventoryResult<Recipe[]>> {
    return this.injected('getRecipes') ?? { ok: true, value: [...this.recipes].sort((a, b) => a.name.localeCompare(b.name)) };
  }

  async getRecipe(recipeId: number): Promise<InventoryResult<Recipe>> {
    const recipe = this.recipes.find((r) => r.id === recipeId);
    return this.injected('getRecipe') ?? (recipe === undefined ? recipeNotFound : { ok: true, value: recipe });
  }

  /** What InventoryService refuses, in its order: the body, the items and units, then what another recipe has. */
  private checkRecipe(recipeId: number | null, { name, servings, lines, product }: RecipeRequest): InventoryFailure | undefined {
    const invalid = (detail: string): InventoryFailure => ({ ok: false, status: 400, title: 'Invalid recipe.', detail });
    const isQuantity = ({ quantity }: ConsumptionLine): boolean => quantity > 0 && round3(quantity) === quantity;
    if (name.trim() === '' || name.length > 200 || !Number.isInteger(servings) || servings < 1 || lines.length === 0) {
      return invalid('A name, servings of at least 1 and at least one line are required.');
    }
    if (![...lines, ...(product === null ? [] : [product])].every(isQuantity)) {
      return invalid('The quantity must be positive with at most three decimal places.');
    }
    if (product !== null && lines.some((line) => line.itemId === product.itemId)) {
      return invalid(`The recipe makes item ${product.itemId}, so none of its lines can use it.`);
    }
    const refused = this.checkLines(product === null ? lines : [...lines, product]);
    if (refused !== undefined) {
      return refused;
    }
    const others = this.recipes.filter((r) => r.id !== recipeId);
    if (others.some((r) => r.name.toLowerCase() === name.trim().toLowerCase())) {
      return { ok: false, status: 409, title: 'Recipe name already used.', code: 'recipe-name-taken' };
    }
    const maker = product === null ? undefined : others.find((r) => r.product?.itemId === product.itemId);
    return maker === undefined
      ? undefined
      : { ok: false, status: 409, title: 'Another recipe makes this item.', code: 'recipe-product-taken', recipeName: maker.name };
  }

  private storeRecipe(id: number, request: RecipeRequest): Recipe {
    const stored: Recipe = { ...request, id, name: request.name.trim(), lines: this.withNewIds(request.lines) };
    this.recipes = [...this.recipes.filter((r) => r.id !== id), stored];
    return stored;
  }

  async createRecipe(request: RecipeRequest): Promise<InventoryResult<Recipe>> {
    return this.injected('createRecipe') ?? this.checkRecipe(null, request) ?? { ok: true, value: this.storeRecipe(this.nextRecipeId++, request) };
  }

  async replaceRecipe(recipeId: number, request: RecipeRequest): Promise<InventoryResult<Recipe>> {
    const failure = this.injected('replaceRecipe') ?? this.checkRecipe(recipeId, request);
    if (failure !== undefined) {
      return failure;
    }
    return this.recipes.some((r) => r.id === recipeId) ? { ok: true, value: this.storeRecipe(recipeId, request) } : recipeNotFound;
  }

  async deleteRecipe(recipeId: number): Promise<InventoryResult<void>> {
    const failure = this.injected('deleteRecipe');
    if (failure !== undefined) {
      return failure;
    }
    if (!this.recipes.some((r) => r.id === recipeId)) {
      return recipeNotFound;
    }
    this.recipes = this.recipes.filter((r) => r.id !== recipeId);
    return { ok: true, value: undefined };
  }

  async proposeRecipe(recipeId: number, servings: number): Promise<InventoryResult<ConsumptionProposal>> {
    this.proposed.push({ recipeId, servings });
    const failure = this.injected('proposeRecipe');
    if (failure !== undefined) {
      return failure;
    }
    const recipe = this.recipes.find((r) => r.id === recipeId);
    if (recipe === undefined) {
      return { ok: false, status: 404, title: 'Recipe not found.' };
    }
    if (!Number.isInteger(servings) || servings < 1) {
      return { ok: false, status: 400, title: 'Invalid recipe.', detail: 'servings must be at least 1.' };
    }
    if (recipe.lines.length === 0) {
      return { ok: false, status: 409, title: 'Recipe has no lines.', code: 'recipe-empty' };
    }
    const lines = recipe.lines.map((line) => ({ ...line, quantity: round3((line.quantity * servings) / recipe.servings) }));
    const invalid = this.checkLines(lines);
    if (invalid !== undefined) {
      return invalid;
    }
    const created: ConsumptionProposal = {
      id: this.nextProposalId++,
      kind: 'recipe',
      note: `${recipe.name} for ${servings} ${servings === 1 ? 'serving' : 'servings'}`,
      status: 'proposed',
      createdAt: new Date().toISOString(),
      lines: this.withNewIds(lines),
    };
    this.proposals = [...this.proposals, created];
    return { ok: true, value: created };
  }

  private inBase({ itemId, quantity, unit }: ConsumptionLine): number {
    return toBase(quantity, unit as Unit, this.items.find((x) => x.id === itemId)!.baseUnit);
  }

  private short(shortfalls: Shortfall[]): InventoryFailure {
    return { ok: false, status: 409, title: 'Not enough stock.', code: 'insufficient-stock', shortfalls };
  }

  /** Takes every line from stock, or nothing; a short line leaves what is there to the lines after it. */
  private take(lines: readonly ConsumptionLine[]): InventoryFailure | undefined {
    const running = new Map(this.items.map((x) => [x.id, x.amount]));
    const shortfalls: Shortfall[] = [];
    for (const line of lines) {
      const available = running.get(line.itemId) ?? 0;
      const required = this.inBase(line);
      if (available < required) {
        shortfalls.push({ itemId: line.itemId, baseUnit: this.items.find((x) => x.id === line.itemId)!.baseUnit, available, required });
      } else {
        running.set(line.itemId, round3(available - required));
      }
    }
    if (shortfalls.length > 0) {
      return this.short(shortfalls);
    }
    this.items = this.items.map((x) => moved(x, round3((running.get(x.id) ?? x.amount) - x.amount)));
    return undefined;
  }

  private addStock(itemId: number, amount: number, expiresAt: string | null = null): void {
    this.items = this.items.map((x) => (x.id === itemId ? moved(x, amount, expiresAt) : x));
  }

  /** What an earlier call with the key recorded: its ID, a conflict, or nothing. */
  private earlier(key: string, request: SaleRequest | BatchRequest): number | InventoryFailure | undefined {
    const found = this.recordKeys.get(key);
    return found === undefined || found.body === JSON.stringify(request)
      ? found?.id
      : { ok: false, status: 409, title: 'Idempotency key already used.', code: 'idempotency-key-conflict' };
  }

  private newRecord(key: string, request: SaleRequest | BatchRequest) {
    const id = this.nextRecordId++;
    this.recordKeys.set(key, { body: JSON.stringify(request), id });
    return { id, createdAt: new Date().toISOString(), memberId: null, undoneAt: null, undoneByMemberId: null };
  }

  private answer<T>(method: Method, value: T): InventoryResult<T> {
    return this.loseNext.delete(method) ? { ok: false, status: 0 } : { ok: true, value };
  }

  async getSales(): Promise<InventoryResult<Sale[]>> {
    return this.injected('getSales') ?? { ok: true, value: this.sales };
  }

  async createSale(request: SaleRequest, idempotencyKey: string): Promise<InventoryResult<Sale>> {
    this.sold.push({ request, idempotencyKey });
    const before = this.earlier(idempotencyKey, request);
    const failure = this.injected('createSale') ?? (typeof before === 'object' ? before : undefined);
    if (failure !== undefined) {
      return failure;
    }
    if (before !== undefined) {
      return this.answer('createSale', this.sales.find((x) => x.id === before)!);
    }
    const refused = this.checkLines(request.items);
    if (refused !== undefined) {
      return refused;
    }
    const planned: { item: ConsumptionLine; recipe: Recipe | undefined; lines: readonly ConsumptionLine[] }[] = [];
    for (const item of request.items) {
      const recipe = this.recipes.find(({ product }) => product?.itemId === item.itemId && product.mode === 'toOrder');
      if (recipe?.lines.length === 0) {
        return { ok: false, status: 409, title: 'Recipe has no lines.', detail: `Recipe ${recipe.id} has no lines.`, code: 'recipe-empty' };
      }
      const times = recipe?.product == null ? 1 : this.inBase(item) / this.inBase(recipe.product);
      planned.push({ item, recipe, lines: recipe?.lines.map((x) => ({ ...x, quantity: round3(x.quantity * times) })) ?? [item] });
    }
    if (!request.recordShort) {
      const short = this.take(planned.flatMap(({ lines }) => lines));
      if (short !== undefined) {
        return short;
      }
    }
    const missing = new Map<number, ConsumptionLine>();
    const items = planned.map(({ item, recipe, lines }) => ({
      ...{ itemId: item.itemId, quantity: item.quantity, unit: item.unit, recipeId: recipe?.id ?? null },
      name: this.items.find((x) => x.id === item.itemId)!.name,
      lines: lines.map(({ itemId, quantity, unit }) => {
        const { amount, baseUnit } = this.items.find((x) => x.id === itemId)!;
        const needed = this.inBase({ itemId, quantity, unit });
        const taken = request.recordShort ? Math.min(amount, needed) : needed;
        if (request.recordShort) {
          this.addStock(itemId, -taken);
        }
        if (taken < needed) {
          missing.set(itemId, { itemId, unit: baseUnit, quantity: round3((missing.get(itemId)?.quantity ?? 0) + needed - taken) });
        }
        return { itemId, quantity, unit, baseUnit, taken, missing: round3(needed - taken) };
      }),
    }));
    const sale: Sale = { ...this.newRecord(idempotencyKey, request), items, missing: [...missing.values()] };
    this.sales = [sale, ...this.sales];
    return this.answer('createSale', sale);
  }

  async undoSale(saleId: number): Promise<InventoryResult<Sale>> {
    const failure = this.injected('undoSale');
    const found = this.sales.find((x) => x.id === saleId);
    if (failure !== undefined || found === undefined) {
      return failure ?? { ok: false, status: 404, title: 'Sale not found.' };
    }
    if (found.undoneAt !== null) {
      return { ok: true, value: found };
    }
    found.items.flatMap(({ lines }) => lines).forEach(({ itemId, taken }) => this.addStock(itemId, taken));
    const undone = { ...found, undoneAt: new Date().toISOString() };
    this.sales = this.sales.map((x) => (x === found ? undone : x));
    return this.answer('undoSale', undone);
  }

  async getBatches(): Promise<InventoryResult<Batch[]>> {
    return this.injected('getBatches') ?? { ok: true, value: this.batches };
  }

  async createBatch(request: BatchRequest, idempotencyKey: string): Promise<InventoryResult<Batch>> {
    this.made.push({ request, idempotencyKey });
    const before = this.earlier(idempotencyKey, request);
    const failure = this.injected('createBatch') ?? (typeof before === 'object' ? before : undefined);
    if (failure !== undefined) {
      return failure;
    }
    if (before !== undefined) {
      return this.answer('createBatch', this.batches.find((x) => x.id === before)!);
    }
    const { recipeId, good, failed, expiresOn } = request;
    const recipe = this.recipes.find((x) => x.id === recipeId);
    if (recipe === undefined || good + failed <= 0) {
      return { ok: false, status: 400, title: 'Invalid batch.', detail: 'No such recipe, or nothing made.' };
    }
    const { product } = recipe;
    if (product?.mode !== 'forStock') {
      return { ok: false, status: 409, title: 'Recipe does not make an item for stock.', code: 'recipe-not-for-stock' };
    }
    if (recipe.lines.length === 0) {
      return { ok: false, status: 409, title: 'Recipe has no lines.', code: 'recipe-empty' };
    }
    const lines = (request.lines ?? recipe.lines.map((x) => ({ ...x, quantity: round3((x.quantity * (good + failed)) / product.quantity) }))).map(
      ({ itemId, quantity, unit }) => ({ itemId, quantity, unit }),
    );
    const refused = this.checkLines(lines) ?? this.take(lines);
    if (refused !== undefined) {
      return refused;
    }
    this.addStock(product.itemId, this.inBase({ ...product, quantity: good }), expiresOn);
    const cost = this.receipts === undefined ? undefined : batchCostOf(recipe, lines, good, failed, this.priced());
    const batch: Batch = {
      ...this.newRecord(idempotencyKey, request),
      ...{ recipeName: recipe.name, itemId: product.itemId, good, failed, unit: product.unit, expiresOn, lines },
      ...(cost !== undefined && { cost }),
    };
    this.batches = [batch, ...this.batches];
    return this.answer('createBatch', batch);
  }

  async undoBatch(batchId: number): Promise<InventoryResult<Batch>> {
    const failure = this.injected('undoBatch');
    const found = this.batches.find((x) => x.id === batchId);
    if (failure !== undefined || found === undefined) {
      return failure ?? { ok: false, status: 404, title: 'Batch not found.' };
    }
    if (found.undoneAt !== null) {
      return { ok: true, value: found };
    }
    if (!this.items.some((x) => x.id === found.itemId)) {
      return { ok: false, status: 409, title: 'The item this batch made was deleted.', code: 'batch-product-deleted' };
    }
    const refused = this.take([{ itemId: found.itemId, quantity: found.good, unit: found.unit }]);
    if (refused !== undefined) {
      return refused;
    }
    found.lines.filter(({ itemId }) => this.items.some((x) => x.id === itemId)).forEach((line) => this.addStock(line.itemId, this.inBase(line)));
    const undone = { ...found, undoneAt: new Date().toISOString() };
    this.batches = this.batches.map((x) => (x === found ? undone : x));
    return this.answer('undoBatch', undone);
  }

  private storeSuggestion(updated: ReorderSuggestion): ReorderSuggestion {
    this.suggestions = this.suggestions.map((x) => (x.id === updated.id ? updated : x));
    return updated;
  }

  private suggestionConflict(found: ReorderSuggestion, detail: string): InventoryFailure {
    return {
      ok: false,
      status: 409,
      title: found.isOpen || found.status !== 'suggested' ? `Reorder suggestion is ${found.status}.` : 'Reorder suggestion is closed.',
      detail,
      suggestionStatus: found.status,
      isOpen: found.isOpen,
    };
  }

  /** INV-051: open one suggestion when the item is at or below its threshold, close it when back above or off. */
  private evaluate(item: StockItem): void {
    const open = this.suggestions.find((x) => x.itemId === item.id && x.isOpen);
    const low = item.reorderMode !== 'off' && item.reorderThreshold !== null && item.amount <= item.reorderThreshold;
    if (open !== undefined && !low) {
      this.storeSuggestion({ ...open, isOpen: false });
    } else if (open === undefined && low) {
      const created = suggestion(this.nextSuggestionId++, item, {
        status: item.reorderMode === 'auto' ? 'queued' : 'suggested',
        createdAt: new Date().toISOString(),
      });
      this.suggestions = [...this.suggestions, created];
    }
  }

  async getReorderSuggestions(): Promise<InventoryResult<ReorderSuggestion[]>> {
    return this.injected('getReorderSuggestions') ?? { ok: true, value: this.suggestions.filter((x) => x.isOpen) };
  }

  async acceptReorderSuggestion(suggestionId: number): Promise<InventoryResult<ReorderSuggestion>> {
    const failure = this.injected('acceptReorderSuggestion');
    if (failure !== undefined) {
      return failure;
    }
    let found = this.suggestions.find((x) => x.id === suggestionId);
    if (found === undefined) {
      return { ok: false, status: 404, title: 'Reorder suggestion not found.' };
    }
    if (found.status === 'pushed') {
      return { ok: true, value: found };
    }
    if (found.status === 'dismissed') {
      return this.suggestionConflict(found, `Reorder suggestion ${suggestionId} is dismissed.`);
    }
    if (!found.isOpen) {
      return this.suggestionConflict(found, `Reorder suggestion ${suggestionId} is closed: the item's stock went back above its threshold before it was put on the list.`);
    }
    found = this.storeSuggestion({ ...found, status: 'queued' });
    if (this.pushToList === undefined) {
      return { ok: true, value: found };
    }
    const outcome = await this.pushToList(found);
    if (outcome !== 'added') {
      return { ok: true, value: this.storeSuggestion({ ...found, pushAttempts: found.pushAttempts + 1, lastPushError: outcome }) };
    }
    if (!this.pushedToList.includes(found.id)) {
      this.pushedToList.push(found.id);
    }
    return {
      ok: true,
      value: this.storeSuggestion({ ...found, status: 'pushed', pushAttempts: found.pushAttempts + 1, lastPushError: null }),
    };
  }

  async dismissReorderSuggestion(suggestionId: number): Promise<InventoryResult<ReorderSuggestion>> {
    const failure = this.injected('dismissReorderSuggestion');
    if (failure !== undefined) {
      return failure;
    }
    const found = this.suggestions.find((x) => x.id === suggestionId);
    if (found === undefined) {
      return { ok: false, status: 404, title: 'Reorder suggestion not found.' };
    }
    if (found.status === 'dismissed') {
      return { ok: true, value: found };
    }
    if (found.status === 'pushed') {
      return this.suggestionConflict(found, `Reorder suggestion ${suggestionId} is already on the shopping list.`);
    }
    if (!found.isOpen) {
      return this.suggestionConflict(found, `Reorder suggestion ${suggestionId} is closed: the item's stock went back above its threshold.`);
    }
    return { ok: true, value: this.storeSuggestion({ ...found, status: 'dismissed' }) };
  }

  async updateReorderSettings(itemId: number, settings: ReorderSettings): Promise<InventoryResult<StockItem>> {
    const failure = this.injected('updateReorderSettings');
    if (failure !== undefined) {
      return failure;
    }
    const item = this.items.find((x) => x.id === itemId);
    if (item === undefined) {
      return { ok: false, status: 404, title: 'Not Found' };
    }
    const { threshold, mode } = settings;
    if (threshold !== null && (threshold < 0 || Math.round(threshold * 1000) !== threshold * 1000)) {
      return { ok: false, status: 400, detail: 'Reorder threshold must be non-negative with at most three decimal places.' };
    }
    if (mode !== 'off' && threshold === null) {
      return { ok: false, status: 400, detail: `Reorder mode '${mode}' needs a reorder threshold.` };
    }
    const updated: StockItem = { ...item, reorderThreshold: threshold, reorderMode: mode };
    this.items = this.items.map((x) => (x.id === itemId ? updated : x));
    this.reorderUpdates.push({ itemId, settings });
    this.evaluate(updated);
    return { ok: true, value: updated };
  }

  /** An InventoryService without a basket does not have these addresses. */
  private noBasket(method: Method): InventoryFailure | undefined {
    return this.injected(method) ?? (this.basket === undefined ? { ok: false, status: 404 } : undefined);
  }

  async getBasketEnabled(): Promise<InventoryResult<boolean>> {
    return this.noBasket('getBasketEnabled') ?? { ok: true, value: this.basket?.enabled === true };
  }

  async setBasketEnabled(enabled: boolean): Promise<InventoryResult<void>> {
    const failure = this.noBasket('setBasketEnabled');
    if (failure === undefined && this.basket !== undefined) {
      this.basket.enabled = enabled;
    }
    return failure ?? { ok: true, value: undefined };
  }

  async getBasket(weeks: number): Promise<InventoryResult<Basket>> {
    return this.noBasket('getBasket') ?? { ok: true, value: (this.basket as FakeBasket).read(weeks) };
  }

  async setFoodGroup(name: string, group: FoodGroup): Promise<InventoryResult<void>> {
    const failure = this.noBasket('setFoodGroup');
    if (failure === undefined) {
      this.basket?.sort(name, group);
    }
    return failure ?? { ok: true, value: undefined };
  }

  async getTrends(by: PeriodLength, from: string): Promise<InventoryResult<SentTrends>> {
    const failure = this.injected('getTrends');
    return failure ?? (this.trends === undefined ? { ok: false, status: 404 } : { ok: true, value: this.trends.read(by, from) });
  }

  async getItemHistory(itemId: number, by: PeriodLength): Promise<InventoryResult<SentHistory>> {
    const failure = this.injected('getItemHistory');
    if (failure !== undefined || this.trends === undefined) {
      return failure ?? { ok: false, status: 404 };
    }
    return this.items.some((x) => x.id === itemId) ? { ok: true, value: this.trends.history(itemId, by) } : { ok: false, status: 404, title: 'Item not found.' };
  }

  async findReceipts(): Promise<InventoryResult<void>> {
    return this.injected('findReceipts') ?? (this.receipts === undefined ? { ok: false, status: 404 } : { ok: true, value: undefined });
  }

  async getReceipt(receiptId: number): Promise<InventoryResult<SavedReceipt>> {
    const found = this.receipts?.find((x) => x.id === receiptId);
    return this.injected('getReceipt') ?? (found === undefined ? { ok: false, status: 404, title: 'Not Found' } : { ok: true, value: found });
  }

  /** INV-110: the key is looked at first, then the fiscal code; deleting a receipt makes both free again. */
  async createReceipt(request: ReceiptRequest, idempotencyKey: string): Promise<InventoryResult<SavedReceipt>> {
    this.receiptCalls.push({ request, idempotencyKey });
    const failure = this.injected('createReceipt');
    if (failure !== undefined || this.receipts === undefined) {
      return failure ?? { ok: false, status: 404 };
    }
    const body = JSON.stringify(request);
    const earlier = this.receiptKeys.get(idempotencyKey);
    if (earlier !== undefined) {
      return earlier.body === body
        ? this.answer('createReceipt', this.receipts.find((x) => x.id === earlier.id)!)
        : { ok: false, status: 409, title: 'Used before.', code: 'idempotency-key-conflict' };
    }
    const same = this.receipts.find((x) => request.fiscalId !== undefined && x.request.fiscalId === request.fiscalId);
    if (same !== undefined) {
      return { ok: false, status: 409, title: 'This receipt is saved already.', code: 'receipt-exists', receiptId: same.id, savedAt: same.savedAt };
    }
    this.nextReceiptId += 1;
    const saved = { id: this.nextReceiptId, memberId: null, savedAt: new Date().toISOString(), request };
    this.receipts.push(saved);
    this.receiptKeys.set(idempotencyKey, { body, id: saved.id });
    return this.answer('createReceipt', saved);
  }

  async deleteReceipt(receiptId: number): Promise<InventoryResult<void>> {
    const failure = this.injected('deleteReceipt');
    if (failure !== undefined) {
      return failure;
    }
    if (this.receipts?.some((x) => x.id === receiptId) !== true) {
      return { ok: false, status: 404, title: 'Not Found' };
    }
    this.receipts = this.receipts.filter((x) => x.id !== receiptId);
    [...this.receiptKeys].filter(([, { id }]) => id === receiptId).forEach(([key]) => this.receiptKeys.delete(key));
    return this.answer('deleteReceipt', undefined);
  }

  /** Refuses what the test wants refused; else fakeDay.ts makes the answer. */
  async getToday(): Promise<InventoryResult<null>> {
    return this.injected('getToday') ?? { ok: true, value: null };
  }

  async getFile(kind: string, query: Readonly<Record<string, string>>): Promise<InventoryResult<string>> {
    this.files.push({ kind, query });
    return this.injected('getFile') ?? { ok: true, value: `\uFEFF${kind}\r\n` };
  }

  /** All of its calls are here. */
  insights<Api extends object = InsightsApi>(): Api {
    return this as unknown as Api;
  }

  /** An InventoryService without receipts does not have these addresses. */
  private noReceipts(method: Method): InventoryFailure | undefined {
    return this.injected(method) ?? (this.receipts === undefined ? { ok: false, status: 404 } : undefined);
  }

  async getSpending(by: PeriodLength, from: string): Promise<InventoryResult<SentSpending>> {
    this.spendingAsked.push({ by, from });
    return this.noReceipts('getSpending') ?? { ok: true, value: spendingOf(this.receipts ?? [], by, from, this.spending) };
  }

  async getReceipts(page: number): Promise<InventoryResult<ReceiptPage>> {
    const all = newestFirst(this.receipts ?? []).map(asReceipt);
    return this.noReceipts('getReceipts') ?? { ok: true, value: { receipts: all.slice((page - 1) * receiptsPerPage, page * receiptsPerPage), count: all.length } };
  }

  async readReceipt(receiptId: number): Promise<InventoryResult<Receipt>> {
    const found = this.receipts?.find((x) => x.id === receiptId);
    return this.noReceipts('readReceipt') ?? (found === undefined ? { ok: false, status: 404, title: 'Not Found' } : { ok: true, value: asReceipt(found) });
  }

  async changeReceipt(receiptId: number, change: ReceiptChange): Promise<InventoryResult<Receipt>> {
    this.receiptChanges.push({ receiptId, change });
    const failure = this.noReceipts('changeReceipt');
    const found = this.receipts?.find((x) => x.id === receiptId);
    if (failure !== undefined || found === undefined) {
      return failure ?? { ok: false, status: 404, title: 'Not Found' };
    }
    if (change.lines?.some(({ itemId }) => itemId !== undefined && !this.items.some((x) => x.id === itemId))) {
      return { ok: false, status: 400, title: 'Item not found.' };
    }
    const next = changed(found, change);
    this.receipts = this.receipts?.map((x) => (x === found ? next : x));
    return this.answer('changeReceipt', asReceipt(next));
  }

  pricesOf(item: StockItem): ItemPrice[] {
    return pricesOf(item, this.receipts ?? [], this.entered.get(item.id), this.packSizes.get(item.id) ?? []);
  }

  private priced(): Priced {
    return { items: this.items, recipes: this.recipes, pricesOf: (item) => this.pricesOf(item), sizesOf: (id) => this.packSizes.get(id) ?? [] };
  }

  async getRecipeCost(recipeId: number): Promise<InventoryResult<RecipeCost>> {
    const recipe = this.recipes.find((x) => x.id === recipeId);
    const failure = this.noReceipts('getRecipeCost');
    if (failure !== undefined || recipe === undefined) {
      return failure ?? recipeNotFound;
    }
    return recipe.lines.length === 0
      ? { ok: false, status: 409, title: 'Recipe has no lines.', code: 'recipe-empty' }
      : { ok: true, value: recipeCostOf(recipe, this.priced()) };
  }

  async setOtherCost(recipeId: number, otherCost: number | null): Promise<InventoryResult<Recipe>> {
    const recipe = this.recipes.find((x) => x.id === recipeId);
    const failure = this.injected('setOtherCost');
    if (failure !== undefined || recipe === undefined) {
      return failure ?? recipeNotFound;
    }
    const updated: Recipe = { ...recipe, otherCost: otherCost ?? undefined };
    this.recipes = this.recipes.map((x) => (x === recipe ? updated : x));
    return this.answer('setOtherCost', updated);
  }

  async setSellingPrice(itemId: number, sellingPrice: number | null): Promise<InventoryResult<StockItem>> {
    const item = this.items.find((x) => x.id === itemId);
    const failure = this.injected('setSellingPrice');
    if (failure !== undefined || item === undefined) {
      return failure ?? { ok: false, status: 404, title: 'Item not found.' };
    }
    const updated: StockItem = { ...item, sellingPrice: sellingPrice ?? undefined };
    this.items = this.items.map((x) => (x === item ? updated : x));
    return this.answer('setSellingPrice', updated);
  }

  async getPrices(itemId: number): Promise<InventoryResult<readonly ItemPrice[]>> {
    const item = this.items.find((x) => x.id === itemId);
    return this.noReceipts('getPrices') ?? (item === undefined ? { ok: false, status: 404, title: 'Item not found.' } : { ok: true, value: this.pricesOf(item) });
  }

  async enterPurchase(itemId: number, purchase: EnteredPurchase): Promise<InventoryResult<readonly ItemPrice[]>> {
    const item = this.items.find((x) => x.id === itemId);
    const failure = this.noReceipts('enterPurchase');
    if (failure !== undefined || item === undefined) {
      return failure ?? { ok: false, status: 404, title: 'Item not found.' };
    }
    if (!item.allowedUnits.includes(purchase.unit)) {
      return { ok: false, status: 422, title: 'Unit not allowed for this item.', unit: purchase.unit, allowedUnits: item.allowedUnits };
    }
    this.entered.set(itemId, purchase);
    return this.answer('enterPurchase', this.pricesOf(item));
  }

  async setPackSize(itemId: number, size: UnitConversion): Promise<InventoryResult<StockItem>> {
    const item = this.items.find((x) => x.id === itemId);
    const failure = this.injected('setPackSize');
    if (failure !== undefined || item === undefined) {
      return failure ?? { ok: false, status: 404, title: 'Item not found.' };
    }
    const kind = sameKind(size.unit);
    this.packSizes.set(itemId, [...(this.packSizes.get(itemId) ?? []).filter(({ unit }) => !kind.includes(unit)), size]);
    const updated: StockItem = { ...item, allowedUnits: [...item.allowedUnits.filter((unit) => !kind.includes(unit)), ...kind] };
    this.items = this.items.map((x) => (x === item ? updated : x));
    return this.answer('setPackSize', updated);
  }
}
