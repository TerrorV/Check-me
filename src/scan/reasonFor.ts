import type { Texts } from '../i18n/messages';
import { sameName } from '../store/applyOp';
import type { Item } from '../store/types';
import { sameBarcode } from './barcode';
import type { Unresolved } from './useTicking';

/** Why a barcode ticks nothing off by itself; null for one that is simply new. */
export function reasonFor({ barcode, candidates, knownName }: Unresolved, items: readonly Item[], { t }: Texts): string | null {
  if (candidates.length > 1) {
    return t('scan.reason.several');
  }
  if (candidates.length === 1) {
    return t('scan.reason.undone', { name: candidates[0].name });
  }
  const got = items.find(
    (item) =>
      item.state === 'done' &&
      ((item.barcode !== undefined && sameBarcode(item.barcode, barcode)) || (knownName !== null && sameName(item.name, knownName))),
  );
  if (got !== undefined) {
    return t('scan.reason.done', { name: got.name });
  }
  return knownName === null ? null : t('scan.reason.notOnList', { name: knownName });
}
