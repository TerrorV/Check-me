// The calls that only the page Stock needs: places, what everything cost last, and items from a spreadsheet (INV-117).
import { inOwnZone, toStockItem, type InventoryCalls, type InventoryResult, type StockItem, type StockLocation } from '../../inventory/client';
import type { components } from '../../inventory/schema';
import type { Unit } from '../../store/types';
import { parseCsv } from './bringIn/csv';

type Schemas = components['schemas'];
export type ImportField = Schemas['ItemImportField'];
export type ImportReason = Schemas['ItemImportReason'];

/** One item as a spreadsheet has it. What is left out stays as it is. */
export interface ImportRow {
  readonly name: string;
  /** What there is now, not what is added. */
  readonly amount?: number;
  /** Of the amount and the threshold; without one that of the item, or pieces for a new one. */
  readonly unit?: Unit;
  readonly place?: string;
  readonly threshold?: number;
  /** What one piece, kg or l cost to buy. */
  readonly price?: number;
}

export interface ImportValues {
  readonly amount: number;
  readonly unit: string;
  readonly place: string | null;
  readonly threshold: number | null;
  readonly price: number | null;
  readonly priceUnit: string;
}

/** What a row does, or did. */
export interface ImportedRow {
  readonly name: string;
  readonly status: Schemas['ItemImportStatus'];
  readonly changes: readonly ImportField[];
  readonly before: ImportValues | null;
  readonly after: ImportValues | null;
  readonly lowersAmount: boolean;
  /** Its place is a new one. */
  readonly makesPlace: boolean;
  readonly errors: readonly { readonly field: ImportField; readonly reason: ImportReason }[];
}

export interface ImportResult {
  /** False for a dry run, and when a row was wrong or lowered an amount unasked: nothing was written then. */
  readonly applied: boolean;
  /** One for each row that was sent, in their order. */
  readonly rows: readonly ImportedRow[];
}

/** What an item cost last. Items are named as in the file of the stock, which has no IDs. */
export interface StockPrice {
  readonly name: string;
  readonly baseUnit: string;
  /** For one piece, kg or l, rounded to a cent; null when it is not known. */
  readonly price: number | null;
}

/** As many rows as InventoryService takes at once. */
export const maxRows = 2000;

export interface StockApi {
  /** Every item; those with the same name in the order of their IDs. */
  getStockPrices(): Promise<InventoryResult<readonly StockPrice[]>>;
  createPlace(name: string): Promise<InventoryResult<StockLocation>>;
  /** It is kept in these places and in no other. */
  setPlaces(itemId: number, placeIds: readonly number[]): Promise<InventoryResult<StockItem>>;
  /** Without `apply` it only says what the rows would do. With it all of them are written, or none. */
  importItems(rows: readonly ImportRow[], options?: { readonly apply: true; readonly allowLowerAmounts: boolean }): Promise<InventoryResult<ImportResult>>;
}

/** A text that a spreadsheet would run as a formula has an apostrophe before it in the file. */
const withoutGuard = (cell: string): string => cell.replace(/^'(?=[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠])/u, '');

function toStockPrices(file: string): StockPrice[] {
  const [heading, ...lines] = parseCsv(file.replace(/^\uFEFF/, ''), ',');
  const at = (column: string): number => heading?.cells.indexOf(column) ?? -1;
  const [name, unit, price] = [at('name'), at('unit'), at('price')];
  return lines.map(({ cells }) => ({ name: withoutGuard(cells[name] ?? ''), baseUnit: cells[unit] ?? '', price: (cells[price] ?? '') === '' ? null : Number(cells[price]) }));
}

const toValues = (values: Schemas['ItemImportValues'] | null | undefined): ImportValues | null =>
  values == null
    ? null
    : {
        ...{ amount: values.amount ?? 0, unit: values.unit ?? '', place: values.place ?? null, threshold: values.threshold ?? null },
        ...{ price: values.price ?? null, priceUnit: values.priceUnit ?? '' },
      };

const toImportResult = ({ applied, rows }: Schemas['ItemImportResult']): ImportResult => ({
  applied: applied === true,
  rows: (rows ?? []).map((row) => ({
    ...{ name: row.name ?? '', status: row.status ?? 'wrong', changes: row.changes ?? [], before: toValues(row.before), after: toValues(row.after) },
    ...{ lowersAmount: row.lowersAmount === true, makesPlace: row.makesPlace === true },
    errors: (row.errors ?? []).map(({ field, reason }) => ({ field: field ?? 'name', reason: reason ?? 'missing' })),
  })),
});

export function createStockApi({ client, call }: InventoryCalls): StockApi {
  return {
    getStockPrices: () => call(() => client.GET('/api/business/files/stock', { parseAs: 'text' }), toStockPrices),
    createPlace: (name) => call(() => client.POST('/api/Locations', { body: { name } }), ({ id, name: saved }) => ({ id: id ?? 0, name: saved ?? name })),
    setPlaces: (id, placeIds) => call(() => client.PUT('/api/Items/{id}/locations', { params: { path: { id } }, body: [...placeIds] }), toStockItem),
    importItems: (rows, options) =>
      inOwnZone((zone) =>
        call(async () => {
          const answer = await client.POST('/api/Items/import', { params: { query: zone }, body: { rows: [...rows], ...options } });
          // Refused, but with what each row would do: that is an answer like the one to a dry run.
          const { response, error } = answer as { readonly response: Response; readonly error?: Schemas['ItemImportProblem'] };
          return (response.status === 409 || response.status === 422) && error?.result != null
            ? { data: { ...error.result, applied: false }, response: new Response(null, { status: 200 }) }
            : answer;
        }, toImportResult),
      ),
  };
}
