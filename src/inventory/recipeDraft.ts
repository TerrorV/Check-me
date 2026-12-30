// What is typed in the recipe dialog, and what is wrong with it. `RecipeDialog` shows both.
import type { Texts } from '../i18n/messages';
import { parseAmount, quantityText } from '../screens/amount';
import { nameKey, normalizeName, sameName } from '../store/applyOp';
import { units, type Unit } from '../store/types';
import type { ConsumptionLine, ProductionMode, Recipe, StockItem } from './client';
import { describeUnitRefusal } from './failures';

/** An item by its ID, or one that is added when the recipe is saved. */
export type PickedItem = number | { readonly newName: string };

/** An item with an amount, as typed. */
export interface AmountDraft {
  readonly item: PickedItem | null;
  /** The name as it is typed, until an item is picked or the field is left (`settled`); empty for none. */
  readonly typed: string;
  readonly quantity: string;
  /** Null: not chosen yet. The unit of a new item is what it is counted in from then on, so nothing is chosen for it. */
  readonly unit: string | null;
}

export interface LineDraft extends AmountDraft {
  /** Tells the lines apart while they are edited. */
  readonly key: number;
}

export interface RecipeDraft {
  readonly name: string;
  readonly servings: string;
  readonly lines: readonly LineDraft[];
  /** `item` null: it makes nothing in particular. */
  readonly product: AmountDraft;
  readonly mode: ProductionMode | null;
}

/** What is wrong with an item and its amount, in the user's language. */
export interface AmountProblems {
  readonly item?: string;
  readonly quantity?: string;
  readonly unit?: string;
}

export interface RecipeProblems {
  readonly name?: string;
  readonly servings?: string;
  /** By the line's key. */
  readonly lines: ReadonlyMap<number, AmountProblems>;
  readonly product?: AmountProblems;
  readonly mode?: string;
}

const noAmount: AmountDraft = { item: null, typed: '', quantity: '', unit: null };
const servingsPattern = /^\d{1,4}$/;

export function emptyLine(key: number): LineDraft {
  return { key, ...noAmount };
}

/** An earlier recipe, or a new one; `product` is what a new one makes. */
export function draftOf(recipe: Recipe | null, product: StockItem | null, texts: Texts): RecipeDraft {
  if (recipe === null) {
    return {
      name: product?.name ?? '',
      servings: '1',
      lines: [emptyLine(0)],
      product: product === null ? noAmount : { item: product.id, typed: '', quantity: '', unit: product.baseUnit },
      mode: null,
    };
  }
  const amountOf = (line: ConsumptionLine): AmountDraft => ({
    item: line.itemId,
    typed: '',
    quantity: quantityText(line, texts),
    unit: line.unit,
  });
  return {
    name: recipe.name,
    servings: String(recipe.servings),
    lines: recipe.lines.length === 0 ? [emptyLine(0)] : recipe.lines.map((line, key) => ({ key, ...amountOf(line) })),
    product: recipe.product === null ? noAmount : amountOf(recipe.product),
    mode: recipe.product?.mode ?? null,
  };
}

/** The lines with an item; the first when there are none, so that it can be asked for. */
export function usedLines({ lines }: RecipeDraft): readonly LineDraft[] {
  const used = lines.filter((line) => line.item !== null);
  return used.length > 0 ? used : lines.slice(0, 1);
}

/** The same text for drafts that mean the same, once they are `settled`: whether anything would be lost. */
export function contentOf(draft: RecipeDraft): string {
  const amount = ({ item, quantity, unit }: AmountDraft): unknown => [item, quantity.trim(), unit];
  return JSON.stringify([
    normalizeName(draft.name),
    draft.servings.trim(),
    draft.lines.filter((line) => line.item !== null).map(amount),
    ...(draft.product.item === null ? [] : [amount(draft.product), draft.mode]),
  ]);
}

/** The units an item can be measured in: any for a new one. */
export function unitsOf(item: PickedItem | null, items: readonly StockItem[]): readonly Unit[] {
  return typeof item === 'number' ? (items.find((x) => x.id === item)?.allowedUnits ?? []) : units;
}

/** The name of an item that is picked; null when nothing is, or when the item is not there any more. */
export function pickedName(item: PickedItem | null, items: readonly StockItem[]): string | null {
  return typeof item === 'number' ? (items.find((x) => x.id === item)?.name ?? null) : (item?.newName ?? null);
}

/** What an item is counted in; null for a new one, for which nobody has said it yet. */
export function baseUnitOf(item: PickedItem, items: readonly StockItem[]): string | null {
  return typeof item === 'number' ? (items.find((x) => x.id === item)?.baseUnit ?? null) : null;
}

/** What is mostly taken of an item. */
export function usualUnitOf(item: PickedItem, items: readonly StockItem[]): string | null {
  return (typeof item === 'number' ? items.find((x) => x.id === item)?.defaultConsumptionUnit : null) ?? baseUnitOf(item, items);
}

/**
 * The draft with the names that were typed and not picked: each is the item called so, or a new one. The unit of such a
 * new one is always asked for, also of what is made, so that no item is added that the user has not seen as new.
 */
export function settled(draft: RecipeDraft, items: readonly StockItem[]): RecipeDraft {
  const settle = (amount: AmountDraft, unitOf: typeof baseUnitOf): AmountDraft => {
    if (amount.typed === '') {
      return amount;
    }
    const newName = normalizeName(amount.typed);
    const current = pickedName(amount.item, items);
    if (current !== null && sameName(current, newName)) {
      return { ...amount, typed: '' };
    }
    const item = newName === '' ? null : (items.find((x) => sameName(x.name, newName))?.id ?? { newName });
    return { ...amount, typed: '', item, unit: item === null ? null : unitOf(item, items) };
  };
  return {
    ...draft,
    lines: draft.lines.map((line) => ({ ...settle(line, usualUnitOf), key: line.key })),
    product: settle(draft.product, baseUnitOf),
  };
}

function isSame(a: PickedItem | null, b: PickedItem | null, items: readonly StockItem[]): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return a === b;
  }
  const names = [pickedName(a, items), pickedName(b, items)];
  return names[0] !== null && names[1] !== null && sameName(names[0], names[1]);
}

/** What InventoryService would refuse about the item and its unit, with the items as they are now. */
function itemProblems({ item, unit }: AmountDraft, items: readonly StockItem[], texts: Texts): AmountProblems {
  const { t } = texts;
  if (item === null) {
    return { item: t('inventory.recipes.itemMissing') };
  }
  const name = pickedName(item, items);
  if (name === null) {
    return { item: t('inventory.recipes.itemGone') };
  }
  if (unit === null) {
    return { unit: t('inventory.recipes.unitMissing') };
  }
  const allowed = unitsOf(item, items);
  return (allowed as readonly string[]).includes(unit) ? {} : { unit: describeUnitRefusal(name, unit, allowed, texts) };
}

function quantityProblem(quantity: string, { t }: Texts): string | undefined {
  const parsed = parseAmount(quantity, null);
  return !parsed.ok ? t(parsed.error) : parsed.amount === null ? t('inventory.quantityMissing') : undefined;
}

/** Everything that is wrong, or null when the recipe can be sent. */
export function problemsOf(draft: RecipeDraft, items: readonly StockItem[], texts: Texts): RecipeProblems | null {
  const { t } = texts;
  const { product, mode } = draft;
  const problems = (amount: AmountDraft): AmountProblems => {
    const quantity = quantityProblem(amount.quantity, texts);
    return { ...itemProblems(amount, items, texts), ...(quantity !== undefined && { quantity }) };
  };
  const lines = new Map(
    usedLines(draft)
      .map((line): [number, AmountProblems] => [
        line.key,
        {
          ...problems(line),
          ...(isSame(line.item, product.item, items) && {
            item: t('inventory.recipes.itself', { name: pickedName(line.item, items) ?? '' }),
          }),
        },
      ])
      .filter(([, found]) => Object.keys(found).length > 0),
  );
  const ofProduct = product.item === null ? {} : problems(product);
  const servings = draft.servings.trim();
  const found: RecipeProblems = {
    lines,
    ...(normalizeName(draft.name) === '' && { name: t('common.nameMissing') }),
    ...((!servingsPattern.test(servings) || Number(servings) < 1) && { servings: t('inventory.recipe.servingsWrong') }),
    ...(Object.keys(ofProduct).length > 0 && { product: ofProduct }),
    ...(product.item !== null && mode === null && { mode: t('inventory.recipes.mode.missing') }),
  };
  return lines.size === 0 && Object.keys(found).length === 1 ? null : found;
}

/** The items the recipe names that have to be added first, each once, with the unit they are counted in. */
export function newItemsOf(draft: RecipeDraft): { readonly name: string; readonly unit: Unit }[] {
  const found = new Map<string, { name: string; unit: Unit }>();
  for (const { item, unit } of [...usedLines(draft), draft.product]) {
    if (item !== null && typeof item === 'object' && !found.has(nameKey(item.newName))) {
      found.set(nameKey(item.newName), { name: item.newName, unit: units.find((x) => x === unit) ?? 'pcs' });
    }
  }
  return [...found.values()];
}

/** The draft with the items that have been added in place of their names. */
export function withItems(draft: RecipeDraft, items: readonly StockItem[]): RecipeDraft {
  const known = (item: PickedItem | null): PickedItem | null =>
    item !== null && typeof item === 'object' ? (items.find((x) => sameName(x.name, item.newName))?.id ?? item) : item;
  return {
    ...draft,
    lines: draft.lines.map((line) => ({ ...line, item: known(line.item) })),
    product: { ...draft.product, item: known(draft.product.item) },
  };
}

/** For a draft without problems and without new items. */
export function lineOf({ item, quantity, unit }: AmountDraft): ConsumptionLine {
  const parsed = parseAmount(quantity, null);
  if (typeof item !== 'number' || unit === null || !parsed.ok || parsed.amount === null) {
    throw new Error('Not checked');
  }
  return { itemId: item, quantity: parsed.amount.quantity, unit };
}
