// In-memory InventoryService for component tests: the intake rules of INV-033 that the screens rely on.
import type {
  AssignIntakeRequest,
  IntakeEntry,
  InventoryApi,
  InventoryFailure,
  InventoryResult,
  StockItem,
  StockLocation,
} from '../inventory/client';
import type { Unit } from '../store/types';

const dimensions: readonly (readonly Unit[])[] = [['pcs'], ['g', 'kg'], ['ml', 'l']];

/** Units of the base unit's dimension (no per-item conversions in the fake). */
export function sameDimension(unit: Unit): readonly Unit[] {
  return dimensions.find((d) => d.includes(unit)) ?? [unit];
}

type Method = keyof InventoryApi;

export class FakeInventoryApi implements InventoryApi {
  entries: IntakeEntry[];
  items: StockItem[];
  locations: StockLocation[];
  readonly assigned: { entryId: number; request: AssignIntakeRequest }[] = [];
  readonly dismissed: number[] = [];
  readonly calls: Method[] = [];
  /** The next call of a method answers this failure instead. */
  readonly failNext = new Map<Method, InventoryFailure>();
  private nextItemId = 1000;

  constructor(init: { entries?: IntakeEntry[]; items?: StockItem[]; locations?: StockLocation[] } = {}) {
    this.entries = init.entries ?? [];
    this.items = init.items ?? [];
    this.locations = init.locations ?? [];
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
      item = { id: this.nextItemId++, name: request.newItem.name.trim(), baseUnit, allowedUnits: sameDimension(baseUnit), locations: [] };
    }
    if (item === undefined) {
      return { ok: false, status: 400, title: 'Item not found.' };
    }
    if (!item.allowedUnits.includes(request.unit as Unit)) {
      return { ok: false, status: 422, title: 'Unit not allowed for this item.', allowedUnits: item.allowedUnits };
    }
    const added = this.locations.filter((l) => request.locationIds.includes(l.id) && !item.locations.some((x) => x.id === l.id));
    const updated: StockItem = { ...item, locations: [...item.locations, ...added] };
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
}
