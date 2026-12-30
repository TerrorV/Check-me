import { formatQuantity } from '../../inventory/stockFormat';
import type { Texts } from '../../i18n/messages';

/** An amount beside the name of a product: "12", where pieces go without saying, or "300 g". */
export function amountText(quantity: number, unit: string, texts: Texts): string {
  return unit === 'pcs' ? texts.formatNumber(quantity) : formatQuantity(quantity, unit, texts);
}
