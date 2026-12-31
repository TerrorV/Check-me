// What a photo of a receipt says was paid, as a receipt that is not saved yet: it is put right in the same form as a saved one.
import type { Recognition, StockItem } from '../../inventory/client';
import { householdCurrency, type Receipt } from '../../inventory/insightsClient';
import { draftOf, linkedTo, type ReceiptDraft } from '../../inventory/receiptDraft';
import type { Texts } from '../../i18n/messages';
import { isReceiptDay } from '../../receipts/day';
import type { FiscalCode } from '../../receipts/fiscalCode';
import { moneyInput, toCents } from '../../receipts/money';
import { normalizeName } from '../../store/applyOp';
import { maxNameLength } from '../../store/types';

/** InventoryService takes no more lines in one receipt, and RecognitionService no more names to look for. */
const maxLines = 300;
export const maxCandidates = 500;

export interface ScannedReceipt {
  readonly receipt: Receipt;
  /** With the items the photo recognised, and empty fields for what it did not say. */
  readonly draft: ReceiptDraft;
}

/**
 * Null when the photo shows no receipt. The day and the total of the fiscal code were printed for machines, so they count
 * before what was read.
 *
 * @param candidates The items whose names were asked for, in that order.
 */
export function readReceipt({ receipt: read, items: products, answers }: Recognition, code: FiscalCode | null, candidates: readonly StockItem[], texts: Texts): ScannedReceipt | null {
  if (read === undefined || (products.length === 0 && read.total === undefined && code === null)) {
    return null;
  }
  const day = code?.day ?? read.date ?? '';
  const total = code?.total ?? read.total;
  const receipt: Receipt = {
    id: 0,
    shop: read.shop === undefined ? null : normalizeName(read.shop).slice(0, maxNameLength),
    day: isReceiptDay(day) ? day : '',
    currency: read.currency ?? householdCurrency,
    total: total ?? 0,
    fiscalId: code?.id ?? null,
    lines: products
      .map(({ name, quantity, unit, paid }, i) => {
        const amount = Math.round((quantity ?? 0) * 1000) / 1000;
        return {
          ...{ id: i, name: normalizeName(name).slice(0, maxNameLength), quantity: amount > 0 ? amount : null, unit: amount > 0 ? unit : null },
          ...{ paid: paid === undefined || paid < 0 ? null : toCents(paid) / 100, itemId: null, listId: null, sourceItemId: null },
        };
      })
      .filter(({ name }) => name !== '')
      .slice(0, maxLines),
  };
  const itemOf = (product: number): StockItem | undefined => {
    const answer = answers?.find((x) => x.answer === 'yes' && x.item === product);
    return answer === undefined ? undefined : candidates[answer.index];
  };
  const draft = draftOf(receipt, texts);
  return {
    receipt,
    draft: {
      ...draft,
      total: moneyInput(total, texts),
      lines: draft.lines.map((line) => {
        const item = itemOf(line.id);
        return item === undefined ? line : linkedTo(line, item);
      }),
    },
  };
}
