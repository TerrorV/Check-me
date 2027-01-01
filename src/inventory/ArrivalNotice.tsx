import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Snackbar from '@mui/material/Snackbar';
import CloseRounded from '@mui/icons-material/CloseRounded';
import { useTexts } from '../i18n/context';
import type { ListView } from '../store/types';
import { hasToldArrivals, noteToldArrivals } from './arrivals';
import type { InventoryApi } from './client';
import { inventoryHash } from './route';

/**
 * The pauses between looks at what is waiting, after something was ticked off or the list was opened. InventoryService asks
 * for what was ticked once a minute (its `Intake:PollInterval`), so the last look is well after that.
 */
const pausesMs = [1_000, 3_000, 6_000, 10_000, 15_000, 15_000, 15_000, 25_000];

interface ArrivalNoticeProps {
  /** A list that feeds the inventory. Give the notice a key of its own for each. */
  readonly list: ListView;
  /** The inventory of the household of the list, the same function for each render. */
  readonly inventory: () => InventoryApi | null;
  /** Something else is being said in the same place. */
  readonly isHeldBack: boolean;
  /** Before the link to "Put away" is followed. */
  readonly onOpen: () => void;
}

/**
 * Says once for each list that what was ticked off on it waits in the inventory, with the way there (CM-149): ticking has
 * done something that cannot be seen on the list. Until it has said so it looks for it, and never again after that.
 */
export function ArrivalNotice({ list, inventory, isHeldBack, onOpen }: ArrivalNoticeProps) {
  const { t } = useTexts();
  const [isOver, setIsOver] = useState(() => hasToldArrivals(list.id));
  const [waiting, setWaiting] = useState(0);
  /** Goes up when the user comes back to the page or the connection does: what was ticked before can have arrived. */
  const [returns, setReturns] = useState(0);
  const ticked = list.items
    .filter((item) => item.state === 'done')
    .map((item) => item.id)
    .join();

  useEffect(() => {
    if (isOver) {
      return;
    }
    const onReturn = (): void => {
      if (document.visibilityState === 'visible') {
        setReturns((n) => n + 1);
      }
    };
    window.addEventListener('online', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('online', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [isOver]);

  useEffect(() => {
    if (isOver || ticked === '') {
      return;
    }
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lookAfter = (round: number): void => {
      if (round < pausesMs.length) {
        timer = setTimeout(() => void look(round), pausesMs[round]);
      }
    };
    const look = async (round: number): Promise<void> => {
      if (document.visibilityState !== 'visible') {
        return; // goes on when the user is back
      }
      const result = await inventory()?.getPendingIntake();
      if (!live || result === undefined) {
        return;
      }
      if (result.ok) {
        setWaiting(result.value.filter((entry) => entry.listId === list.id).length);
      } else if ([401, 403, 404].includes(result.status)) {
        return; // no inventory, or not for this user: asking again changes nothing
      }
      lookAfter(round + 1);
    };
    lookAfter(0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [isOver, ticked, returns, inventory, list.id]);

  const isSaid = !isOver && waiting > 0 && !isHeldBack;
  useEffect(() => {
    if (isSaid) {
      noteToldArrivals(list.id);
    }
  }, [isSaid, list.id]);

  if (!isSaid) {
    return null;
  }
  return (
    // Under dialogs and whatever else is said there: it can come long after the tap that caused it, and stays until it is closed.
    <Snackbar open sx={{ zIndex: 'speedDial' }}>
      <Box sx={{ width: '100%' }}>
        <Alert
          severity="info"
          role="status"
          sx={{ alignItems: 'center', overflowWrap: 'anywhere', boxShadow: 6 }}
          action={
            <>
              <Button color="inherit" size="small" href={inventoryHash('putAway')} onClick={onOpen} sx={{ whiteSpace: 'nowrap' }}>
                {t('inventory.tab.putAway')}
              </Button>
              <IconButton color="inherit" size="small" aria-label={t('common.close')} onClick={() => setIsOver(true)}>
                <CloseRounded fontSize="small" />
              </IconButton>
            </>
          }
        >
          {t('inventory.arrived', { count: waiting })}
        </Alert>
      </Box>
    </Snackbar>
  );
}
