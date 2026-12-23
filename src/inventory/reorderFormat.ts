// Display helpers for reorder settings and suggestions (InventoryService PLAN D10, INV-050..052).
import type { Texts } from '../i18n/messages';
import type { ReorderSuggestion, StockItem } from './client';
import { formatQuantity } from './stockFormat';

/** "Milk goes on the shopping list by itself at or below 1 l." */
export function describeReorder({ name, baseUnit, reorderMode, reorderThreshold }: StockItem, texts: Texts): string {
  if (reorderMode === 'off' || reorderThreshold === null) {
    return texts.t('inventory.reorder.isOff', { name });
  }
  const level = formatQuantity(reorderThreshold, baseUnit, texts);
  return texts.t(reorderMode === 'auto' ? 'inventory.reorder.isAuto' : 'inventory.reorder.isSuggest', { name, level });
}

/** What InventoryService recorded about the last push (ReorderPusher), or null when none failed. */
function pushProblem({ lastPushError }: ReorderSuggestion, { t }: Texts): string | null {
  switch (lastPushError) {
    case null:
      return null;
    case 'source_unavailable':
      return t('inventory.reorder.push.unreachable');
    case 'list_not_found':
      return t('inventory.reorder.push.noList');
    case 'invalid_request':
      return t('inventory.reorder.push.refused');
    default:
      return t('inventory.reorder.push.other', { code: lastPushError });
  }
}

/** Why a queued suggestion is not on the list yet, on its own card. */
export function queuedReason(suggestion: ReorderSuggestion, texts: Texts): string {
  const reason = pushProblem(suggestion, texts);
  return reason === null ? texts.t('inventory.reorder.waiting') : texts.t('inventory.reorder.notYet', { reason });
}

/** The same with the item's name, after an accept that did not reach the list. */
export function queuedMessage(suggestion: ReorderSuggestion, texts: Texts): string {
  const { name } = suggestion;
  const reason = pushProblem(suggestion, texts);
  return reason === null ? texts.t('inventory.reorder.isQueued', { name }) : texts.t('inventory.reorder.itemNotYet', { name, reason });
}
