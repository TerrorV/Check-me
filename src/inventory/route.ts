// Inventory pages live under `#/inventory`; list share links stay `#/l/{id}` (routing/shareLink.ts).

export type InventoryPage = 'putAway' | 'stock' | 'deductions' | 'reorder' | 'recipes' | 'sales' | 'basket' | 'insights' | 'forecast' | 'settings' | 'recognition';

const hashes: Record<InventoryPage, string> = {
  putAway: '#/inventory',
  stock: '#/inventory/stock',
  deductions: '#/inventory/deductions',
  reorder: '#/inventory/reorder',
  recipes: '#/inventory/recipes',
  sales: '#/inventory/sales',
  basket: '#/inventory/basket',
  insights: '#/inventory/insights',
  forecast: '#/inventory/forecast',
  settings: '#/inventory/settings',
  recognition: '#/inventory/recognition',
};

export function inventoryHash(page: InventoryPage): string {
  return hashes[page];
}

/** An item on the page "Stock", `#/inventory/stock/{id}`. */
export function stockItemHash(itemId: number): string {
  return `${hashes.stock}/${itemId}`;
}

/** The item in such a hash, or null. */
export function itemOfStock(hash: string): number | null {
  const [, id] = /\/stock\/(\d+)$/.exec(hash) ?? [];
  return id === undefined ? null : Number(id);
}

/** The inventory page in a location hash, or null when the hash is not an inventory route. */
export function inventoryPageFromHash(hash: string): InventoryPage | null {
  const path = hash.replace(/\/+(\d*|spending)$/, ''); // "Stock" and "Insights" can have the ID of an item behind it
  const page = (Object.keys(hashes) as InventoryPage[]).find((x) => hashes[x] === path);
  // Settings of photo recognition; without the feature an unknown hash like any other.
  return page === undefined || (!__FEATURE_RECOGNITION__ && page === 'recognition') ? null : page;
}
