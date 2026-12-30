import type { InventoryApi, InventoryResult } from './client';
import type { StockRecord } from './recordFormat';

/** Undoes a sale or a batch; again, it changes nothing more. */
export async function undoRecord(api: InventoryApi, record: StockRecord): Promise<InventoryResult<StockRecord>> {
  if (record.kind === 'sale') {
    const result = await api.undoSale(record.sale.id);
    return result.ok ? { ok: true, value: { kind: 'sale', sale: result.value } } : result;
  }
  const result = await api.undoBatch(record.batch.id);
  return result.ok ? { ok: true, value: { kind: 'batch', batch: result.value } } : result;
}
