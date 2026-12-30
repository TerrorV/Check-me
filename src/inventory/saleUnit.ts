import type { Unit } from '../store/types';
import type { StockItem } from './client';

/** What one tap on plus or minus is: nobody sells flour by the gram. */
export const stepOf = (unit: string): number => (unit === 'g' || unit === 'ml' ? 100 : 1);

/** The unit something is mostly sold in. */
export function usualUnit({ defaultConsumptionUnit, baseUnit, allowedUnits }: StockItem): Unit {
  return [defaultConsumptionUnit, baseUnit].find((unit) => unit !== null && allowedUnits.includes(unit)) ?? allowedUnits[0];
}
