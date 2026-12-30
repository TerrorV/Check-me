import { useCallback, useState } from 'react';
import Card from '@mui/material/Card';
import { BasketLine } from './BasketLine';
import type { InventoryApi } from './client';
import type { LineState } from './InventoryLine';
import { NoticeAlert, type Notice } from './NoticeAlert';
import { RunningOutLine } from './RunningOutLine';
import type { HouseholdList } from './shoppingList';
import { UseSoonLine } from './UseSoonLine';

interface InventoryLinesProps {
  readonly api: InventoryApi;
  readonly householdId: string;
  /** The household's open lists; null while they are not known. */
  readonly lists: readonly HouseholdList[] | null;
}

/**
 * What the inventory has to say on the page with the lists, in one block above them (PLAN.md D33): what is running out,
 * what to use soon, and "Our basket". Each is one line, and at most one is open, so that the lists stay on a phone's screen.
 */
export function InventoryLines({ api, householdId, lists }: InventoryLinesProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const close = useCallback(() => setNotice(null), []);
  const line = (id: string): LineState => ({ isOpen: open === id, onToggle: () => setOpen(open === id ? null : id), notify: setNotice });
  return (
    <>
      {notice !== null && <NoticeAlert notice={notice} onClose={close} />}
      {/* Each line comes when it is known that there is something in it. */}
      <Card variant="outlined" sx={{ '&:empty': { display: 'none' } }}>
        <RunningOutLine api={api} householdId={householdId} lists={lists} line={line('runningOut')} />
        <UseSoonLine api={api} line={line('useSoon')} />
        {/* Without a list that feeds the inventory there is nothing to see. */}
        {lists?.some((list) => list.feedsInventory) === true && <BasketLine api={api} householdId={householdId} line={line('basket')} />}
      </Card>
    </>
  );
}
