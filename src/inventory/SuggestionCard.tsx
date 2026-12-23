import { useState } from 'react';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { InventoryApi, InventoryFailure, ReorderSuggestion, StockItem } from './client';
import { describeFailure, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { ReorderSettingsForm } from './ReorderSettingsForm';
import { queuedMessage, queuedReason } from './reorderFormat';
import { formatQuantity } from './stockFormat';

interface SuggestionCardProps {
  readonly suggestion: ReorderSuggestion;
  /** The item now, when InventoryService still has it. */
  readonly item: StockItem | undefined;
  readonly api: InventoryApi;
  /** InventoryService answered the suggestion as it is now (accepted, pushed or still queued). */
  readonly onChange: (suggestion: ReorderSuggestion, message: { readonly severity: 'success' | 'info'; readonly text: string }) => void;
  /** The suggestion left the open ones (dismissed, closed or gone); `message` says why. */
  readonly onGone: (suggestion: ReorderSuggestion, message: string) => void;
  /** The item's reorder settings were saved here. */
  readonly onSettings: (item: StockItem) => void;
  /** The item is gone from InventoryService. */
  readonly onItemGone: (item: StockItem) => void;
}

/** One item that ran low: add it to the shopping list, dismiss it, or change its threshold and mode. */
export function SuggestionCard({ suggestion, item, api, onChange, onGone, onSettings, onItemGone }: SuggestionCardProps) {
  const texts = useTexts();
  const { t } = texts;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Problem | null>(null);
  const [editing, setEditing] = useState(false);
  const { name, status } = suggestion;
  const titleId = `suggestion-${suggestion.id}-title`;

  /** A 404 or 409: the suggestion is no longer what this card shows. */
  const conflict = (result: InventoryFailure): boolean => {
    if (result.status === 404) {
      onGone(suggestion, t('inventory.reorder.gone', { name }));
      return true;
    }
    if (result.status !== 409) {
      return false;
    }
    if (result.suggestionStatus === 'pushed') {
      onChange(
        { ...suggestion, status: 'pushed', lastPushError: null },
        { severity: 'info', text: t('inventory.reorder.alreadyAdded', { name }) },
      );
    } else if (result.suggestionStatus === 'dismissed') {
      onGone(suggestion, t('inventory.reorder.wasDismissed', { name }));
    } else {
      onGone(suggestion, t('inventory.reorder.closed', { name }));
    }
    return true;
  };

  const accept = async (): Promise<void> => {
    setError(null);
    setBusy(true);
    const result = await api.acceptReorderSuggestion(suggestion.id);
    setBusy(false);
    if (result.ok) {
      const answered = result.value;
      if (answered.status === 'pushed') {
        onChange(answered, { severity: 'success', text: t('inventory.reorder.added', { name }) });
      } else {
        onChange(answered, { severity: 'info', text: queuedMessage(answered, texts) });
      }
      return;
    }
    if (!conflict(result)) {
      setError(describeFailure(result, texts));
    }
  };

  const dismiss = async (): Promise<void> => {
    setError(null);
    setBusy(true);
    const result = await api.dismissReorderSuggestion(suggestion.id);
    setBusy(false);
    if (result.ok) {
      onGone(suggestion, t('inventory.reorder.dismissed', { name }));
      return;
    }
    if (!conflict(result)) {
      setError(describeFailure(result, texts));
    }
  };

  const ranLow = t('inventory.reorder.ranLow', {
    amount: formatQuantity(suggestion.amount, suggestion.baseUnit, texts),
    threshold: formatQuantity(suggestion.threshold, suggestion.baseUnit, texts),
  });

  return (
    <Card variant="outlined" component="section" aria-labelledby={titleId}>
      <CardContent sx={{ pb: 1 }}>
        <Typography id={titleId} variant="h6" component="h3">
          {name}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {ranLow}
          {item !== undefined && ` ${t('inventory.reorder.now', { stock: formatQuantity(item.amount, item.baseUnit, texts) })}`}
        </Typography>
        {status === 'queued' && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {queuedReason(suggestion, texts)}
          </Typography>
        )}
        {status === 'pushed' && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t('inventory.reorder.clears')}
          </Typography>
        )}
        {error !== null && <ProblemAlert problem={error} sx={{ mt: 1 }} />}
      </CardContent>
      <CardActions disableSpacing sx={{ flexWrap: 'wrap', gap: 1, px: 2, pb: 2 }}>
        {status === 'suggested' && (
          <Button variant="contained" disabled={busy} onClick={() => void accept()}>
            {t('inventory.reorder.accept')}
          </Button>
        )}
        {status === 'queued' && (
          <Button variant="outlined" disabled={busy} onClick={() => void accept()}>
            {t('inventory.tryAgain')}
          </Button>
        )}
        {(status === 'suggested' || status === 'queued') && (
          <Button disabled={busy} onClick={() => void dismiss()}>
            {t('inventory.dismiss')}
          </Button>
        )}
        {item !== undefined && (
          <Button aria-expanded={editing} onClick={() => setEditing((open) => !open)} sx={{ ml: 'auto' }}>
            {t(editing ? 'inventory.reorder.closeSettings' : 'inventory.reorder.openSettings')}
          </Button>
        )}
      </CardActions>
      {item !== undefined && (
        <Collapse in={editing} unmountOnExit>
          <Divider />
          <CardContent>
            <ReorderSettingsForm
              item={item}
              api={api}
              onSaved={(saved) => {
                setEditing(false);
                onSettings(saved);
              }}
              onGone={() => onItemGone(item)}
            />
          </CardContent>
        </Collapse>
      )}
    </Card>
  );
}
