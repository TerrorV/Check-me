// What came in and went out of one item, and what is left of each of its dates: for its page, and for the side of the portal.
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { toDate } from '../receipts/day';
import type { StockItem } from './client';
import { formatExpiry } from './expiry';
import { describeFailure } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { formatChange, formatQuantity, formatWhen, movementMaker, movementNote } from './stockFormat';
import type { ItemHistoryState } from './useItemHistory';

/** What is left of each best-before date; nothing for an item without any. */
export function ItemDates({ item, titleId }: { readonly item: StockItem; readonly titleId: string }) {
  const texts = useTexts();
  const { t } = texts;
  const portions = item.portions?.some(({ expiresAt }) => expiresAt !== null) === true ? item.portions : [];
  if (portions.length === 0) {
    return null;
  }
  return (
    <Box>
      <Typography variant="subtitle1" component="h3" id={titleId}>
        {t('inventory.expiry.bestBefore')}
      </Typography>
      <List dense disablePadding aria-labelledby={titleId}>
        {portions.map(({ expiresAt, amount }) => (
          <ListItem key={expiresAt} disablePadding>
            <ListItemText primary={`${expiresAt === null ? t('inventory.expiry.none') : formatExpiry(expiresAt, texts)}: ${formatQuantity(amount, item.baseUnit, texts)}`} />
          </ListItem>
        ))}
      </List>
    </Box>
  );
}

interface ItemHistoryProps {
  readonly item: StockItem;
  readonly state: ItemHistoryState;
  /** Of the heading above it. */
  readonly titleId: string;
}

/** Every movement, newest first. */
export function ItemHistory({ item, state: { history, people, retry }, titleId }: ItemHistoryProps) {
  const texts = useTexts();
  const { t } = texts;
  return (
    <>
      {history.kind === 'loading' && (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
          <CircularProgress aria-label={t('inventory.stock.historyLoading')} />
        </Box>
      )}
      {history.kind === 'failed' && (
        <Stack spacing={1}>
          <ProblemAlert problem={describeFailure(history.failure, texts)} />
          <Box>
            <Button
              variant="outlined"
              onClick={retry}
            >
              {t('inventory.tryAgain')}
            </Button>
          </Box>
        </Stack>
      )}
      {history.kind === 'ready' &&
        (history.movements.length === 0 ? (
          <Typography color="text.secondary">{t('inventory.stock.historyEmpty')}</Typography>
        ) : (
          <List dense disablePadding aria-labelledby={titleId}>
            {history.movements.map((movement) => {
              const note = movementNote(movement, texts);
              const maker = movementMaker(movement, people, texts);
              const change = formatChange(movement.enteredQuantity, movement.enteredUnit, texts);
              return (
                <ListItem key={movement.id} divider disableGutters>
                  <ListItemText
                    primary={`${t(movement.waste === true ? 'inventory.useSoon.discard' : `inventory.movement.${movement.reason}`)} ${change}`}
                    secondary={[
                      formatWhen(movement.createdAt, texts),
                      t('inventory.stock.after', { stock: formatQuantity(movement.amountAfter, item.baseUnit, texts) }),
                      ...(movement.expiresAt !== undefined ? [t('inventory.expiry.until', { date: texts.formatDate(toDate(movement.expiresAt)) })] : []),
                      ...(maker !== null ? [maker] : []),
                      ...(note !== null ? [note] : []),
                    ].join(' · ')}
                  />
                </ListItem>
              );
            })}
          </List>
        ))}
    </>
  );
}
