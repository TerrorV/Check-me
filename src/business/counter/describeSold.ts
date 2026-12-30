import { formatQuantity } from '../../inventory/stockFormat';
import type { Texts } from '../../i18n/messages';
import type { SoldLine } from './salesDb';

/** "Muffin 3 pcs, Latte 1 pcs", with the names it was sold under. */
export function describeSold(items: readonly SoldLine[], texts: Texts): string {
  return items.map(({ name, quantity, unit }) => `${name} ${formatQuantity(quantity, unit, texts)}`).join(', ');
}
