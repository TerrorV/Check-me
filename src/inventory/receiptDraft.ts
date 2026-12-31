// What is typed while a saved receipt is put right, and what is wrong with it. `ReceiptDialog` shows both.
import type { Texts } from '../i18n/messages';
import { isReceiptDay } from '../receipts/day';
import { moneyInput, parseMoney, sumOf } from '../receipts/money';
import { parseAmount, quantityText, type AmountError } from '../screens/amount';
import { normalizeName } from '../store/applyOp';
import type { Unit } from '../store/types';
import type { ReceiptRequest, StockItem, UnitConversion } from './client';
import type { Receipt, ReceiptChange, ReceiptLine, ReceiptLineChange } from './insightsClient';
import { askedOf, countedAs, emptyPack, missingAmount, readPack, type PackDraft, type PackProblems, type PackUnit } from './packSize';

export interface LineDraft {
  readonly id: number;
  readonly price: string;
  readonly quantity: string;
  readonly unit: Unit | null;
  readonly itemId: number | null;
}

export interface ReceiptDraft {
  readonly shop: string;
  readonly day: string;
  readonly total: string;
  readonly lines: readonly LineDraft[];
  /** The answers to "How much is in a pack?", by `packKey`: two lines with the same item have one. */
  readonly packs: Readonly<Record<string, PackDraft>>;
}

export interface LineProblems {
  readonly price?: true;
  readonly quantity?: AmountError;
  readonly pack?: PackProblems;
}

export interface ReceiptProblems {
  readonly day?: true;
  readonly total?: true;
  /** By the ID of the line. */
  readonly lines: ReadonlyMap<number, LineProblems>;
}

export const nothingWrong: ReceiptProblems = { lines: new Map() };

/** What is to be sent. */
export interface ReceiptEdit {
  /** Null: the receipt itself stays as it is. */
  readonly change: ReceiptChange | null;
  readonly sizes: readonly { readonly itemId: number; readonly size: UnitConversion }[];
}

export interface PackQuestion {
  readonly key: string;
  readonly item: StockItem;
  readonly asked: PackUnit;
}

export function draftOf({ shop, day, total, lines }: Receipt, texts: Texts): ReceiptDraft {
  return {
    ...{ shop: shop ?? '', day, total: moneyInput(total, texts), packs: {} },
    lines: lines.map(({ id, paid, quantity, unit, itemId }) => ({
      ...{ id, unit, itemId },
      price: moneyInput(paid ?? undefined, texts),
      quantity: quantityText({ quantity: quantity ?? undefined }, texts),
    })),
  };
}

/** The same text for drafts that mean the same: whether anything would be lost. */
export const contentOf = ({ shop, day, total, lines, packs }: ReceiptDraft): string =>
  JSON.stringify([
    ...[normalizeName(shop), day, total.trim()],
    lines.map(({ price, quantity, unit, itemId }) => [price.trim(), quantity.trim(), quantity.trim() === '' ? null : unit, itemId]),
    Object.values(packs).filter(({ quantity }) => quantity.trim() !== ''),
  ]);

/** What to ask about a line that has an item and a price; null when its price counts, and while its fields are wrong. */
export function packQuestion({ price, quantity, unit, itemId }: LineDraft, items: readonly StockItem[]): PackQuestion | null {
  const item = items.find((x) => x.id === itemId);
  const amount = parseAmount(quantity, unit);
  if (item === undefined || !amount.ok || typeof parseMoney(price) !== 'number') {
    return null;
  }
  const asked = askedOf({ quantity: amount.amount?.quantity ?? null, unit: amount.amount?.unit ?? null }, item);
  return asked === null ? null : { key: `${item.id} ${asked}`, item, asked };
}

/** The line with this item. Without an amount it was one of it, where that says how much. */
export function linkedTo(line: LineDraft, item: StockItem | null): LineDraft {
  const amount = parseAmount(line.quantity, line.unit);
  const missing = item === null || !amount.ok ? null : missingAmount({ quantity: amount.amount?.quantity ?? null, unit: amount.amount?.unit ?? null }, item);
  return { ...line, itemId: item?.id ?? null, ...(missing !== null && { unit: missing.unit, ...(line.quantity.trim() === '' && { quantity: String(missing.quantity) }) }) };
}

export const packOf = ({ packs }: ReceiptDraft, { key, item }: PackQuestion): PackDraft => packs[key] ?? emptyPack(item);

/** What the prices of the lines add up to, when that is something else than the total. */
export function differentSum({ total, lines }: ReceiptDraft): { readonly sum: number; readonly total: number } | null {
  const paid = parseMoney(total);
  const sum = sumOf(lines.flatMap(({ price }) => parseMoney(price) ?? []));
  return typeof paid !== 'number' || paid === sum ? null : { sum, total: paid };
}

function lineChange(line: LineDraft, before: ReceiptLine, isPackKnown: boolean): ReceiptLineChange | null {
  const paid = parseMoney(line.price) ?? null;
  const typed = parseAmount(line.quantity, line.unit);
  const amount = { quantity: (typed.ok ? typed.amount?.quantity : null) ?? null, unit: (typed.ok ? typed.amount?.unit : null) ?? null };
  // Whoever says how much is in a pack says that these were packs.
  const { quantity, unit } = isPackKnown ? countedAs(amount) : amount;
  const now = { itemId: line.itemId, quantity, unit, paid };
  const fields = (['itemId', 'quantity', 'unit', 'paid'] as const).filter((field) => now[field] !== before[field]);
  if (fields.length === 0) {
    return null;
  }
  const clear = fields.filter((field) => now[field] === null);
  const set = Object.fromEntries(fields.filter((field) => now[field] !== null).map((field) => [field, now[field]]));
  return { id: line.id, ...set, ...(clear.length > 0 && { clear }) };
}

/** What has to be sent to put the receipt right, or what is wrong with it. */
export function checkReceipt(draft: ReceiptDraft, receipt: Receipt, items: readonly StockItem[], texts: Texts): { readonly edit: ReceiptEdit } | { readonly problems: ReceiptProblems } {
  const total = parseMoney(draft.total);
  const isDay = (draft.day !== '' && draft.day === receipt.day) || isReceiptDay(draft.day);
  const sizes = new Map<string, ReceiptEdit['sizes'][number]>();
  const lines = new Map<number, LineProblems>();
  for (const line of draft.lines) {
    const amount = parseAmount(line.quantity, line.unit);
    const question = packQuestion(line, items);
    const pack = question === null ? undefined : draft.packs[question.key];
    // Nobody has to answer.
    const answer = question === null || pack === undefined || pack.quantity.trim() === '' ? null : readPack(question.asked, pack, question.item, texts);
    if (question !== null && answer !== null && 'size' in answer) {
      sizes.set(question.key, { itemId: question.item.id, size: answer.size });
    }
    const wrong: LineProblems = {
      ...(parseMoney(line.price) === undefined && { price: true as const }),
      ...(!amount.ok && { quantity: amount.error }),
      ...(answer !== null && 'problems' in answer && { pack: answer.problems }),
    };
    if (Object.keys(wrong).length > 0) {
      lines.set(line.id, wrong);
    }
  }
  if (!isDay || typeof total !== 'number' || lines.size > 0) {
    return { problems: { lines, ...(!isDay && { day: true as const }), ...(typeof total !== 'number' && { total: true as const }) } };
  }
  const changed = draft.lines.flatMap((line) => {
    const before = receipt.lines.find((x) => x.id === line.id);
    const question = packQuestion(line, items);
    return before === undefined ? [] : (lineChange(line, before, question !== null && sizes.has(question.key)) ?? []);
  });
  const shop = normalizeName(draft.shop);
  const change: ReceiptChange = {
    ...(shop !== (receipt.shop ?? '') && { shop }),
    ...(draft.day !== receipt.day && { day: draft.day }),
    ...(total !== receipt.total && { total }),
    ...(changed.length > 0 && { lines: changed }),
  };
  return { edit: { change: Object.keys(change).length > 0 ? change : null, sizes: [...sizes.values()] } };
}

/** The receipt as it is saved again after it was deleted. */
export function toRequest({ shop, day, currency, total, fiscalId, lines }: Receipt): ReceiptRequest {
  return {
    ...(shop !== null && { shop }),
    ...{ day, currency, total },
    ...(fiscalId !== null && { fiscalId }),
    lines: lines.map(({ name, quantity, unit, paid, itemId, listId, sourceItemId }) => ({
      name,
      ...(quantity !== null && { quantity }),
      ...(unit !== null && { unit }),
      ...(paid !== null && { paid }),
      ...(itemId !== null && { itemId }),
      ...(listId !== null && sourceItemId !== null && { listId, sourceItemId }),
    })),
  };
}

/** The receipt with this change, as InventoryService makes it. */
export function withChange(receipt: Receipt, { lines = [], shop, ...change }: ReceiptChange): Receipt {
  return {
    ...receipt,
    ...change,
    ...(shop !== undefined && { shop: shop === '' ? null : shop }),
    lines: receipt.lines.map((line) => {
      const { id, clear = [], ...set } = lines.find((x) => x.id === line.id) ?? { id: line.id };
      return { ...line, ...set, id, ...Object.fromEntries(clear.map((field) => [field, null])) };
    }),
  };
}
