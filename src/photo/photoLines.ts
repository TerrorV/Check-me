// The lines of the confirmation sheet (PLAN.md D14): what a photo shows, matched to the list. Nothing here changes the
// list but `applyLines`, which gets the lines the user confirmed.
import type { Texts } from '../i18n/messages';
import type { MatchAnswer, Recognition, RecognizedItem } from '../inventory/client';
import { sumOf } from '../receipts/money';
import { parseAmount, quantityText, type AmountError } from '../screens/amount';
import { sameBarcode } from '../scan/barcode';
import { recallBarcode } from '../scan/knownBarcodes';
import { nameKey, normalizeName, sameName } from '../store/applyOp';
import { maxNameLength, type Amount, type Item, type ListStore, type Unit } from '../store/types';

/** Below this the engine is guessing which product it is. */
export const sureEnough = 0.5;

export interface PhotoLine {
  readonly key: number;
  /** As recognised; products that make one line are one here. */
  readonly seen: RecognizedItem;
  /** Which products of the photo it is about; two lines can be about the same one. */
  readonly products: readonly string[];
  /** What the photo calls each of them. */
  readonly ownNames: readonly string[];
  /** The outstanding item this line ticks off; null for a product to add as bought. */
  readonly itemId: string | null;
  /** True: whether `seen` is that item is a question to the user, and nothing happens until it is answered. */
  readonly asks: boolean;
  /** Neither a question nor certain: the line says so. */
  readonly unsure: boolean;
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
  /** That of its `PhotoLine`. */
  readonly key: number;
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

/** The outstanding item a barcode stands for: the only one that has it, else the one with the name this browser knows it by. */
function itemWithBarcode(barcode: string | null, outstanding: readonly Item[]): Item | undefined {
  if (barcode === null) {
    return undefined;
  }
  const carrying = outstanding.filter((item) => item.barcode !== undefined && sameBarcode(item.barcode, barcode));
  const known = recallBarcode(barcode);
  return carrying.length === 1 ? carrying[0] : known === null ? undefined : outstanding.find((item) => sameName(item.name, known));
}

/** The names of these products, each once. */
function namesOf(products: readonly RecognizedItem[]): readonly string[] {
  return products.map(({ name }) => name).filter((name, i, all) => all.findIndex((other) => sameName(other, name)) === i);
}

/** Several products as one: the amounts add up when all are known in the same unit, else the total is unknown. */
function together(products: readonly RecognizedItem[]): RecognizedItem {
  const [first] = products;
  const adds = products.every(({ quantity, unit }) => quantity !== null && unit === first.unit);
  return {
    name: namesOf(products).join(', ').slice(0, maxNameLength).trim(),
    quantity: adds ? Math.round(products.reduce((sum, { quantity }) => sum + (quantity ?? 0), 0) * 1000) / 1000 : null,
    unit: adds ? first.unit : null,
    barcode: products.find(({ barcode }) => barcode !== null)?.barcode ?? null,
    confidence: Math.min(...products.map(({ confidence }) => confidence)),
  };
}

/** For a second line about the same product: what was bought must not count twice. */
const withoutAmount = (seen: RecognizedItem): RecognizedItem => ({ ...seen, quantity: null, unit: null, barcode: null });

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

const byName = (name: string): string => `name ${nameKey(name)}`;

/** The products of a photo, each once: those whose barcode stands for the same item are one, and so are those with the same name. */
function distinct(found: readonly RecognizedItem[], outstanding: readonly Item[]) {
  const products = new Map<string, { readonly seen: RecognizedItem[]; readonly item: Item | undefined }>();
  /** By position in `found`; null for one without a name. */
  const keys = found.map((one) => {
    const seen = { ...one, name: normalizeName(one.name).slice(0, maxNameLength).trim() };
    if (seen.name === '') {
      return null;
    }
    const item = itemWithBarcode(seen.barcode, outstanding);
    const key = item === undefined ? byName(seen.name) : `item ${item.id}`;
    const product = products.get(key) ?? { seen: [], item };
    product.seen.push(seen);
    products.set(key, product);
    return key;
  });
  return { products, keys };
}

/** The products as they decide anything: the numbers on a receipt are often the shop's own, or misread, so none is kept. */
function decisive({ kind, items }: Recognition): readonly RecognizedItem[] {
  return kind === 'receipt' ? items.map((one) => ({ ...one, barcode: null })) : items;
}

/** A product of a receipt, with what was paid for it. */
export interface PaidProduct {
  /** What `PhotoLine.products` calls it. */
  readonly key: string;
  readonly seen: RecognizedItem;
  /** For all that has this name; undefined when that of one was not read. */
  readonly paid: number | undefined;
}

/** The products of a receipt, each once, as `toLines` has them, in their order on it. */
export function paidProducts(recognition: Recognition, items: readonly Item[]): readonly PaidProduct[] {
  const { products } = distinct(decisive(recognition), items.filter((item) => item.state === 'outstanding'));
  return [...products].map(([key, { seen }]) => {
    const paid = seen.flatMap((one) => one.paid ?? []);
    return { key, seen: together(seen), paid: paid.length === seen.length ? sumOf(paid) : undefined };
  });
}

/** A product that was ticked off by its barcode a short while ago, or may have been. */
interface Counted {
  readonly item: Item;
  readonly isSure: boolean;
}

/** The products of the photo that were counted already, by barcode, by name or as the photo was answered. */
function countedBefore(
  found: readonly RecognizedItem[],
  answers: Recognition['answers'],
  asked: readonly string[],
  keys: readonly (string | null)[],
  items: readonly Item[],
  ticked: ReadonlyMap<string, string>,
): ReadonlyMap<string, Counted> {
  const counted = new Map<string, Counted>();
  const bought = items.filter((item) => item.state === 'done' && ticked.has(item.id));
  found.forEach(({ name, barcode }, position) => {
    const key = keys[position];
    const item = bought.find(({ id, name: own }) => sameName(own, name) || (barcode !== null && sameBarcode(ticked.get(id) ?? '', barcode)));
    if (key !== null && item !== undefined) {
      counted.set(key, { item, isSure: true });
    }
  });
  for (const { index, answer, item: position } of answers ?? []) {
    const key = position === null ? null : (keys[position] ?? null);
    const item = bought.find(({ id }) => id === asked[index]);
    if (key !== null && item !== undefined && answer !== 'no' && counted.get(key)?.isSure !== true) {
      counted.set(key, { item, isSure: answer === 'yes' });
    }
  }
  return counted;
}

/** A product to add as bought. */
function toAdd(seen: RecognizedItem, items: readonly Item[], texts: Texts) {
  return {
    seen,
    itemId: null,
    asks: false,
    unsure: seen.confidence < sureEnough,
    name: seen.name,
    ...startAmount(seen, undefined, texts),
    barcode: seen.barcode,
    // A done item may have been ticked by hand a minute ago: buying it again is for the user to say.
    selected: seen.confidence >= sureEnough && doneItemNamed(seen.name, items) === undefined,
  };
}

/** What a line starts with that ticks off this item. */
function toTick(seen: RecognizedItem, item: Item | undefined, texts: Texts) {
  return { seen, name: seen.name, ...startAmount(seen, item, texts), barcode: seen.barcode };
}

/**
 * Matches what a photo shows to the list. What a product is, in this order: the item its barcode stands for; every item
 * the photo was answered `yes` for; the item with its name. The name decides alone without answers, and for an item that
 * was not asked about. Else it only proposes, unticked: the engine may have left the item out by mistake, and an add with
 * that name would go into the item anyway (api-v2.md rule 4). An `unsure` is a question, unless its item is found already.
 *
 * @param asked The IDs of the items whose names went along with the photo, in that order.
 * @param items The list's items now: the answer can take a minute.
 * @param ticked Items that were ticked off by their barcode just before, with that barcode (`recentTicks`). What is one of
 * them starts unticked, so that it does not count twice; the user can tick it when there was more than one.
 */
export function toLines(
  recognition: Recognition,
  asked: readonly string[],
  items: readonly Item[],
  texts: Texts,
  ticked: ReadonlyMap<string, string> = new Map(),
): PhotoLine[] {
  const { answers } = recognition;
  const found = decisive(recognition);
  const outstanding = items.filter((item) => item.state === 'outstanding');
  const { products, keys } = distinct(found, outstanding);
  const counted = countedBefore(found, answers, asked, keys, items, ticked);

  /** What each item is in the photo, by its ID. */
  const matches = new Map<string, { readonly products: Set<string>; yes: boolean; sure: boolean }>();
  const match = (itemId: string, product: string, { yes = false, sure = true } = {}): void => {
    const before = matches.get(itemId) ?? { products: new Set(), yes: false, sure: false };
    const isNew = !counted.has(product);
    before.products.add(product);
    before.yes ||= yes && isNew;
    before.sure ||= sure && isNew;
    matches.set(itemId, before);
  };

  for (const [key, { item }] of products) {
    if (item !== undefined) {
      match(item.id, key);
    }
  }

  const answered = new Set<string>();
  const unsure: { readonly itemId: string; readonly product: string }[] = [];
  for (const { index, answer, item: position } of answers ?? []) {
    const itemId = asked[index];
    answered.add(itemId);
    const key = position === null ? null : keys[position];
    const target = items.find((item) => item.id === itemId);
    if (position === null || key === null || key === undefined || target === undefined || (target.state === 'done' && ticked.has(itemId))) {
      continue; // the last: `counted` has it
    }
    const owner = products.get(key)?.item;
    if (owner !== undefined && owner.id !== itemId) {
      continue; // its barcode says that it is another item
    }
    if (answer === 'yes') {
      match(itemId, key, { yes: true });
      const sameNamed = byName(found[position].name);
      if (products.has(sameNamed)) {
        match(itemId, sameNamed, { yes: true });
      }
    } else if (answer === 'unsure' && target.state === 'outstanding') {
      unsure.push({ itemId, product: key });
    }
  }

  const matched = new Set([...matches.values()].flatMap((x) => [...x.products]));
  for (const [key, { seen }] of products) {
    const named = matched.has(key) ? undefined : outstanding.find((item) => sameName(item.name, seen[0].name));
    if (named !== undefined) {
      match(named.id, key, { sure: !answered.has(named.id) });
    }
  }
  const questions = unsure.filter(({ itemId, product }) => !matches.has(itemId) && !counted.has(product));

  const lines: Omit<PhotoLine, 'key'>[] = [];
  const done = new Set<string>();
  const used = new Set<string>();
  for (const [key, product] of products) {
    for (const [itemId, { products: those, yes, sure }] of matches) {
      if (!those.has(key) || done.has(itemId)) {
        continue;
      }
      done.add(itemId);
      const parts = [...those].flatMap((x) => (products.get(x)?.seen ?? []).map((one) => (used.has(x) ? withoutAmount(one) : one)));
      const seen = together(parts);
      those.forEach((x) => used.add(x));
      const guess = seen.confidence < sureEnough;
      lines.push({
        ...toTick(seen, items.find((item) => item.id === itemId), texts),
        products: [...those],
        ownNames: namesOf(parts),
        itemId,
        asks: false,
        unsure: guess || !sure,
        selected: yes || (sure && !guess),
      });
    }
    const seen = together(product.seen);
    const about = { products: [key], ownNames: namesOf(product.seen) };
    const asking = questions.filter((question) => question.product === key);
    for (const { itemId } of asking) {
      const item = outstanding.find((x) => x.id === itemId);
      lines.push({ ...toTick(seen, item, texts), ...about, itemId, asks: true, unsure: false, selected: false });
    }
    if (asking.length === 0 && !used.has(key)) {
      const before = counted.get(key);
      const line = { ...toAdd(seen, items, texts), ...about };
      lines.push(before === undefined ? line : { ...line, ...(before.isSure ? { name: before.item.name } : { unsure: true }), selected: false });
    }
  }
  return lines.map((line, key) => ({ key, ...line }));
}

/**
 * The lines after the user has answered the question of one: yes ticks the item. After a no the product is one to add,
 * unless another line is about it too.
 */
export function answerLine(
  lines: readonly PhotoLine[],
  key: number,
  yes: boolean,
  items: readonly Item[],
  texts: Texts,
): readonly PhotoLine[] {
  const line = lines.find((x) => x.key === key);
  if (line?.asks !== true) {
    return lines;
  }
  const others = lines.filter((x) => x !== line && x.products.some((product) => line.products.includes(product)));
  if (!yes && others.length > 0) {
    return lines.filter((x) => x !== line);
  }
  const seen = others.some((x) => !x.asks) ? withoutAmount(line.seen) : line.seen;
  const answered: PhotoLine = yes
    ? { ...line, ...toTick(seen, items.find((item) => item.id === line.itemId), texts), asks: false, selected: true }
    : { ...line, ...toAdd(line.seen, items, texts) };
  return lines.map((x) => (x === line ? answered : x));
}

/**
 * What the user decided about the matches, to be remembered for the next photos (PLAN.md D28): a question answered, or a
 * line moved to another item or out of the list. Nothing about a line whose match was left alone, whether it is ticked or
 * not, nor about a product that has the item's name anyway.
 *
 * @param before The lines as the sheet showed them first.
 * @param after The same lines as they were confirmed.
 */
export function decidedMatches(before: readonly PhotoLine[], after: readonly PhotoLine[], items: readonly Item[]): readonly MatchAnswer[] {
  const decided = before.flatMap((line) => {
    // A line is gone when its question got a no and another line is about the product too.
    const now = after.find(({ key }) => key === line.key) ?? { itemId: null, asks: false };
    const isLeftAlone = now.asks || (!line.asks && now.itemId === line.itemId);
    return isLeftAlone ? [] : [{ names: line.ownNames, from: line.itemId, to: now.itemId }];
  });
  const answers = new Map<string, MatchAnswer>();
  const add = (itemId: string | null, names: readonly string[], same: boolean): void => {
    const candidate = items.find((item) => item.id === itemId)?.name;
    for (const product of names) {
      if (candidate !== undefined && !sameName(candidate, product)) {
        answers.set(JSON.stringify([nameKey(candidate), nameKey(product)]), { candidate, product, same });
      }
    }
  };
  // What a product is in the end comes last and counts: another line may have moved away from the same item.
  decided.forEach(({ names, from }) => add(from, names, false));
  decided.forEach(({ names, to }) => add(to, names, true));
  return [...answers.values()];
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
    ready.push({ key: line.key, itemId: line.itemId, name, amount: amount.ok ? amount.amount : null, barcode: line.barcode });
  }
  return errors.size > 0 ? { errors } : { ready };
}

/**
 * Ticks off and adds the confirmed lines. A barcode goes to an item that has none; one it has stays.
 * @returns The IDs of the items by the keys of their lines.
 */
export async function applyLines(store: ListStore, lines: readonly ReadyLine[]): Promise<ReadonlyMap<number, string>> {
  const applied = new Map<number, string>();
  for (const { key, itemId, name, amount, barcode } of lines) {
    const items = store.getList()?.items ?? [];
    if (itemId === null) {
      // An add with the name of an item that is on the list goes into that item (api-v2.md rule 4).
      const before = items.find((item) => sameName(item.name, name));
      const added = await store.add(name, amount ?? undefined, before?.barcode === undefined ? (barcode ?? undefined) : undefined);
      await store.setState(added.itemId, 'done');
      applied.set(key, added.itemId);
      continue;
    }
    applied.set(key, itemId);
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
  return applied;
}
