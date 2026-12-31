// The call that only the page Today needs (INV-117). InventoryService refuses it to staff: there is money in the answer.
import { inOwnZone, type InventoryCalls, type InventoryResult } from '../../inventory/client';
import { householdCurrency } from '../../inventory/insightsClient';
import type { components } from '../../inventory/schema';
import { dayOf } from '../../receipts/day';
import { madeOf, type Day } from './day';

type Schemas = components['schemas'];

export interface DayApi {
  /** By the calendar of the device. */
  getToday(): Promise<InventoryResult<Day>>;
}

const toDay = ({ day, sold, turnover, turnoverComplete, currency, made, products, lowMaterials }: Schemas['BusinessDay']): Day => ({
  day: day ?? dayOf(new Date()),
  sold: (sold ?? []).map((x) => ({
    ...{ itemId: x.itemId ?? 0, name: x.name ?? '', quantity: x.quantity ?? 0, unit: x.unit ?? '' },
    ...{ turnover: x.turnover ?? null, unpriced: x.quantityWithoutPrice ?? 0 },
  })),
  made: madeOf(
    (made ?? []).map((x) => ({ itemId: x.itemId ?? 0, name: x.itemName ?? x.recipeName ?? '', good: x.good ?? 0, failed: x.failed ?? 0, unit: x.unit ?? '' })),
  ),
  turnover: { amount: turnover ?? 0, isComplete: turnoverComplete !== false, currency: currency ?? householdCurrency },
  runsOut: new Map([...(products ?? []), ...(lowMaterials ?? [])].flatMap(({ itemId, runsOutOn }) => (itemId !== undefined && runsOutOn != null ? [[itemId, runsOutOn] as const] : []))),
});

export function createDayApi({ client, call }: InventoryCalls): DayApi {
  return {
    getToday: () => inOwnZone((zone) => call(() => client.GET('/api/business/today', { params: { query: zone } }), toDay)),
  };
}
