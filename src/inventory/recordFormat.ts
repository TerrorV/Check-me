// What a sale or a batch was, in the active language (InventoryService PLAN D20).
import type { Texts } from '../i18n/messages';
import type { Batch, ConsumptionLine, InventoryFailure, Sale, StockItem } from './client';
import { describeFailure, type Problem } from './failures';
import { round3 } from './shortage';
import { formatQuantity } from './stockFormat';

/** A sale or a batch, as InventoryService wrote it. */
export type StockRecord = { readonly kind: 'sale'; readonly sale: Sale } | { readonly kind: 'batch'; readonly batch: Batch };

export function itemName(itemId: number, items: readonly StockItem[], { t }: Texts): string {
  return items.find((item) => item.id === itemId)?.name ?? t('inventory.itemNumber', { id: String(itemId) });
}

/** "Flour 500 g, Eggs 2 pcs": what is there twice in the same unit is added up. */
export function describeAmounts(lines: readonly ConsumptionLine[], items: readonly StockItem[], texts: Texts): string {
  const sums = new Map<string, ConsumptionLine>();
  for (const line of lines) {
    const key = `${line.itemId} ${line.unit}`;
    sums.set(key, { ...line, quantity: round3(line.quantity + (sums.get(key)?.quantity ?? 0)) });
  }
  return [...sums.values()].map((line) => `${itemName(line.itemId, items, texts)} ${formatQuantity(line.quantity, line.unit, texts)}`).join(', ');
}

/** "Muffin 3 pcs, Latte 2 pcs", or "Muffin 20 pcs, 2 pcs failed". */
export function describeWhat(record: StockRecord, items: readonly StockItem[], texts: Texts): string {
  if (record.kind === 'sale') {
    return record.sale.items.map(({ name, quantity, unit }) => `${name} ${formatQuantity(quantity, unit, texts)}`).join(', ');
  }
  const { itemId, recipeName, good, failed, unit } = record.batch;
  // An item that is gone has no name any more; its recipe is mostly called the same.
  const name = items.find((item) => item.id === itemId)?.name ?? recipeName;
  const failures = failed > 0 ? [texts.t('inventory.batch.failedAmount', { amount: formatQuantity(failed, unit, texts) })] : [];
  return [`${name} ${formatQuantity(good, unit, texts)}`, ...failures].join(', ');
}

/** "Sold: Muffin 3 pcs." */
export function describeRecord(record: StockRecord, items: readonly StockItem[], texts: Texts): string {
  return texts.t(record.kind === 'sale' ? 'inventory.sale.done' : 'inventory.batch.done', { items: describeWhat(record, items, texts) });
}

/** What was used up for it, and what was missing: a sentence each. What was sold from stock is not said again. */
export function describeStock(record: StockRecord, items: readonly StockItem[], texts: Texts): string[] {
  const { t } = texts;
  const used =
    record.kind === 'batch'
      ? record.batch.lines
      : record.sale.items
          .filter(({ recipeId }) => recipeId !== null)
          .flatMap(({ lines }) => lines)
          .map((line) => (line.missing > 0 ? { ...line, quantity: line.taken, unit: line.baseUnit } : line))
          .filter(({ quantity }) => quantity > 0);
  const missing = record.kind === 'sale' ? record.sale.missing : [];
  return [
    ...(used.length > 0 ? [t('inventory.record.used', { items: describeAmounts(used, items, texts) })] : []),
    ...(missing.length > 0 ? [t('inventory.record.missing', { items: describeAmounts(missing, items, texts) })] : []),
  ];
}

/** Why a sale or a batch was not undone. */
export function describeUndoFailure(record: StockRecord, failure: InventoryFailure, items: readonly StockItem[], texts: Texts): Problem {
  if (record.kind === 'batch' && failure.status === 409) {
    const name = itemName(record.batch.itemId, items, texts);
    const [short] = failure.shortfalls ?? [];
    if (failure.code === 'insufficient-stock' && short !== undefined) {
      return {
        text: texts.t('inventory.undo.short', {
          count: short.available,
          name: itemName(short.itemId, items, texts),
          available: formatQuantity(short.available, short.baseUnit, texts),
          required: formatQuantity(short.required, short.baseUnit, texts),
        }),
      };
    }
    if (failure.code === 'batch-product-deleted') {
      return { text: texts.t('inventory.undo.productDeleted', { name: items.some((x) => x.id === record.batch.itemId) ? name : record.batch.recipeName }) };
    }
  }
  return describeFailure(failure, texts);
}
