import { gtin14 } from '../scan/barcode';
import { nameKey } from '../store/applyOp';
import type { Item } from '../store/types';
import type { Section, StoreContent } from './types';

export interface ItemGroup {
  /** Null: the items whose place in the store is not known. */
  readonly section: Section | null;
  readonly items: readonly Item[];
}

/**
 * The items by section, in walking order and without empty sections; the ones without a place come last. An item's
 * place is that of its barcode, else that of its name (stores-v2.md rule 6). Within a group the items keep their order.
 */
export function groupItems({ sections, placements }: StoreContent, items: readonly Item[]): readonly ItemGroup[] {
  const byName = new Map(placements.map((x) => [nameKey(x.name), x.sectionId]));
  const byBarcode = new Map<string, string>();
  for (const { barcode, sectionId } of placements) {
    if (barcode !== undefined) {
      byBarcode.set(barcode, sectionId);
    }
  }
  // The same number written with more or fewer zeros in front is found too, but the very same one wins.
  for (const { barcode, sectionId } of placements) {
    if (barcode !== undefined && !byBarcode.has(gtin14(barcode))) {
      byBarcode.set(gtin14(barcode), sectionId);
    }
  }
  const placeOf = ({ name, barcode }: Item): string | undefined =>
    (barcode === undefined ? undefined : (byBarcode.get(barcode) ?? byBarcode.get(gtin14(barcode)))) ?? byName.get(nameKey(name));

  const bySection = new Map<string, Item[]>(sections.map((section) => [section.id, []]));
  const unsorted: Item[] = [];
  for (const item of items) {
    const sectionId = placeOf(item);
    ((sectionId === undefined ? undefined : bySection.get(sectionId)) ?? unsorted).push(item);
  }
  return [
    ...sections.map((section): ItemGroup => ({ section, items: bySection.get(section.id) ?? [] })),
    { section: null, items: unsorted },
  ].filter((group) => group.items.length > 0);
}
