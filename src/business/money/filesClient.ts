// The files to take away (INV-117). InventoryService refuses them to staff.
import { inOwnZone, type InventoryCalls, type InventoryResult } from '../../inventory/client';
import { daysSince, isReceiptDay, toDate } from '../../receipts/day';

export const fileKinds = ['sales', 'batches', 'receipts', 'stock'] as const;

export type FileKind = (typeof fileKinds)[number];

/** Days are YYYY-MM-DD, both included. */
export interface Span {
  readonly from: string;
  readonly to: string;
}

/** How a spreadsheet writes numbers: with a comma in them, something else has to split the columns. */
export type NumberFormat = 'point' | 'comma';

export interface FilesApi {
  /** As the server wrote it, with the mark at its start by which a spreadsheet knows the letters. The stock is that of now. */
  getFile(kind: FileKind, span: Span, format: NumberFormat): Promise<InventoryResult<Blob>>;
}

/** InventoryService puts no more days into one file. */
const mostDays = 366;

export interface SpanProblems {
  readonly from?: 'dayWrong';
  readonly to?: 'dayWrong' | 'order' | 'tooLong';
}

/** What is wrong with these two days; nothing for a span that a file can have. */
export function checkSpan({ from, to }: Span): SpanProblems {
  const [isFrom, isTo] = [from, to].map((day) => /^\d{4}-\d\d-\d\d$/.test(day) && isReceiptDay(day, toDate('2099-12-30')));
  if (!isFrom || !isTo) {
    return { ...(!isFrom && { from: 'dayWrong' }), ...(!isTo && { to: 'dayWrong' }) };
  }
  return to < from ? { to: 'order' } : daysSince(from, toDate(to)) + 1 > mostDays ? { to: 'tooLong' } : {};
}

export const fileName = (kind: FileKind, { from, to }: Span, today: string): string => `${kind}-${kind === 'stock' ? today : `${from}-${to}`}.csv`;

const toBlob = (file: unknown): Blob => file as Blob;

export function createFilesApi({ client, call }: InventoryCalls): FilesApi {
  return {
    getFile: (kind, span, format) => {
      const written = { separator: format === 'comma' ? ('semicolon' as const) : ('comma' as const), decimalComma: format === 'comma' };
      const parseAs = 'blob';
      switch (kind) {
        case 'stock':
          return call(() => client.GET('/api/business/files/stock', { params: { query: written }, parseAs }), toBlob);
        case 'receipts':
          return call(() => client.GET('/api/business/files/receipts', { params: { query: { ...span, ...written } }, parseAs }), toBlob);
        case 'sales':
          return inOwnZone((zone) => call(() => client.GET('/api/business/files/sales', { params: { query: { ...span, ...zone, ...written } }, parseAs }), toBlob));
        case 'batches':
          return inOwnZone((zone) => call(() => client.GET('/api/business/files/batches', { params: { query: { ...span, ...zone, ...written } }, parseAs }), toBlob));
      }
    },
  };
}
