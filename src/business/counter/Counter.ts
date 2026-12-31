// The counter of a business on this device: its products as last read, the order that is being put together, and what became
// of the last sales. It outlives the page Sell, so that an order is still there after a look at another place.
import type { ConsumptionLine, InventoryApi, InventoryFailure, Sale, StockItem } from '../../inventory/client';
import { leftAfter } from '../../inventory/material';
import { stepOf, usualUnit } from '../../inventory/saleUnit';
import { inBaseUnit, round3, shortagesOf, takenBy, type Shortage } from '../../inventory/shortage';
import { readCount } from '../../inventory/typedQuantity';
import { sameBarcode } from '../../scan/barcode';
import { newId } from '../../store/newId';
import type { Unit } from '../../store/types';
import type { SaleOutcome, SalesOutbox } from './SalesOutbox';
import type { SoldLine, WaitingSale } from './salesDb';
import { readStock, readTileOrder, withoutPrices, writeStock, writeTileOrder, type KnownStock } from './deviceStock';
import { countedWith, soldLately } from './tiles';

/** How much of one product is in the order, as typed. */
export interface Pick {
  readonly itemId: number;
  /** As it was when it was picked: the products may be read again without it. */
  readonly name: string;
  readonly quantity: string;
  readonly unit: Unit;
}

/** A sale that was not recorded and needs a word of whoever sold it. */
export interface HeldSale {
  readonly id: string;
  readonly items: readonly SoldLine[];
  /** What the stock has not enough of; empty when something else was wrong. */
  readonly shortages: readonly Shortage[];
  readonly failure: InventoryFailure | null;
  /** What is no longer in the stock at all. */
  readonly gone: readonly string[];
}

/** The last sale. `sending`: not known yet. `waiting`: it waits on this device. */
export interface LastSale {
  readonly id: string;
  readonly state: 'sending' | 'waiting' | 'sent' | 'undone';
  readonly items: readonly SoldLine[];
  readonly sale?: Sale;
}

export interface CounterState {
  /** Null while nothing was ever read. */
  readonly stock: KnownStock | null;
  readonly isLoading: boolean;
  /** Why the products could not be read just now. */
  readonly failure: InventoryFailure | null;
  /** Stays the same while the page is open, so that no tile moves away under a finger. */
  readonly sold: Readonly<Record<string, number>>;
  readonly tileOrder: readonly number[] | null;
  readonly order: readonly Pick[];
  readonly held: readonly HeldSale[];
  readonly last: LastSale | null;
  /** Why the last sale was not undone. */
  readonly undoFailure: InventoryFailure | null;
  readonly isUndoing: boolean;
  /** Sent later, when nobody could be asked any more, and the stock did not cover them. */
  readonly late: readonly Sale[];
}

export interface CounterOptions {
  readonly api: InventoryApi;
  readonly outbox: SalesOutbox;
  readonly accountId: string;
  readonly businessId: string;
  readonly seesPrices: () => boolean;
  /** How long after a sale the stock is read again: once for several in a row. */
  readonly rereadAfterMs?: number;
}

/** What is read of a pick; null for a quantity that is none. */
export function lineOf({ itemId, quantity, unit }: Pick): ConsumptionLine | null {
  const count = readCount(quantity);
  return typeof count === 'number' ? { itemId, unit, quantity: count } : null;
}

/** What is sold with this order, under the names of now: nothing of which there is none, or of which the quantity is no number. */
export function soldLines(order: readonly Pick[], items: readonly StockItem[]): SoldLine[] {
  return order.flatMap((pick) => {
    const line = lineOf(pick);
    return line === null || line.quantity === 0 ? [] : [{ ...line, name: nameOf(pick, items) }];
  });
}

export const nameOf = (pick: Pick, items: readonly StockItem[]): string => items.find(({ id }) => id === pick.itemId)?.name ?? pick.name;

/** Both amounts as one: in their unit, else in the base unit of the item. Null when that cannot be said. */
function together(line: SoldLine, pick: Pick, item: StockItem | undefined): Pick | null {
  const typed = lineOf(pick);
  if (typed === null) {
    return null;
  }
  const unit = typed.quantity === 0 || typed.unit === line.unit ? line.unit : (item?.baseUnit ?? line.unit);
  const measure = { baseUnit: unit as Unit, conversions: item?.conversions };
  const amounts = [line, typed].map((x) => (x.quantity === 0 || x.unit === unit ? x.quantity : inBaseUnit(x, measure)));
  const sum = amounts.reduce((a, b) => (a === null || b === null ? null : a + b), 0);
  return sum === null ? null : { itemId: line.itemId, name: line.name, unit: unit as Unit, quantity: String(round3(sum)) };
}

export class Counter {
  private readonly options: CounterOptions;
  private readonly listeners = new Set<() => void>();
  private state: CounterState;
  /** Goes up with what this device did to the stock: what was read before that is out of date. */
  private version = 0;
  private reading: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopListening: (() => void) | null = null;

  constructor(options: CounterOptions) {
    this.options = options;
    const kept = readStock(options.accountId, options.businessId);
    const stock = kept === null || options.seesPrices() ? kept : withoutPrices(kept);
    this.state = {
      ...{ stock, isLoading: false, failure: null, sold: stock?.sold ?? {}, tileOrder: readTileOrder(options.businessId) },
      ...{ order: [], held: [], last: null, undoFailure: null, isUndoing: false, late: [] },
    };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getState = (): CounterState => this.state;

  start(): void {
    if (this.stopListening === null) {
      const stops = [this.options.outbox.onSent(this.onSent), this.options.outbox.subscribe(this.onQueue)];
      this.stopListening = () => stops.forEach((stop) => stop());
    }
  }

  stop(): void {
    this.stopListening?.();
    this.stopListening = null;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** A page that shows the products opens: reads them again, and how often each was sold. */
  open(): void {
    this.publish({ sold: this.state.stock?.sold ?? this.state.sold });
    void this.refresh();
    void this.readSold();
  }

  /** Reads the products and what goes into them. One at a time, and again when something was sold meanwhile. */
  refresh(): Promise<void> {
    this.reading ??= this.read().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  /** What is left of everything once the order and what still waits on this device are taken from it. */
  left(order: readonly Pick[], waiting: readonly WaitingSale[]): readonly StockItem[] {
    const { stock } = this.state;
    if (stock === null) {
      return [];
    }
    const unsent = waiting.filter(({ isUndone, refusal }) => isUndone !== true && refusal === undefined).flatMap(({ items }) => items);
    return leftAfter(stock.items, stock.recipes, [...unsent, ...order.flatMap((pick) => lineOf(pick) ?? [])]);
  }

  /** One more of it. */
  add(item: StockItem): void {
    const pick = this.state.order.find(({ itemId }) => itemId === item.id);
    if (pick === undefined) {
      const unit = usualUnit(item);
      this.publish({ order: [...this.state.order, { itemId: item.id, name: item.name, quantity: String(stepOf(unit)), unit }] });
    } else {
      this.step(pick, 1);
    }
  }

  step(pick: Pick, direction: 1 | -1): void {
    const next = round3((lineOf(pick)?.quantity ?? 0) + direction * stepOf(pick.unit));
    this.edit(pick.itemId, next > 0 ? { ...pick, quantity: String(next) } : null);
  }

  /** Null takes it out of the order. */
  edit(itemId: number, pick: Pick | null): void {
    this.publish({ order: this.state.order.flatMap((x) => (x.itemId === itemId ? (pick ?? []) : x)) });
  }

  clear(): void {
    this.publish({ order: [] });
  }

  /** The product with this barcode: as it was read, else as the server says, and then it is one of the products. Null: there is none. */
  async findByBarcode(barcode: string): Promise<StockItem | null | InventoryFailure> {
    const items = this.state.stock?.items ?? [];
    const known = items.find(({ barcodes = [] }) => barcodes.some((x) => sameBarcode(x, barcode)));
    if (known !== undefined) {
      return known;
    }
    const result = await this.options.api.getItemByBarcode(barcode);
    if (!result.ok) {
      return result.status === 404 && result.code === undefined ? null : result;
    }
    this.put(result.value);
    return result.value;
  }

  /** The server told of these items: they are there at once, and all are read again, as others may have changed with them. */
  put(...told: readonly StockItem[]): void {
    const { stock } = this.state;
    if (stock !== null) {
      const others = told.filter(({ id }) => !stock.items.some((x) => x.id === id));
      this.keep({ ...stock, items: [...stock.items.map((item) => told.find(({ id }) => id === item.id) ?? item), ...others] });
    }
    this.reread();
  }

  /** Something here changed the stock: what is being read just now is out of date. */
  reread(): void {
    this.version += 1;
    void this.refresh();
  }

  /** What is in the order was sold. The next order can begin at once. */
  async sell(): Promise<void> {
    const { order, stock } = this.state;
    const items = soldLines(order, stock?.items ?? []);
    if (items.length > 0) {
      this.publish({ order: [] });
      await this.record(items, false);
    }
  }

  /** It was sold although the stock does not cover it. */
  async sellAnyway({ id, items }: HeldSale): Promise<void> {
    this.release(id);
    await this.record(items, true);
  }

  /**
   * Puts it back into the order, to be changed, and adds it to what is there by now. False, and nothing has changed, when the
   * two cannot be added up, as with a typed amount that is no number: neither is thrown away.
   */
  putBack({ id, items }: HeldSale): boolean {
    const { order, stock } = this.state;
    const mine: Pick[] = [];
    for (const line of items) {
      const { itemId, name, quantity, unit } = line;
      const now = order.find((pick) => pick.itemId === itemId);
      const pick = now === undefined ? { itemId, name, unit: unit as Unit, quantity: String(quantity) } : together(line, now, stock?.items.find((x) => x.id === itemId));
      if (pick === null) {
        return false;
      }
      mine.push(pick);
    }
    this.release(id);
    this.publish({ order: [...mine, ...order.filter((pick) => !mine.some(({ itemId }) => itemId === pick.itemId))] });
    return true;
  }

  async undoLast(): Promise<void> {
    const { last, isUndoing } = this.state;
    if (last === null || last.state === 'undone' || isUndoing) {
      return;
    }
    this.publish({ isUndoing: true, undoFailure: null });
    if (last.sale === undefined && (await this.options.outbox.undo(last.id))) {
      this.setLast(last.id, { state: 'undone' });
      this.publish({ isUndoing: false });
      return;
    }
    // At the server by now, perhaps only just.
    const sale = this.state.last?.id === last.id ? this.state.last.sale : last.sale;
    if (sale !== undefined) {
      const result = await this.options.api.undoSale(sale.id);
      this.version += 1;
      if (result.ok) {
        this.setLast(last.id, { state: 'undone' });
        this.count(sale, -1);
      } else if (this.state.last?.id === last.id) {
        this.publish({ undoFailure: result });
      }
      this.rereadSoon();
    } else if (this.state.last?.id === last.id) {
      this.publish({ undoFailure: { ok: false, status: 404 } }); // another tab sent it: only the list of sales has it
    }
    this.publish({ isUndoing: false });
  }

  /** One of those that wait on this device did not happen after all. */
  async undoWaiting(id: string): Promise<void> {
    if (this.state.last?.id === id) {
      await this.undoLast();
    } else {
      await this.options.outbox.undo(id);
    }
  }

  dismissLast(): void {
    this.publish({ last: null, undoFailure: null });
  }

  dismissLate(): void {
    this.publish({ late: [] });
  }

  /** The owner's order of the tiles on this device; null: the most sold first. */
  setTileOrder(order: readonly number[] | null): void {
    writeTileOrder(this.options.businessId, order);
    this.publish({ tileOrder: order });
  }

  private async record(items: readonly SoldLine[], isShort: boolean): Promise<void> {
    const id = newId();
    this.publish({ last: { id, state: 'sending', items }, undoFailure: null });
    let outcome: SaleOutcome;
    try {
      outcome = await this.options.outbox.record(id, this.options.businessId, items, isShort);
    } catch {
      return; // someone else is signed in by now
    }
    if (outcome.kind === 'waiting' || outcome.kind === 'undone') {
      if (this.state.last?.state === 'sending') {
        this.setLast(id, { state: outcome.kind });
      }
    } else if (outcome.kind === 'sent') {
      this.setLast(id, { state: 'sent', sale: outcome.sale });
    } else {
      await this.hold(id, items, outcome);
    }
  }

  private async hold(id: string, items: readonly SoldLine[], outcome: Extract<SaleOutcome, { readonly kind: 'short' | 'refused' }>): Promise<void> {
    if (this.state.last?.id === id) {
      this.publish({ last: null });
    }
    // It is on screen at once, and says more once the stock is read: the answer names items by their ID, or none.
    const held: HeldSale = { id, items, shortages: [], failure: outcome.kind === 'refused' ? outcome.failure : null, gone: [] };
    const shortagesNow = (): readonly Shortage[] => {
      const { items: now = [], recipes = [] } = this.state.stock ?? {};
      return outcome.kind === 'short' && outcome.shortfalls.length > 0 ? shortagesOf(outcome.shortfalls, takenBy(items, now, recipes), now) : [];
    };
    this.publish({ held: [...this.state.held, { ...held, shortages: shortagesNow() }] });
    this.version += 1;
    await this.refresh();
    const now = this.state.failure === null ? this.state.stock : null;
    const isThere = ({ itemId }: SoldLine): boolean => now === null || now.items.some((x) => x.id === itemId);
    const known: HeldSale = { ...held, shortages: shortagesNow(), items: items.filter(isThere), gone: items.filter((x) => !isThere(x)).map(({ name }) => name) };
    this.publish({ held: this.state.held.map((x) => (x.id === id ? known : x)) });
  }

  private release(id: string): void {
    this.publish({ held: this.state.held.filter((x) => x.id !== id) });
  }

  private setLast(id: string, part: Partial<LastSale>): void {
    const { last } = this.state;
    if (last?.id === id) {
      this.publish({ last: { ...last, ...part } });
    }
  }

  private readonly onSent = (entry: WaitingSale, sale: Sale): void => {
    if (entry.place !== this.options.businessId) {
      return;
    }
    const { stock, last, late } = this.state;
    this.version += 1;
    if (stock !== null) {
      // As the server has it now, until it is read again.
      const lines = sale.items.flatMap((item) => item.lines);
      const items = stock.items.map((item) => {
        const taken = lines.filter(({ itemId }) => itemId === item.id).reduce((sum, line) => sum + (inBaseUnit({ ...line, quantity: line.taken, unit: line.baseUnit }, item) ?? 0), 0);
        return taken === 0 ? item : { ...item, amount: round3(item.amount - taken) };
      });
      this.keep({ ...stock, items });
      this.count(sale, 1);
    }
    if (last?.id === entry.id) {
      this.setLast(entry.id, { state: 'sent', sale });
    } else if (sale.missing.length > 0) {
      this.publish({ late: [...late, sale] });
    }
    this.rereadSoon();
  };

  /** Another tab may have sent the sale that waited. */
  private readonly onQueue = (): void => {
    const { last, isUndoing } = this.state;
    if (last?.state !== 'waiting' || isUndoing) {
      return;
    }
    const entry = this.options.outbox.getState().sales.find(({ id }) => id === last.id);
    if (entry === undefined) {
      this.setLast(last.id, { state: 'sent' });
      this.rereadSoon();
    } else if (entry.refusal !== undefined) {
      this.publish({ last: null }); // it is among those that wait, with the reason
    }
  };

  private rereadSoon(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.refresh();
    }, this.options.rereadAfterMs ?? 1_000);
  }

  private async read(): Promise<void> {
    this.publish({ isLoading: true });
    for (;;) {
      const { version } = this;
      const [items, recipes] = await Promise.all([this.options.api.getItems(), this.options.api.getRecipes()]);
      if (version !== this.version && items.ok && recipes.ok) {
        continue;
      }
      if (items.ok && recipes.ok) {
        this.keep({ items: items.value, recipes: recipes.value, sold: this.state.stock?.sold ?? null, at: new Date().toISOString() });
        this.publish({ isLoading: false, failure: null });
      } else {
        this.publish({ isLoading: false, failure: items.ok ? (recipes as InventoryFailure) : items });
      }
      return;
    }
  }

  private async readSold(): Promise<void> {
    const sales = await this.options.api.getSales();
    if (!sales.ok) {
      return;
    }
    const sold = soldLately(sales.value, Date.now());
    const isFirst = this.state.stock?.sold == null;
    await this.reading;
    if (this.state.stock !== null) {
      this.keep({ ...this.state.stock, sold });
    }
    if (isFirst) {
      this.publish({ sold }); // else from the next time on: see `CounterState.sold`
    }
  }

  /** For the next time the page opens: see `CounterState.sold`. */
  private count(sale: Sale, times: 1 | -1): void {
    const { stock } = this.state;
    if (stock !== null && stock.sold !== null) {
      this.keep({ ...stock, sold: countedWith(stock.sold, sale, times) });
    }
  }

  private keep(stock: KnownStock): void {
    const { accountId, businessId, seesPrices } = this.options;
    const kept = seesPrices() ? stock : withoutPrices(stock);
    writeStock(accountId, businessId, kept);
    this.publish({ stock: kept });
  }

  private publish(part: Partial<CounterState>): void {
    this.state = { ...this.state, ...part };
    this.listeners.forEach((listener) => listener());
  }
}
