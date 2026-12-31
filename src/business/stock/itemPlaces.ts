// Where things are kept, by the names a user types.
import type { InventoryApi, InventoryResult, StockLocation } from '../../inventory/client';
import { createStockApi } from './stockClient';

/** As InventoryService takes it. */
export const maxPlaceName = 200;

const keyOf = (name: string): string => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/** Each once, without what is empty. */
export const placeNames = (typed: readonly string[]): readonly string[] => [...new Map(typed.filter((name) => name.trim() !== '').map((name) => [keyOf(name), name.trim()])).values()];

/** The places with these names. One that is not there yet is made. */
export async function findOrMakePlaces(api: InventoryApi, names: readonly string[]): Promise<InventoryResult<readonly StockLocation[]>> {
  const known = await api.getLocations(); // as they are now: another device may have made it
  if (!known.ok) {
    return known;
  }
  const places: StockLocation[] = [];
  for (const name of placeNames(names)) {
    const found = known.value.find((place) => keyOf(place.name) === keyOf(name));
    if (found !== undefined) {
      places.push(found);
      continue;
    }
    const made = await api.insights(createStockApi).createPlace(name);
    if (!made.ok) {
      return made;
    }
    places.push(made.value);
  }
  return { ok: true, value: places };
}

/** The names of all places the items are kept in, to choose from. */
export const placesOf = (items: readonly { readonly locations: readonly StockLocation[] }[]): readonly string[] =>
  [...new Set(items.flatMap(({ locations }) => locations.map(({ name }) => name)))].sort((a, b) => a.localeCompare(b));
