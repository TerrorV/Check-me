// In-memory InventoryService for component tests: the intake rules of INV-033, the movement rules of
// INV-022/INV-023 (sign per reason, unit check with 422, no negative stock, idempotency keys) and the consumption and
// recipe rules of INV-041/INV-042 (edit only while proposed, confirm all lines or none with every shortfall listed,
// confirm twice writes once, recipes scaled to the servings asked for) that the screens rely on.
import type {
  AssignIntakeRequest,
  ConsumptionLine,
  ConsumptionProposal,
  ConsumptionStatus,
  IntakeEntry,
  InventoryApi,
  InventoryFailure,
  InventoryResult,
  MovementRequest,
  ProposalLine,
  Recipe,
  Shortfall,
  StockItem,
  StockLocation,
  StockMovement,
} from '../inventory/client';
import type { Unit } from '../store/types';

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
    ...extra,
  };
}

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

type Method = keyof InventoryApi;

export class FakeInventoryApi implements InventoryApi {
  entries: IntakeEntry[];
  items: StockItem[];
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
  private nextProposalId = 700;
  private nextLineId = 9000;

  constructor(
    init: {
      entries?: IntakeEntry[];
      items?: StockItem[];
      locations?: StockLocation[];
      movements?: StockMovement[];
      proposals?: ConsumptionProposal[];
      recipes?: Recipe[];
    } = {},
  ) {
    this.entries = init.entries ?? [];
    this.items = init.items ?? [];
    this.locations = init.locations ?? [];
    this.movements = init.movements ?? [];
    this.proposals = init.proposals ?? [];
    this.recipes = init.recipes ?? [];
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
    return this.injected('getItems') ?? { ok: true, value: [...this.items] };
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
}
