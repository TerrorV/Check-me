import type { Texts } from '../../../i18n/messages';
import { unitText } from '../../../inventory/stockFormat';
import type { TranslateStock } from '../stockTexts';
import type { RowProblem } from './checked';
import type { RowText } from './columns';

/** What is wrong with a cell, in a sentence. */
export function problemText({ field, reason }: RowProblem, text: RowText, texts: Texts, t: TranslateStock): string {
  const value = text[field];
  switch (reason) {
    case 'missing':
      return t('stock.wrong.missing');
    case 'tooLong':
      return t('stock.wrong.tooLong');
    case 'repeated':
      return t('stock.wrong.repeated');
    case 'ambiguous':
      return t('stock.wrong.ambiguous');
    case 'unknownUnit':
      return t('stock.wrong.unknownUnit', { value, units: texts.formatChoice((['pcs', 'g', 'kg', 'ml', 'l'] as const).map((unit) => unitText(unit, 2, texts))) });
    case 'unitNotAllowed':
      return t('stock.wrong.unitNotAllowed');
    case 'invalidNumber':
      return t(field === 'price' ? 'stock.wrong.price' : 'stock.wrong.amount', { value });
  }
}
