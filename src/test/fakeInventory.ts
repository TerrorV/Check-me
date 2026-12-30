// In-memory InventoryService for component tests: the intake rules of INV-033, the movement rules of
// INV-022/INV-023 (sign per reason, unit check with 422, no negative stock, idempotency keys) and the consumption and
// recipe rules of INV-041/INV-042/INV-103 (a name once, an item made by one recipe and never from itself, edit only while proposed, confirm all lines or none with every shortfall listed,
// confirm twice writes once, recipes scaled to the servings asked for) and the reorder rules of INV-050..052 (threshold
// and mode with their 400s, one open suggestion per low item, accept pushes once with a fixed list item id, a failed
// push stays queued, dismiss only before the push, a closed suggestion refuses both) that the screens rely on.
import type {
  AssignIntakeRequest,
  CandidateAnswer,
  Capabilities,
  ConsumptionLine,
  ConsumptionProposal,
  ConsumptionStatus,
  IntakeEntry,
  InventoryApi,
  InventoryFailure,
  InventoryResult,
  MatchAnswer,
  MovementRequest,
  Product,
  ProposalLine,
  RecognitionAdmin,
  RecognitionMode,
  Recognition,
  RecognizedItem,
  Recipe,
  RecipeRequest,
  ReorderSettings,
  ReorderSuggestion,
  Shortfall,
  StockItem,
  StockLocation,
  StockMovement,
} from '../inventory/client';
import type { Unit } from '../store/types';
import type { FakeRecognitionService } from './fakeRecognition';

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

const recipeNotFound: InventoryFailure = { ok: false, status: 404, title: 'Recipe not found.' };

type Method = keyof InventoryApi;

export class FakeInventoryApi implements InventoryApi {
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
  readonly recognitions: { photo: Blob; mode: RecognitionMode; candidates: readonly string[]; language: string; signal?: AbortSignal }[] = [];
  /** What each rememberAnswers call brought, answered or not. */
  readonly remembered: (readonly MatchAnswer[])[] = [];
  locations: StockLocation[];
  readonly assigned: { entryId: number; request: AssignIntakeRequest }[] = [];
  readonly dismissed: number[] = [];
  movements: StockMovement[];
  /** Every recordMovement call with its key, accepted or not. */
  readonly recorded: { itemId: number; request: MovementRequest; idempotencyKey: string }[] = [];
  private readonly byKey = new Map<string, { itemId: number; body: string; movement: StockMovement }>();
  private nextMovementId = 5000;
  readonly calls: Method[] = [];
  /** The next call of a method answers this failure instead. */
  readonly failNext = new Map<Method, InventoryFailure>();
  private nextItemId = 1000;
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

  constructor(
    init: {
      entries?: IntakeEntry[];
      items?: StockItem[];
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
      pushToList?: ShoppingListPush;
    } = {},
  ) {
    this.entries = init.entries ?? [];
    this.items = init.items ?? [];
    this.barcodes = init.barcodes ?? {};
    this.capabilities = { productLookup: false, recognition: false, modes: [], allowance: null, ...init.capabilities };
    this.products = init.products ?? {};
    this.recognition = init.recognition;
    this.inPhoto = init.inPhoto ?? [];
    this.locations = init.locations ?? [];
    this.movements = init.movements ?? [];
    this.proposals = init.proposals ?? [];
    this.recipes = init.recipes ?? [];
    this.suggestions = init.suggestions ?? [];
    this.pushToList = init.pushToList;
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

  async createItem(name: string, baseUnit: Unit): Promise<InventoryResult<StockItem>> {
    const failure = this.injected('createItem');
    if (failure !== undefined) {
      return failure;
    }
    const created = stockItem(this.nextItemId++, name.trim(), { baseUnit });
    this.items = [...this.items, created];
    return { ok: true, value: created };
  }

  async getItemByBarcode(barcode: string): Promise<InventoryResult<StockItem>> {
    const item = this.items.find((x) => x.id === this.barcodes[barcode]);
    return (
      this.injected('getItemByBarcode') ??
      (item === undefined ? { ok: false, status: 404, title: 'Barcode not found.' } : { ok: true, value: item })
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
  ): Promise<InventoryResult<Recognition>> {
    this.recognitions.push({ photo, mode, candidates, language, signal });
    const value =
      mode === 'shelf' ? { items: [], answers: this.foundOnShelf(candidates) } : { items: [...this.inPhoto], answers: this.answersFor(candidates) };
    return this.injected('recognize') ?? { ok: true, value };
  }

  async rememberAnswers(answers: readonly MatchAnswer[]): Promise<InventoryResult<void>> {
    this.remembered.push(answers);
    return this.injected('rememberAnswers') ?? { ok: true, value: undefined };
  }

  private foundOnShelf(candidates: readonly string[]): CandidateAnswer[] {
    return candidates.flatMap((name, index) => (name in this.onShelf ? [{ index, item: null, ...this.onShelf[name] }] : []));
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
      const baseUnit = request.newItem.baseUnit as Unit;
      item = stockItem(this.nextItemId++, request.newItem.name.trim(), { baseUnit });
    }
    if (item === undefined) {
      return { ok: false, status: 400, title: 'Item not found.' };
    }
    if (!item.allowedUnits.includes(request.unit as Unit)) {
      return { ok: false, status: 422, title: 'Unit not allowed for this item.', allowedUnits: item.allowedUnits };
    }
    const added = this.locations.filter((l) => request.locationIds.includes(l.id) && !item.locations.some((x) => x.id === l.id));
    const updated: StockItem = {
      ...item,
      amount: item.amount + toBase(request.quantity, request.unit as Unit, item.baseUnit),
      locations: [...item.locations, ...added],
    };
    this.items = [...this.items.filter((x) => x.id !== updated.id), updated];
    this.entries = this.entries.filter((e) => e.id !== entryId);
    this.assigned.push({ entryId, request });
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
        ? { ok: true, value: earlier.movement }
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
    };
    this.items = this.items.map((x) => (x.id === itemId ? { ...x, amount: amountAfter } : x));
    this.movements = [...this.movements, movement];
    this.byKey.set(idempotencyKey, { itemId, body, movement });
    return { ok: true, value: movement };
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
    this.items = this.items.map((x) => ({ ...x, amount: after.get(x.id) ?? x.amount }));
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
}
