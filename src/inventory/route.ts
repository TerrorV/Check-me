// Inventory pages live under `#/inventory`; list share links stay `#/l/{id}` (routing/shareLink.ts).

export type InventoryPage = 'putAway' | 'stock' | 'deductions' | 'reorder' | 'recipes' | 'sales' | 'basket' | 'settings' | 'recognition';

const hashes: Record<InventoryPage, string> = {
  putAway: '#/inventory',
  stock: '#/inventory/stock',
  deductions: '#/inventory/deductions',
  reorder: '#/inventory/reorder',
  recipes: '#/inventory/recipes',
  sales: '#/inventory/sales',
  basket: '#/inventory/basket',
  settings: '#/inventory/settings',
  recognition: '#/inventory/recognition',
};

export function inventoryHash(page: InventoryPage): string {
  return hashes[page];
}

/** The inventory page in a location hash, or null when the hash is not an inventory route. */
export function inventoryPageFromHash(hash: string): InventoryPage | null {
  const path = hash.replace(/\/+$/, '');
  if (path === hashes.putAway) {
    return 'putAway';
  }
  if (path === hashes.stock) {
    return 'stock';
  }
  if (path === hashes.deductions) {
    return 'deductions';
  }
  if (path === hashes.reorder) {
    return 'reorder';
  }
  if (path === hashes.recipes) {
    return 'recipes';
  }
  if (path === hashes.sales) {
    return 'sales';
  }
  if (path === hashes.basket) {
    return 'basket';
  }
  if (path === hashes.settings) {
    return 'settings';
  }
  // Settings of photo recognition; without the feature an unknown hash like any other.
  if (__FEATURE_RECOGNITION__ && path === hashes.recognition) {
    return 'recognition';
  }
  return null;
}
