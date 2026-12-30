// "How much is in a pack?": a line of a receipt gives a price only when its quantity can be measured in the unit of its item. Asked
// once, the answer is kept for the item (InventoryService PLAN D6).
import type { Texts } from '../i18n/messages';
import { parseAmount } from '../screens/amount';
import type { Unit } from '../store/types';
import type { InventoryFailure, StockItem, UnitConversion } from './client';
import { sameKind, type InsightsApi, type ItemPrice } from './insightsClient';

/** What is asked about: how much of the item one of these is. */
export type PackUnit = 'pcs' | 'kg' | 'l';

export interface PackDraft {
  readonly quantity: string;
  /** Null: not chosen yet. */
  readonly unit: Unit | null;
}

export interface PackProblems {
  readonly quantity?: string;
  readonly unit?: string;
}

/** How much was bought; without a unit it was packs or pieces, without a quantity one of them. */
export interface Bought {
  readonly quantity: number | null;
  readonly unit: Unit | null;
}

export const countedAs = ({ quantity, unit }: Bought): { readonly quantity: number; readonly unit: Unit } => ({ quantity: quantity ?? 1, unit: unit ?? 'pcs' });

/** What this is taken for with one tap, when only that keeps it from having a price: one pack, or so many. Null when nothing is missing, and while something has to be asked. */
export function missingAmount(bought: Bought, item: StockItem): ReturnType<typeof countedAs> | null {
  return (bought.quantity === null || bought.unit === null) && askedOf(bought, item) === null ? countedAs(bought) : null;
}

/** What has to be asked before this much of the item can have a price; null for nothing. */
export function askedOf(bought: Bought, item: StockItem): PackUnit | null {
  const { unit } = countedAs(bought);
  if (item.allowedUnits.includes(unit)) {
    return null;
  }
  return unit === 'pcs' ? unit : sameKind(unit).includes('kg') ? 'kg' : 'l';
}

/** Says on its receipt how much was bought, where the receipt does not; null when that went well or nothing had to be said. */
export async function noteAmount(api: InsightsApi, { line, quantity, unit }: ItemPrice): Promise<InventoryFailure | null> {
  if (line === null || (quantity !== null && unit !== null)) {
    return null;
  }
  const result = await api.changeReceipt(line.receiptId, { lines: [{ id: line.lineId, ...countedAs({ quantity, unit }) }] });
  return result.ok ? null : result;
}

/** The units of an answer. */
export const packUnits = (item: StockItem): readonly Unit[] => sameKind(item.baseUnit);

/** With two units to choose from, none is taken for granted: 1 g is no pack of flour. */
export function emptyPack(item: StockItem): PackDraft {
  const units = packUnits(item);
  return { quantity: '', unit: units.length === 1 ? units[0] : null };
}

const inSmallest: Readonly<Record<Unit, number>> = { pcs: 1, g: 1, kg: 1000, ml: 1, l: 1000 };

/** What the item is to know from then on, or what is wrong with the answer. */
export function readPack(asked: PackUnit, { quantity, unit }: PackDraft, item: StockItem, { t }: Texts): { readonly size: UnitConversion } | { readonly problems: PackProblems } {
  const parsed = parseAmount(quantity, null);
  const wrong = !parsed.ok ? t(parsed.error) : parsed.amount === null ? t('inventory.quantityMissing') : undefined;
  if (wrong !== undefined || unit === null || !parsed.ok || parsed.amount === null) {
    return { problems: { ...(wrong !== undefined && { quantity: wrong }), ...(unit === null && { unit: t('inventory.recipes.unitMissing') }) } };
  }
  // InventoryService takes 3 decimals: half a gram of something in kg is said of a thousand of them.
  const millionths = Math.round((parsed.amount.quantity * 1000 * inSmallest[unit] * 1000) / inSmallest[item.baseUnit]);
  const times = millionths % 1000 === 0 ? 1 : 1000;
  return { size: { unit: asked, unitAmount: times, baseAmount: (millionths * times) / 1_000_000 } };
}
