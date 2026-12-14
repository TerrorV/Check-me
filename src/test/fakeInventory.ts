// In-memory InventoryService for component tests: the intake rules of INV-033 and the movement rules of
// INV-022/INV-023 (sign per reason, unit check with 422, no negative stock, idempotency keys) that the screens rely on.
import type {
  AssignIntakeRequest,
  IntakeEntry,
  InventoryApi,
  InventoryFailure,
  InventoryResult,
  MovementRequest,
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

  constructor(
    init: { entries?: IntakeEntry[]; items?: StockItem[]; locations?: StockLocation[]; movements?: StockMovement[] } = {},
  ) {
    this.entries = init.entries ?? [];
    this.items = init.items ?? [];
    this.locations = init.locations ?? [];
    this.movements = init.movements ?? [];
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
}
