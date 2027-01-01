import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SearchRounded from '@mui/icons-material/SearchRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi, InventoryFailure, StockItem } from './client';
import { AddToStock, type PhotoForList } from './AddToStock';
import { describeFailure } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { SellAndMake } from './SellAndMake';
import { inventoryHash, itemOfStock } from './route';
import { StockItemView } from './StockItemView';
import { formatQuantity, type LoadPeople } from './stockFormat';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly items: readonly StockItem[] };

/** Items whose name contains the search text (trimmed, any case), by name. */
function searchItems(items: readonly StockItem[], query: string): StockItem[] {
  const needle = query.trim().toLocaleLowerCase();
  return items
    .filter((item) => item.name.toLocaleLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name));
}

interface StockScreenProps {
  readonly api: InventoryApi;
  /** Who can have made a movement; undefined without accounts. */
  readonly loadPeople?: LoadPeople;
  /** For a photo of what was bought; null without a list that is connected. */
  readonly photo?: PhotoForList | null;
}

/** All items with their amount and locations; add one, search by name, and open one to record a movement or see its history. */
export function StockScreen({ api, loadPeople, photo = null }: StockScreenProps) {
  const texts = useTexts();
  const { t } = texts;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(() => itemOfStock(window.location.hash));
  const [notice, setNotice] = useState<{ readonly severity: 'info' | 'success'; readonly text: string } | null>(null);

  useEffect(() => {
    let live = true;
    void api.getItems().then((result) => {
      if (live) {
        setLoad(result.ok ? { kind: 'ready', items: result.value } : { kind: 'failed', failure: result });
      }
    });
    return () => {
      live = false;
    };
  }, [api, attempt]);

  const reload = (): void => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('inventory.stock.loading')} />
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

  const setItems = (items: readonly StockItem[]): void =>
    setLoad((current) => (current.kind === 'ready' ? { ...current, items } : current));
  /** What is on screen stays there meanwhile, and when there is no answer. */
  const refresh = (): void => {
    void api.getItems().then((result) => {
      if (result.ok) {
        setItems(result.value);
      }
    });
  };

  const closeItem = (): void => {
    setOpenId(null);
    if (itemOfStock(window.location.hash) !== null) {
      window.history.replaceState(null, '', inventoryHash('stock')); // else a reload would open the item again
    }
  };

  const open = openId === null ? undefined : load.items.find((item) => item.id === openId);
  if (open !== undefined) {
    return (
      <StockItemView
        item={open}
        items={load.items}
        api={api}
        loadPeople={loadPeople}
        onBack={closeItem}
        onChange={(changed) =>
          setLoad((current) =>
            current.kind === 'ready'
              ? { ...current, items: current.items.map((item) => (item.id === changed.id ? changed : item)) }
              : current,
          )
        }
        onItems={setItems}
        onStockChange={refresh}
        onGone={() => {
          closeItem();
          setNotice({ severity: 'info', text: t('inventory.itemGone', { name: open.name }) });
          reload();
        }}
      />
    );
  }

  const shown = searchItems(load.items, query);
  const isEmpty = load.items.length === 0;
  const added = (item: StockItem): void => {
    setItems([...load.items.filter(({ id }) => id !== item.id), item]);
    if (searchItems([item], query).length === 0) {
      setQuery(''); // it is to be seen
    }
    setNotice({ severity: 'success', text: t('inventory.add.done', { name: item.name, stock: formatQuantity(item.amount, item.baseUnit, texts) }) });
    refresh();
  };

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && (
        <Alert severity={notice.severity} role="status" onClose={() => setNotice(null)} sx={{ overflowWrap: 'anywhere' }}>
          {notice.text}
        </Alert>
      )}
      {isEmpty && <Typography color="text.secondary">{t('inventory.stock.empty', { add: t('inventory.add') })}</Typography>}
      <AddToStock api={api} items={load.items} photo={photo} onAdded={added} />
      {!isEmpty && <SellAndMake api={api} items={load.items} onChanged={refresh} />}
      {!isEmpty && (
        <TextField
          type="search"
          label={t('inventory.stock.search')}
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded />
                </InputAdornment>
              ),
            },
          }}
        />
      )}
      {isEmpty ? null : shown.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          {t('inventory.stock.noMatch', { query: query.trim() })}
        </Typography>
      ) : (
        <List disablePadding aria-label={t('inventory.stock.items')}>
          {shown.map((item) => (
            <ListItemButton key={item.id} divider onClick={() => setOpenId(item.id)}>
              <ListItemText
                primary={item.name}
                secondary={item.locations.length > 0 ? item.locations.map((l) => l.name).join(', ') : t('inventory.noLocation')}
              />
              <Typography sx={{ ml: 2, whiteSpace: 'nowrap' }}>{formatQuantity(item.amount, item.baseUnit, texts)}</Typography>
            </ListItemButton>
          ))}
        </List>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <Button onClick={reload}>{t('inventory.refresh')}</Button>
      </Box>
    </Stack>
  );
}
