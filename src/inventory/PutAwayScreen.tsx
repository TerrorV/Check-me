import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Unit } from '../store/types';
import { describeFailure, type IntakeEntry, type InventoryApi, type StockItem, type StockLocation } from './client';
import { IntakeCard } from './IntakeCard';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | {
      readonly kind: 'ready';
      readonly entries: readonly IntakeEntry[];
      readonly items: readonly StockItem[];
      readonly locations: readonly StockLocation[];
    };

async function loadAll(api: InventoryApi): Promise<Load> {
  const [entries, items, locations] = await Promise.all([api.getPendingIntake(), api.getItems(), api.getLocations()]);
  if (!entries.ok) {
    return { kind: 'failed', message: describeFailure(entries) };
  }
  if (!items.ok) {
    return { kind: 'failed', message: describeFailure(items) };
  }
  if (!locations.ok) {
    return { kind: 'failed', message: describeFailure(locations) };
  }
  return { kind: 'ready', entries: entries.value, items: items.value, locations: locations.value };
}

/** Pending intake (purchases ticked off on the shopping list): assign each to an item with locations, or dismiss it. */
export function PutAwayScreen({ api }: { readonly api: InventoryApi }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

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
        <CircularProgress aria-label="Loading purchases" />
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

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && (
        <Alert severity="success" role="status" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {load.entries.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          Nothing to put away.
        </Typography>
      ) : (
        load.entries.map((entry) => (
          <IntakeCard
            key={entry.id}
            entry={entry}
            items={load.items}
            locations={load.locations}
            api={api}
            onDone={done}
            onAllowedUnits={narrowUnits}
            onItemFound={addItem}
          />
        ))
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <Button onClick={reload}>Refresh</Button>
      </Box>
    </Stack>
  );
}
