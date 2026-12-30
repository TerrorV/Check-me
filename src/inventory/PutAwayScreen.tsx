import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Unit } from '../store/types';
import type { IntakeEntry, InventoryApi, InventoryFailure, StockItem, StockLocation } from './client';
import { createReadLastSpan } from './expiry';
import { describeFailure } from './failures';
import { IntakeCard } from './IntakeCard';
import { ProblemAlert } from './ProblemAlert';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | {
      readonly kind: 'ready';
      readonly entries: readonly IntakeEntry[];
      readonly items: readonly StockItem[];
      readonly locations: readonly StockLocation[];
      /** InventoryService keeps a best-before date for each purchase; one from before INV-113 would drop it without a word. */
      readonly keepsDates: boolean;
    };

async function loadAll(api: InventoryApi): Promise<Load> {
  const [entries, items, locations] = await Promise.all([api.getPendingIntake(), api.getItems(), api.getLocations()]);
  if (!entries.ok) {
    return { kind: 'failed', failure: entries };
  }
  if (!items.ok) {
    return { kind: 'failed', failure: items };
  }
  if (!locations.ok) {
    return { kind: 'failed', failure: locations };
  }
  // Items tell; while there are none, the call for what expires does.
  const keepsDates = items.value.length > 0 ? items.value.some(({ portions }) => portions !== undefined) : entries.value.length > 0 && (await api.getExpiring()).ok;
  return { kind: 'ready', entries: entries.value, items: items.value, locations: locations.value, keepsDates };
}

/** Pending intake (purchases ticked off on the shopping list): assign each to an item with locations, or dismiss it. */
export function PutAwayScreen({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const { t } = texts;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const readLastSpan = useMemo(() => createReadLastSpan(api), [api]);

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

  const reload = (): void => {
    setLoad({ kind: 'loading' });
    setNotice(null);
    setAttempt((n) => n + 1);
  };

  const done = (entry: IntakeEntry, message: string): void => {
    setNotice(message);
    setLoad((current) =>
      current.kind === 'ready' ? { ...current, entries: current.entries.filter((e) => e.id !== entry.id) } : current,
    );
    // An assignment can create an item or add locations to one: take the server's view.
    void api.getItems().then((items) => {
      if (items.ok) {
        setLoad((current) => (current.kind === 'ready' ? { ...current, items: items.value } : current));
      }
    });
  };

  const narrowUnits = (itemId: number, allowed: readonly Unit[]): void => {
    setLoad((current) =>
      current.kind === 'ready'
        ? {
            ...current,
            items: current.items.map((item) => (item.id === itemId ? { ...item, allowedUnits: allowed } : item)),
          }
        : current,
    );
  };

  const addItem = (found: StockItem): void => {
    setLoad((current) =>
      current.kind === 'ready'
        ? { ...current, items: [...current.items.filter((item) => item.id !== found.id), found] }
        : current,
    );
  };

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('inventory.intake.loading')} />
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

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && (
        <Alert severity="success" role="status" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {load.entries.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          {t('inventory.intake.empty')}
        </Typography>
      ) : (
        load.entries.map((entry) => (
          <IntakeCard
            key={entry.id}
            entry={entry}
            items={load.items}
            locations={load.locations}
            api={api}
            readLastSpan={load.keepsDates ? readLastSpan : null}
            onDone={done}
            onAllowedUnits={narrowUnits}
            onItemFound={addItem}
          />
        ))
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <Button onClick={reload}>{t('inventory.refresh')}</Button>
      </Box>
    </Stack>
  );
}
