// The trends of InventoryService (INV-107, INV-108) for the component tests: weeks or months up to the current one, of which an
// answer has those from the day asked for on.
import type { PeriodLength } from '../inventory/client';
import type { SentHistory, SentTrends } from '../inventory/insightsClient';

type Lines<Kind extends string> = readonly ({ readonly itemId: number; readonly name: string; readonly unit: string } & Readonly<Partial<Record<Kind, readonly number[]>>>)[];

/** Each list has an amount for each period, oldest first; the last one is the current period. */
export interface Recorded {
  readonly starts: readonly string[];
  readonly purchases?: readonly number[];
  readonly products?: Lines<'sold'>;
  readonly items?: Lines<'cameIn' | 'used' | 'sold' | 'made' | 'failed'>;
  /** By item: its stock at the end of each period, from its first movement on. */
  readonly stock?: Readonly<Record<number, { readonly unit: string; readonly stock: readonly number[]; readonly averageUsePerWeek: number | null }>>;
}

/** The first days of so many periods up to the current one, on the device's calendar. */
export function startsUntilNow(by: PeriodLength, count: number): string[] {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const ago = count - 1 - i;
    const start =
      by === 'month'
        ? Date.UTC(now.getFullYear(), now.getMonth() - ago, 1)
        : Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - 7 * ago);
    return new Date(start).toISOString().slice(0, 10);
  });
}

export class FakeTrends {
  recorded: Readonly<Record<PeriodLength, Recorded>>;
  /** The first day of each question. */
  readonly asked: { readonly by: PeriodLength; readonly from: string }[] = [];

  constructor(recorded: Partial<Record<PeriodLength, Recorded>> = {}) {
    this.recorded = { week: { starts: [] }, month: { starts: [] }, ...recorded };
  }

  read(by: PeriodLength, from: string): SentTrends {
    this.asked.push({ by, from });
    const { starts, purchases = [], products = [], items = [] } = this.recorded[by];
    const skip = starts.filter((start) => start < from).length;
    const kept = (amounts: readonly number[] | undefined): number[] => starts.map((_, i) => amounts?.[i] ?? 0).slice(skip);
    return {
      by,
      periods: starts.map((start, i) => ({ start, purchases: purchases[i] ?? 0 })).slice(skip),
      items: items.map(({ cameIn, used, sold, made, failed, ...item }) => ({
        ...item,
        ...{ cameIn: kept(cameIn), used: kept(used), sold: kept(sold), made: kept(made), failed: kept(failed) },
      })),
      products: products.map(({ sold, ...item }) => ({ ...item, sold: kept(sold) })),
    };
  }

  history(itemId: number, by: PeriodLength): SentHistory {
    const { starts, stock: all = {} } = this.recorded[by];
    const { unit, stock, averageUsePerWeek } = all[itemId] ?? { unit: 'pcs', stock: [], averageUsePerWeek: null };
    return { itemId, unit, by, averageUsePerWeek, periods: stock.map((amount, i) => ({ start: starts[starts.length - stock.length + i], stock: amount })) };
  }
}
