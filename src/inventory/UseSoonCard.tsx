import { useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ScheduleRounded from '@mui/icons-material/ScheduleRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi } from './client';
import { formatExpiry } from './expiry';
import { stockItemHash } from './route';
import { formatQuantity } from './stockFormat';
import { byItem, type SoonItem } from './useSoon';
import { UseSoonDialog, type Outcome } from './UseSoonDialog';

/** So many show before "Show all". */
const shownAtFirst = 3;

/**
 * What expires within a week or is past its date, on the page with the lists (PLAN.md D33). When there is nothing, or that
 * cannot be found out, there is no card and no message.
 */
export function UseSoonCard({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const { t } = texts;
  const [items, setItems] = useState<readonly SoonItem[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [isAll, setIsAll] = useState(false);
  const [open, setOpen] = useState<{ readonly item: SoonItem; readonly outcome: Outcome } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void api.getExpiring().then((result) => {
      if (live && result.ok) {
        setItems(byItem(result.value));
      }
    });
    return () => {
      live = false;
    };
  }, [api, attempt]);

  // Another day may have begun, or somebody else used something.
  useEffect(() => {
    const onReturn = (): void => {
      if (document.visibilityState === 'visible') {
        setAttempt((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, []);

  // The button that had the focus goes with its row.
  useEffect(() => {
    if (notice !== null) {
      noticeRef.current?.focus();
    }
  }, [notice]);

  const start = (item: SoonItem, outcome: Outcome): void => {
    setNotice(null);
    setOpen({ item, outcome });
  };
  const close = (): void => {
    setOpen(null);
    setAttempt((n) => n + 1); // also when nothing was recorded: there may have been no answer
  };

  const shown = isAll ? items : items.slice(0, shownAtFirst);
  return (
    <>
      {notice !== null && (
        <Alert ref={noticeRef} tabIndex={-1} severity="success" role="status" sx={{ overflowWrap: 'anywhere' }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {items.length > 0 && (
        <Card variant="outlined" component="section" aria-labelledby="use-soon">
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, pt: 1.5 }}>
            <ScheduleRounded color="action" />
            <Typography id="use-soon" variant="subtitle1" component="h3">
              {t('inventory.useSoon.title')}
            </Typography>
          </Box>
          <List disablePadding aria-labelledby="use-soon">
            {shown.map((item, i) => (
              <ListItem key={item.itemId} disablePadding divider={i < shown.length - 1} sx={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <ListItemButton component="a" href={stockItemHash(item.itemId)} sx={{ pb: 0 }}>
                  <ListItemText
                    primary={item.itemName}
                    secondary={
                      <>
                        {item.dates.map(({ expiresAt, amount }) => (
                          <Box key={expiresAt} component="span" sx={{ display: 'block' }}>
                            {`${formatQuantity(amount, item.unit, texts)} · ${t('inventory.expiry.until', { date: formatExpiry(expiresAt, texts) })}`}
                          </Box>
                        ))}
                        {item.locations.length > 0 && t('inventory.keptIn', { locations: item.locations.map(({ name }) => name).join(', ') })}
                      </>
                    }
                    sx={{ overflowWrap: 'anywhere' }}
                  />
                </ListItemButton>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', px: 1, pb: 0.5 }}>
                  {(['used', 'discard'] as const).map((outcome) => {
                    const action = t(`inventory.useSoon.${outcome}`);
                    return (
                      <Button
                        key={outcome}
                        color={outcome === 'used' ? 'primary' : 'inherit'}
                        aria-label={`${action}: ${item.itemName}`}
                        onClick={() => start(item, outcome)}
                      >
                        {action}
                      </Button>
                    );
                  })}
                </Box>
              </ListItem>
            ))}
          </List>
          {shown.length < items.length && (
            <Stack sx={{ alignItems: 'flex-start', px: 1, pb: 0.5 }}>
              <Button onClick={() => setIsAll(true)}>{t('inventory.useSoon.all', { count: items.length })}</Button>
            </Stack>
          )}
        </Card>
      )}
      {open !== null && (
        <UseSoonDialog
          api={api}
          item={open.item}
          outcome={open.outcome}
          onRecorded={(amount) => {
            const what = t(open.outcome === 'used' ? 'inventory.movement.consumption' : 'inventory.useSoon.discard');
            setNotice(`${what}: ${open.item.itemName}, ${amount}${amount.endsWith('.') ? '' : '.'}`);
            setItems(items.filter((x) => x !== open.item)); // what is left of it comes with the next answer
            close();
          }}
          onClose={close}
        />
      )}
    </>
  );
}
