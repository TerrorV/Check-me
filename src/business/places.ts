// The places of the portal and their addresses: `#/today`, `#/sell` and so on.
import type { Role } from '../account/api';

export const placeIds = ['today', 'sell', 'make', 'stock', 'money', 'team'] as const;

export type PlaceId = (typeof placeIds)[number];

/** Staff sell and make; they see no money (PLAN.md D35). The server refuses it too: this only hides what would not open. */
export function placesFor(role: Role): readonly PlaceId[] {
  return role === 'staff' ? placeIds.filter((id) => id !== 'money') : placeIds;
}

export function placeHash(id: PlaceId): string {
  return `#/${id}`;
}

const partsOf = (hash: string): readonly string[] => hash.replace(/^#\/?/, '').split('/');

/** The place of an address; “Today” for one there is not, or not for this role. */
export function placeFromHash(hash: string, role: Role): PlaceId {
  const [id] = partsOf(hash);
  return placesFor(role).find((x) => x === id) ?? 'today';
}

/** The last sales and batches, reached from Sell and from Make: `#/sell/last`. */
export function lastHash(id: 'sell' | 'make'): string {
  return `${placeHash(id)}/last`;
}

export function isLastHash(hash: string): boolean {
  const [id, page] = partsOf(hash);
  return (id === 'sell' || id === 'make') && page === 'last';
}

/** What is open in Stock besides the tables: an item at the side, a spreadsheet that is brought in, or what is to be put away. */
export type StockDetail = number | 'import' | 'putaway' | null;

export const importHash = '#/stock/import';
export const putAwayHash = '#/stock/putaway';

export const itemHash = (itemId: number): string => `${placeHash('stock')}/${itemId}`;

export function stockDetail(hash: string): StockDetail {
  const [id, detail = ''] = partsOf(hash);
  return id !== 'stock' ? null : detail === 'import' || detail === 'putaway' ? detail : /^[1-9]\d{0,8}$/.test(detail) ? Number(detail) : null;
}

/** The parts of Money, each with an address of its own: what is left of the sales is where it begins. */
export const moneyParts = ['sales', 'spending', 'files'] as const;

export type MoneyPart = (typeof moneyParts)[number];

export const moneyHash = (part: MoneyPart): string => (part === 'sales' ? placeHash('money') : `${placeHash('money')}/${part}`);

export function moneyPart(hash: string): MoneyPart {
  const [id, part] = partsOf(hash);
  return (id === 'money' ? moneyParts.find((x) => x === part) : undefined) ?? 'sales';
}
