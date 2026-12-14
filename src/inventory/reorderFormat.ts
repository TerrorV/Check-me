// Display helpers for reorder settings and suggestions (InventoryService PLAN D10, INV-050..052).
import type { ReorderMode, ReorderSuggestion, StockItem } from './client';
import { formatStock } from './stockFormat';

export const modeLabels: Record<ReorderMode, string> = { off: 'Off', suggest: 'Suggest', auto: 'Auto' };

/** "Milk goes on the shopping list by itself at or below 1 l." */
export function describeReorder(item: StockItem): string {
  if (item.reorderMode === 'off' || item.reorderThreshold === null) {
    return `Reorder is off for ${item.name}.`;
  }
  const level = formatStock(item.reorderThreshold, item.baseUnit);
  return item.reorderMode === 'auto'
    ? `${item.name} goes on the shopping list by itself at or below ${level}.`
    : `${item.name} is suggested for the shopping list at or below ${level}.`;
}

/** `lastPushError` codes InventoryService records (ReorderPusher). */
const pushErrors: Record<string, string> = {
  source_unavailable: 'the shopping list could not be reached',
  list_not_found: "InventoryService's shopping list was not found",
  invalid_request: 'the shopping list refused it',
};

/** Why a queued suggestion is not on the list yet, as a sentence. */
export function queuedReason(suggestion: ReorderSuggestion): string {
  if (suggestion.lastPushError !== null) {
    const reason = pushErrors[suggestion.lastPushError] ?? `the shopping list answered ${suggestion.lastPushError}`;
    return `Not on the shopping list yet: ${reason}. InventoryService tries again on its next round.`;
  }
  return 'Waiting for InventoryService to put it on the shopping list.';
}
