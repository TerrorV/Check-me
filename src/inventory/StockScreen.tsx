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
import { describeFailure, type InventoryApi, type StockItem } from './client';
import { StockItemView } from './StockItemView';
import { formatStock } from './stockFormat';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly items: readonly StockItem[] };

/** Items whose name contains the search text (trimmed, any case), by name. */
function searchItems(items: readonly StockItem[], query: string): StockItem[] {
  const needle = query.trim().toLocaleLowerCase();
  return items
    .filter((item) => item.name.toLocaleLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** All items with their amount and locations; search by name and open one to record a movement or see its history. */
export function StockScreen({ api }: { readonly api: InventoryApi }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void api.getItems().then((result) => {
      if (live) {
        setLoad(result.ok ? { kind: 'ready', items: result.value } : { kind: 'failed', message: describeFailure(result) });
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
        <CircularProgress aria-label="Loading stock" />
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

  const open = openId === null ? undefined : load.items.find((item) => item.id === openId);
  if (open !== undefined) {
    return (
      <StockItemView
        item={open}
        api={api}
        onBack={() => setOpenId(null)}
        onChange={(changed) =>
          setLoad((current) =>
            current.kind === 'ready'
              ? { ...current, items: current.items.map((item) => (item.id === changed.id ? changed : item)) }
              : current,
          )
        }
        onGone={() => {
          setOpenId(null);
          setNotice(`${open.name} is no longer in InventoryService.`);
          reload();
        }}
      />
    );
  }

  const shown = searchItems(load.items, query);

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && (
        <Alert severity="info" role="status" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      <TextField
        type="search"
        label="Search items"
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
      {load.items.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          No items yet. Put away a purchase to add one.
        </Typography>
      ) : shown.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          No item matches “{query.trim()}”.
        </Typography>
      ) : (
        <List disablePadding aria-label="Items">
          {shown.map((item) => (
            <ListItemButton key={item.id} divider onClick={() => setOpenId(item.id)}>
              <ListItemText
                primary={item.name}
                secondary={item.locations.length > 0 ? item.locations.map((l) => l.name).join(', ') : 'No location'}
              />
              <Typography sx={{ ml: 2, whiteSpace: 'nowrap' }}>{formatStock(item.amount, item.baseUnit)}</Typography>
            </ListItemButton>
          ))}
        </List>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <Button onClick={reload}>Refresh</Button>
      </Box>
    </Stack>
  );
}
