// What a photo of a receipt says about money, on the confirmation sheet (CM-128), and what is saved of it.
import type { Texts } from '../i18n/messages';
import type { ReceiptLineRequest, ReceiptRequest, Recognition } from '../inventory/client';
import { isReceiptDay } from '../receipts/day';
import type { FiscalCode } from '../receipts/fiscalCode';
import { moneyInput, parseMoney, sumOf } from '../receipts/money';
import { parseAmount } from '../screens/amount';
import { normalizeName } from '../store/applyOp';
import type { Item } from '../store/types';
import { canApply, doneItemNamed, paidProducts, startAmount, type PaidProduct, type PhotoLine } from './photoLines';

/** InventoryService takes no more lines in one receipt. */
const maxLines = 300;
const usualCurrency = 'EUR';

/** A receipt as it was read. */
export interface ScannedReceipt {
  readonly shop: string;
  /** Empty when it was not read. */
  readonly day: string;
  readonly currency: string;
  readonly total: number | undefined;
  readonly fiscalId: string | undefined;
  readonly products: readonly PaidProduct[];
}

/** The same as the user has corrected it; amounts are the texts of their fields. */
export interface ReceiptDraft {
  readonly shop: string;
  readonly day: string;
  readonly currency: string;
  readonly total: string;
  /** By the key of the product. */
  readonly prices: Readonly<Record<string, string>>;
}

export interface ReceiptErrors {
  readonly day?: true;
  readonly currency?: true;
  readonly total?: true;
  /** The keys of the products whose price is no amount. */
  readonly prices: ReadonlySet<string>;
}

interface ReadyReceiptLine extends Omit<ReceiptLineRequest, 'listId' | 'sourceItemId'> {
  /** The key of the line that ticks it off now; null for none. */
  readonly tickedBy: number | null;
  /** Its item when that was ticked off before. */
  readonly doneItemId: string | null;
}

/** Ready to save, but for the items that are only added now. */
export interface ReadyReceipt extends Omit<ReceiptRequest, 'lines'> {
  readonly lines: readonly ReadyReceiptLine[];
}

/**
 * Null when there is nothing to keep: no receipt, a server that does not read what was paid, or nothing about it on the
 * photo. The day and the total of the fiscal code were printed for machines, so they count before what was read.
 */
export function scannedReceipt(recognition: Recognition, code: FiscalCode | null, items: readonly Item[]): ScannedReceipt | null {
  const { receipt } = recognition;
  if (receipt === undefined) {
    return null;
  }
  const products = paidProducts(recognition, items);
  const total = code?.total ?? receipt.total;
  if (products.length === 0 || (total === undefined && products.every(({ paid }) => paid === undefined))) {
    return null;
  }
  const day = code?.day ?? receipt.date ?? '';
  return {
    shop: receipt.shop ?? '',
    day: isReceiptDay(day) ? day : '',
    currency: receipt.currency ?? usualCurrency,
    total,
    fiscalId: code?.id,
    products,
  };
}

export function startDraft({ shop, day, currency, total, products }: ScannedReceipt, texts: Texts): ReceiptDraft {
  const prices = Object.fromEntries(products.map(({ key, paid }) => [key, moneyInput(paid, texts)]));
  return { shop, day, currency, total: moneyInput(total, texts), prices };
}

/** The products whose price each line shows, by its key: every product once, also when several lines are about it. */
export function pricedProducts({ products }: ScannedReceipt, lines: readonly PhotoLine[]): ReadonlyMap<number, readonly PaidProduct[]> {
  const shown = new Map<number, PaidProduct[]>();
  for (const product of products) {
    const line = lines.find((x) => x.products.includes(product.key));
    if (line !== undefined) {
      shown.set(line.key, [...(shown.get(line.key) ?? []), product]);
    }
  }
  return shown;
}

/** What the prices add up to, when that is something else than the total. */
export function differentSum({ products }: ScannedReceipt, draft: ReceiptDraft): { readonly sum: number; readonly total: number } | null {
  const prices = products.flatMap(({ key }) => parseMoney(draft.prices[key]) ?? []);
  const total = parseMoney(draft.total);
  const sum = sumOf(prices);
  return prices.length === 0 || total === null || total === undefined || sum === total ? null : { sum, total };
}

/** One line of the receipt for each product, also for those that tick nothing. */
function toLine({ key, seen }: PaidProduct, price: number | null, lines: readonly PhotoLine[], items: readonly Item[], texts: Texts): ReadyReceiptLine {
  const about = lines.filter((line) => line.products.includes(key));
  const ticking = about.find((line) => line.selected && canApply(line, items));
  const line = ticking ?? about[0];
  const target = items.find((item) => item.id === line?.itemId);
  const before = line?.itemId === null ? doneItemNamed(line.name, items) : target;

  let name = seen.name;
  let { quantity, unit } = seen;
  // The fields of a line that is about this product alone are about this line of the receipt too, once the user changed them.
  if (line !== undefined && about.length === 1 && line.products.length === 1) {
    const start = startAmount(line.seen, target, texts);
    const typed = parseAmount(line.quantity, line.unit);
    if (typed.ok && (line.quantity !== start.quantity || line.unit !== start.unit)) {
      quantity = typed.amount?.quantity ?? null;
      unit = typed.amount?.unit ?? null;
    }
    name = (line.itemId === null && normalizeName(line.name)) || name;
  }
  const rounded = Math.round((quantity ?? 0) * 1000) / 1000;
  return {
    name,
    ...(rounded > 0 && { quantity: rounded, ...(unit !== null && { unit }) }),
    ...(price !== null && { paid: price }),
    tickedBy: ticking?.key ?? null,
    doneItemId: ticking === undefined && before?.state === 'done' ? before.id : null,
  };
}

/** The receipt as it is to be saved, or what is wrong with it. */
export function checkReceipt(
  scanned: ScannedReceipt,
  draft: ReceiptDraft,
  lines: readonly PhotoLine[],
  items: readonly Item[],
  texts: Texts,
): { readonly ready: ReadyReceipt } | { readonly errors: ReceiptErrors } {
  const total = parseMoney(draft.total);
  const currency = draft.currency.trim().toUpperCase();
  const isDay = isReceiptDay(draft.day);
  const isCurrency = /^[A-Z]{3}$/.test(currency);
  const prices = scanned.products.map(({ key }) => ({ key, price: parseMoney(draft.prices[key]) }));
  const wrong = new Set(prices.filter(({ price }) => price === undefined).map(({ key }) => key));
  if (total === undefined || total === null || !isDay || !isCurrency || wrong.size > 0) {
    return {
      errors: {
        ...(!isDay && { day: true as const }),
        ...(!isCurrency && { currency: true as const }),
        ...(total == null && { total: true as const }),
        prices: wrong,
      },
    };
  }
  const shop = normalizeName(draft.shop);
  return {
    ready: {
      ...(shop !== '' && { shop }),
      ...{ day: draft.day, currency, total },
      ...(scanned.fiscalId !== undefined && { fiscalId: scanned.fiscalId }),
      lines: scanned.products.slice(0, maxLines).map((product, i) => toLine(product, prices[i].price ?? null, lines, items, texts)),
    },
  };
}

/** @param applied The items the lines have ticked off, by the key of the line. */
export function toRequest(ready: ReadyReceipt, applied: ReadonlyMap<number, string>, listId: string | undefined): ReceiptRequest {
  const lines = ready.lines.map(({ tickedBy, doneItemId, ...line }): ReceiptLineRequest => {
    const sourceItemId = (tickedBy === null ? undefined : applied.get(tickedBy)) ?? doneItemId;
    return listId === undefined || sourceItemId === null ? line : { ...line, listId, sourceItemId };
  });
  return { ...ready, lines };
}
