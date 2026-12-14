import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { describeFailure, type InventoryApi, type ReorderSuggestion, type ReorderSuggestionStatus, type StockItem } from './client';
import { describeReorder } from './reorderFormat';
import { SuggestionCard } from './SuggestionCard';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly suggestions: readonly ReorderSuggestion[]; readonly items: readonly StockItem[] };

type Notice = { readonly severity: 'success' | 'info'; readonly text: string };

async function loadAll(api: InventoryApi): Promise<Load> {
  const [suggestions, items] = await Promise.all([api.getReorderSuggestions(), api.getItems()]);
  if (!suggestions.ok) {
    return { kind: 'failed', message: describeFailure(suggestions) };
  }
  if (!items.ok) {
    return { kind: 'failed', message: describeFailure(items) };
  }
  return { kind: 'ready', suggestions: suggestions.value, items: items.value };
}

/** Sections in the order they are shown; dismissed suggestions are not shown. */
const sections: readonly { readonly status: ReorderSuggestionStatus; readonly title: string }[] = [
  { status: 'suggested', title: 'To decide' },
  { status: 'queued', title: 'Waiting for the shopping list' },
  { status: 'pushed', title: 'On the shopping list' },
];

/**
 * Reorder (InventoryService PLAN D10, INV-052): items that dropped to their reorder threshold. Accept puts the item on
 * the shopping list, dismiss drops the suggestion; each card also edits the item's threshold and mode.
 */
export function ReorderScreen({ api }: { readonly api: InventoryApi }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let live = true;
    void loadAll(api).then((result) => {
      if (live) {
        setLoad(result);
      }
    });
    return () => {
      live = false;
    };
  }, [api, attempt]);

  /** Loads again; a notice set just before stays. */
  const reload = (): void => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  const update = (change: (ready: Extract<Load, { kind: 'ready' }>) => Partial<Extract<Load, { kind: 'ready' }>>): void => {
    setLoad((current) => (current.kind === 'ready' ? { ...current, ...change(current) } : current));
  };

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label="Loading reorder suggestions" />
      </Box>
    );
  }

  if (load.kind === 'failed') {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <Alert severity="error">{load.message}</Alert>
        <Box>
          <Button variant="outlined" onClick={reload}>
            Try again
          </Button>
        </Box>
      </Stack>
    );
  }

  const items = new Map(load.items.map((item) => [item.id, item]));
  const shown = load.suggestions.filter((s) => s.status !== 'dismissed');

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && (
        <Alert severity={notice.severity} role="status" onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}
      {shown.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          Nothing to reorder. Items show up here when their stock drops to their reorder threshold; set one on the Stock
          tab.
        </Typography>
      ) : (
        sections.map(({ status, title }) => {
          const inSection = shown.filter((s) => s.status === status);
          return (
            inSection.length > 0 && (
              <Stack key={status} spacing={2} component="section" aria-label={title}>
                <Typography variant="subtitle1" component="h2">
                  {title}
                </Typography>
                {inSection.map((suggestion) => (
                  <SuggestionCard
                    key={suggestion.id}
                    suggestion={suggestion}
                    item={items.get(suggestion.itemId)}
                    api={api}
                    onChange={(changed, message) => {
                      setNotice(message);
                      update((ready) => ({ suggestions: ready.suggestions.map((s) => (s.id === changed.id ? changed : s)) }));
                    }}
                    onGone={(gone, message) => {
                      setNotice({ severity: 'info', text: message });
                      update((ready) => ({ suggestions: ready.suggestions.filter((s) => s.id !== gone.id) }));
                    }}
                    onSettings={(saved) => {
                      // A new threshold or mode can close this suggestion or open one for the item.
                      setNotice({ severity: 'success', text: `Saved. ${describeReorder(saved)}` });
                      reload();
                    }}
                    onItemGone={(gone) => {
                      setNotice({ severity: 'info', text: `${gone.name} is no longer in InventoryService.` });
                      reload();
                    }}
                  />
                ))}
              </Stack>
            )
          );
        })
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <Button
          onClick={() => {
            setNotice(null);
            reload();
          }}
        >
          Refresh
        </Button>
      </Box>
    </Stack>
  );
}
