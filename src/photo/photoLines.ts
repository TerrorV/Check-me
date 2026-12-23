// The lines of the confirmation sheet (PLAN.md D14): what a photo shows, matched to the list. Nothing here changes the
// list but `applyLines`, which gets the lines the user confirmed.
import type { Texts } from '../i18n/messages';
import type { RecognizedItem } from '../inventory/client';
import { parseAmount, quantityText, type AmountError } from '../screens/amount';
import { sameBarcode } from '../scan/barcode';
import { recallBarcode } from '../scan/knownBarcodes';
import { normalizeName, sameName } from '../store/applyOp';
import { maxNameLength, type Amount, type Item, type ListStore, type Unit } from '../store/types';

/** Below this the engine is guessing: the line starts unticked. */
export const sureEnough = 0.5;

export interface PhotoLine {
  readonly key: number;
  /** As recognised; the same product seen twice is one line. */
  readonly seen: RecognizedItem;
  /** The outstanding item this line ticks off; null for a product to add as bought. */
  readonly itemId: string | null;
  /** Name of the product to add. */
  readonly name: string;
  /** The amount fields' text and unit. */
  readonly quantity: string;
  readonly unit: Unit | null;
  readonly barcode: string | null;
  readonly selected: boolean;
}

/** A confirmed line. */
export interface ReadyLine {
  readonly itemId: string | null;
  readonly name: string;
  readonly amount: Amount | null;
  readonly barcode: string | null;
}

export interface LineErrors {
  /** No name, or a name another confirmed line has too. */
  readonly name?: 'missing' | 'twice';
  readonly amount?: AmountError;
}

/** The outstanding item a product is: the only one with its barcode, else by the name this browser knows the barcode by, else by name. */
function matchOutstanding(seen: RecognizedItem, items: readonly Item[]): Item | undefined {
  const { barcode } = seen;
  const outstanding = items.filter((item) => item.state === 'outstanding');
  const named = (name: string | null) => (name === null ? undefined : outstanding.find((item) => sameName(item.name, name)));
  if (barcode === null) {
    return named(seen.name);
  }
  const carrying = outstanding.filter((item) => item.barcode !== undefined && sameBarcode(item.barcode, barcode));
  return carrying.length === 1 ? carrying[0] : (named(recallBarcode(barcode)) ?? named(seen.name));
}

/** The same product seen twice: the amounts add up when both are known in the same unit, else the total is unknown. */
function together(a: RecognizedItem, b: RecognizedItem): RecognizedItem {
  const total = a.quantity !== null && b.quantity !== null && a.unit === b.unit ? Math.round((a.quantity + b.quantity) * 1000) / 1000 : null;
  return {
    name: a.name,
    quantity: total,
    unit: total === null ? null : a.unit,
    barcode: a.barcode ?? b.barcode,
    confidence: Math.min(a.confidence, b.confidence),
  };
}

/** What the amount fields start with: the amount on the list when the item has one, else what the photo shows. */
export function startAmount(seen: RecognizedItem, item: Item | undefined, texts: Texts): Pick<PhotoLine, 'quantity' | 'unit'> {
  if (item?.quantity !== undefined) {
    return { quantity: quantityText(item, texts), unit: item.unit ?? null };
  }
  return seen.quantity === null ? { quantity: '', unit: 'pcs' } : { quantity: quantityText({ quantity: seen.quantity }, texts), unit: seen.unit };
}

/** The done item a product to add has the name of: bought before, or ticked off just now. */
export function doneItemNamed(name: string, items: readonly Item[]): Item | undefined {
  return items.find((item) => item.state === 'done' && sameName(item.name, name));
}

export function toLines(recognized: readonly RecognizedItem[], items: readonly Item[], texts: Texts): PhotoLine[] {
  const products = new Map<string, { seen: RecognizedItem; item: Item | undefined }>();
  for (const found of recognized) {
    const seen = { ...found, name: normalizeName(found.name).slice(0, maxNameLength).trim() };
    if (seen.name === '') {
      continue;
    }
    const item = matchOutstanding(seen, items);
    const key = item === undefined ? `name ${seen.name.toLowerCase()}` : `item ${item.id}`;
    const before = products.get(key);
    products.set(key, { seen: before === undefined ? seen : together(before.seen, seen), item });
  }
  return [...products.values()].map(({ seen, item }, key) => ({
    key,
    seen,
    itemId: item?.id ?? null,
    name: seen.name,
    ...startAmount(seen, item, texts),
    barcode: seen.barcode,
    // A done item may have been ticked by hand a minute ago: buying it again is for the user to say.
    selected: seen.confidence >= sureEnough && (item !== undefined || doneItemNamed(seen.name, items) === undefined),
  }));
}

/** False when the item a line ticks off was ticked off or removed meanwhile, on this device or another. */
export function canApply(line: PhotoLine, items: readonly Item[]): boolean {
  return line.itemId === null || items.some((item) => item.id === line.itemId && item.state === 'outstanding');
}

/** The selected lines ready to apply, or what is wrong per line key. */
export function checkLines(
  lines: readonly PhotoLine[],
  items: readonly Item[],
): { readonly ready: readonly ReadyLine[] } | { readonly errors: ReadonlyMap<number, LineErrors> } {
  const ready: ReadyLine[] = [];
  const errors = new Map<number, LineErrors>();
  for (const line of lines) {
    if (!line.selected || !canApply(line, items)) {
      continue;
    }
    const target = items.find((item) => item.id === line.itemId);
    const name = target?.name ?? normalizeName(line.name);
    const amount = parseAmount(line.quantity, line.unit);
    const nameError =
      name === '' ? 'missing' : ready.some((other) => sameName(other.name, name)) ? 'twice' : undefined;
    if (nameError !== undefined || !amount.ok) {
      errors.set(line.key, {
        ...(nameError !== undefined && { name: nameError }),
        ...(!amount.ok && { amount: amount.error }),
      });
    }
    ready.push({ itemId: line.itemId, name, amount: amount.ok ? amount.amount : null, barcode: line.barcode });
  }
  return errors.size > 0 ? { errors } : { ready };
}

/** Ticks off and adds the confirmed lines. A barcode goes to an item that has none; one it has stays. */
export async function applyLines(store: ListStore, lines: readonly ReadyLine[]): Promise<void> {
  for (const { itemId, name, amount, barcode } of lines) {
    const items = store.getList()?.items ?? [];
    if (itemId === null) {
      // An add with the name of an item that is on the list goes into that item (api-v2.md rule 4).
      const before = items.find((item) => sameName(item.name, name));
      const added = await store.add(name, amount ?? undefined, before?.barcode === undefined ? (barcode ?? undefined) : undefined);
      await store.setState(added.itemId, 'done');
      continue;
    }
    const item = items.find((x) => x.id === itemId);
    if (item === undefined || item.state === 'done') {
      continue;
    }
    // Before the tick: whoever reads the purchase from the change feed then sees amount and barcode on it.
    if (barcode !== null && item.barcode === undefined) {
      await store.setBarcode(itemId, barcode);
    }
    if (amount?.quantity !== item.quantity || amount?.unit !== item.unit) {
      await store.setQuantity(itemId, amount);
    }
    await store.setState(itemId, 'done');
  }
}
