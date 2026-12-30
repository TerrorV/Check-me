// What a recipe says, in the active language (InventoryService PLAN D20).
import type { Texts } from '../i18n/messages';
import type { Recipe, StockItem } from './client';
import { formatQuantity } from './stockFormat';

function nameOf(itemId: number, items: readonly StockItem[], { t }: Texts): string {
  return items.find((item) => item.id === itemId)?.name ?? t('inventory.itemNumber', { id: String(itemId) });
}

/** "Flour 500 g, Eggs 2 pcs". */
export function describeLines({ lines }: Recipe, items: readonly StockItem[], texts: Texts): string {
  return lines.length === 0
    ? texts.t('inventory.recipes.noLines')
    : lines.map((line) => `${nameOf(line.itemId, items, texts)} ${formatQuantity(line.quantity, line.unit, texts)}`).join(', ');
}

/** "Makes Muffin: 12 pcs · made ahead, for stock"; null when it makes nothing in particular. */
export function describeProduct({ product }: Recipe, items: readonly StockItem[], texts: Texts): string | null {
  if (product === null) {
    return null;
  }
  const made = { name: nameOf(product.itemId, items, texts), amount: formatQuantity(product.quantity, product.unit, texts) };
  return `${texts.t('inventory.recipes.makes', made)} · ${texts.t(`inventory.recipes.is.${product.mode}`)}`;
}
