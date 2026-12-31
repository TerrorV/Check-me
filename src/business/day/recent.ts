// Who sold and made what in the last days, for “Team”: from the sales and the batches, which say who recorded them.
import type { Batch, Sale } from '../../inventory/client';
import type { StockRecord } from '../../inventory/recordFormat';

const span = 7 * 24 * 60 * 60 * 1000;

export interface PersonsWork {
  /** The account; null when the records do not say. */
  readonly memberId: string | null;
  /** What was undone does not count. */
  readonly sales: number;
  readonly batches: number;
  /** The newest first, those that were undone among them. */
  readonly records: readonly StockRecord[];
}

const recordOf = (record: StockRecord): Sale | Batch => (record.kind === 'sale' ? record.sale : record.batch);

export const isUndone = (record: StockRecord): boolean => recordOf(record).undoneAt !== null;
export const madeAt = (record: StockRecord): string => recordOf(record).createdAt;
export const keyOf = (record: StockRecord): string => `${record.kind} ${recordOf(record).id}`;

/** Whoever did something last comes first. */
export function recentWork(sales: readonly Sale[], batches: readonly Batch[], now: number): readonly PersonsWork[] {
  const records: StockRecord[] = [...sales.map((sale) => ({ kind: 'sale' as const, sale })), ...batches.map((batch) => ({ kind: 'batch' as const, batch }))]
    .filter((record) => now - Date.parse(madeAt(record)) < span)
    .sort((a, b) => Date.parse(madeAt(b)) - Date.parse(madeAt(a)));
  const people = new Map<string | null, StockRecord[]>();
  for (const record of records) {
    const { memberId } = recordOf(record);
    people.set(memberId, [...(people.get(memberId) ?? []), record]);
  }
  return [...people].map(([memberId, theirs]) => {
    const counted = theirs.filter((record) => !isUndone(record));
    const count = (kind: StockRecord['kind']): number => counted.filter((record) => record.kind === kind).length;
    return { memberId, sales: count('sale'), batches: count('batch'), records: theirs };
  });
}
