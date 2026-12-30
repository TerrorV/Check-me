import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { InventoryApi, InventoryFailure, ReorderSuggestion, StockItem } from './client';
import { describeFailure } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { describeReorder } from './reorderFormat';
import { inventoryHash } from './route';
import { SuggestionCard } from './SuggestionCard';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly suggestions: readonly ReorderSuggestion[]; readonly items: readonly StockItem[] };

type Notice = { readonly severity: 'success' | 'info'; readonly text: string };

async function loadAll(api: InventoryApi): Promise<Load> {
  const [suggestions, items] = await Promise.all([api.getReorderSuggestions(), api.getItems()]);
  if (!suggestions.ok) {
    return { kind: 'failed', failure: suggestions };
  }
  if (!items.ok) {
    return { kind: 'failed', failure: items };
  }
  return { kind: 'ready', suggestions: suggestions.value, items: items.value };
}

/** Sections in the order they are shown; dismissed suggestions are not shown. */
const sections = ['suggested', 'queued', 'pushed'] as const;

/**
 * Reorder (InventoryService PLAN D10, INV-052): items that dropped to their reorder threshold. Accept puts the item on
 * the shopping list, dismiss drops the suggestion; each card also edits the item's threshold and mode.
 */
export function ReorderScreen({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const { t } = texts;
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
        <CircularProgress aria-label={t('inventory.reorder.loading')} />
      </Box>
    );
  }

  if (load.kind === 'failed') {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <ProblemAlert problem={describeFailure(load.failure, texts)} />
        <Box>
          <Button variant="outlined" onClick={reload}>
            {t('inventory.tryAgain')}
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
          {t('inventory.reorder.empty')}
        </Typography>
      ) : (
        sections.map((status) => {
          const title = t(`inventory.reorder.${status}`);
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
                      setNotice({ severity: 'success', text: t('inventory.reorder.saved', { state: describeReorder(saved, texts) }) });
                      reload();
                    }}
                    onItemGone={(gone) => {
                      setNotice({ severity: 'info', text: t('inventory.itemGone', { name: gone.name }) });
                      reload();
                    }}
                  />
                ))}
              </Stack>
            )
          );
        })
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Button href={inventoryHash('forecast')}>{t('inventory.forecast.title')}</Button>
        <Button
          onClick={() => {
            setNotice(null);
            reload();
          }}
        >
          {t('inventory.refresh')}
        </Button>
      </Box>
    </Stack>
  );
}
