import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { describeFailure, type InventoryApi, type ReorderSuggestion, type StockItem } from './client';
import { ReorderSettingsForm } from './ReorderSettingsForm';
import { queuedReason } from './reorderFormat';
import { formatQuantity, formatStock } from './stockFormat';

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const { name, status } = suggestion;
  const titleId = `suggestion-${suggestion.id}-title`;

  /** A 404 or 409: the suggestion is no longer what this card shows. */
  const conflict = (result: Extract<Awaited<ReturnType<InventoryApi['acceptReorderSuggestion']>>, { ok: false }>): boolean => {
    if (result.status === 404) {
      onGone(suggestion, `The suggestion for ${name} is no longer in InventoryService.`);
      return true;
    }
    if (result.status !== 409) {
      return false;
    }
    if (result.suggestionStatus === 'pushed') {
      onChange({ ...suggestion, status: 'pushed', lastPushError: null }, { severity: 'info', text: `${name} is already on the shopping list.` });
    } else if (result.suggestionStatus === 'dismissed') {
      onGone(suggestion, `${name} was dismissed elsewhere.`);
    } else {
      onGone(suggestion, `${name} is back above its reorder threshold. Nothing to reorder.`);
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
        onChange(answered, { severity: 'success', text: `${name} is on the shopping list.` });
      } else if (answered.lastPushError !== null) {
        onChange(answered, { severity: 'info', text: `${name}: ${queuedReason(answered)}` });
      } else {
        onChange(answered, {
          severity: 'info',
          text: `${name} is queued for the shopping list. InventoryService adds it once its shopping list is set up.`,
        });
      }
      return;
    }
    if (!conflict(result)) {
      setError(describeFailure(result));
    }
  };

  const dismiss = async (): Promise<void> => {
    setError(null);
    setBusy(true);
    const result = await api.dismissReorderSuggestion(suggestion.id);
    setBusy(false);
    if (result.ok) {
      onGone(suggestion, `Dismissed ${name}. It is suggested again after its stock goes back above the threshold and drops again.`);
      return;
    }
    if (!conflict(result)) {
      setError(describeFailure(result));
    }
  };

  const ranLow = `Ran low at ${formatQuantity(suggestion.amount, suggestion.baseUnit)}; reorder at or below ${formatQuantity(suggestion.threshold, suggestion.baseUnit)}.`;

  return (
    <Card variant="outlined" component="section" aria-labelledby={titleId}>
      <CardContent sx={{ pb: 1 }}>
        <Typography id={titleId} variant="h6" component="h3">
          {name}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {ranLow}
          {item !== undefined && ` Now ${formatStock(item.amount, item.baseUnit)} in stock.`}
        </Typography>
        {status === 'queued' && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {queuedReason(suggestion)}
          </Typography>
        )}
        {status === 'pushed' && (
          <Typography variant="body2" sx={{ mt: 1 }}>
            On the shopping list. This clears once the stock is back above the threshold.
          </Typography>
        )}
        {error !== null && (
          <Alert severity="error" sx={{ mt: 1 }}>
            {error}
          </Alert>
        )}
      </CardContent>
      <CardActions disableSpacing sx={{ flexWrap: 'wrap', gap: 1, px: 2, pb: 2 }}>
        {status === 'suggested' && (
          <Button variant="contained" disabled={busy} onClick={() => void accept()}>
            Add to shopping list
          </Button>
        )}
        {status === 'queued' && (
          <Button variant="outlined" disabled={busy} onClick={() => void accept()}>
            Try again
          </Button>
        )}
        {(status === 'suggested' || status === 'queued') && (
          <Button disabled={busy} onClick={() => void dismiss()}>
            Dismiss
          </Button>
        )}
        {item !== undefined && (
          <Button aria-expanded={editing} onClick={() => setEditing((open) => !open)} sx={{ ml: 'auto' }}>
            {editing ? 'Close settings' : 'Threshold'}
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
