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
import { ConnectLists, type ListConnection } from './ConnectLists';
import { createReadLastSpan, keepsDates } from './expiry';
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
      /** InventoryService keeps a best-before date for each purchase. */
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
  const isDated = entries.value.length > 0 && (await keepsDates(api, items.value));
  return { kind: 'ready', entries: entries.value, items: items.value, locations: locations.value, keepsDates: isDated };
}

interface PutAwayScreenProps {
  readonly api: InventoryApi;
  /** What the page is called on which something is put in by hand. */
  readonly stockPage: string;
  /** The lists that can be connected; undefined where the lists are not known to the app, as without accounts. */
  readonly connection?: ListConnection;
  /** Staff of a business: they put away what is in stock already, and can connect no list. */
  readonly isStaff?: boolean;
  /** Something was put away. */
  readonly onChanged?: () => void;
}

/**
 * Pending intake (purchases ticked off on the shopping list): assign each to an item with locations, or dismiss it. While
 * no list is connected, so that nothing arrives, the lists are there to connect one.
 */
export function PutAwayScreen({ api, stockPage, connection, isStaff = false, onChanged }: PutAwayScreenProps) {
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
    onChanged?.();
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

  const lists = connection?.lists ?? null;
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && (
        <Alert severity="success" role="status" onClose={() => setNotice(null)} sx={{ overflowWrap: 'anywhere' }}>
          {notice}
        </Alert>
      )}
      {connection !== undefined && lists !== null && !lists.some((list) => list.feedsInventory) && (
        <ConnectLists lists={lists} connection={connection} onConnected={(name) => setNotice(t('inventory.connect.done', { name, refresh: t('inventory.refresh') }))} />
      )}
      {load.entries.length === 0 ? (
        <Stack spacing={1} sx={{ textAlign: 'center', py: 2 }}>
          <Typography>{t('inventory.intake.empty')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {isStaff ? t('inventory.connect.ask') : t('inventory.intake.how', { add: t('inventory.add'), stock: stockPage })}
          </Typography>
        </Stack>
      ) : (
        load.entries.map((entry) => (
          <IntakeCard
            key={entry.id}
            entry={entry}
            items={load.items}
            locations={load.locations}
            api={api}
            readLastSpan={load.keepsDates ? readLastSpan : null}
            isStaff={isStaff}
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
