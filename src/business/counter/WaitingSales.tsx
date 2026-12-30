import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useAccount } from '../../account/useAccount';
import type { InventoryFailure } from '../../inventory/client';
import { formatWhen } from '../../inventory/stockFormat';
import { useTexts } from '../../i18n/context';
import { useBusinessTexts } from '../texts';
import type { Counter } from './Counter';
import { describeSold } from './describeSold';
import type { SalesOutbox } from './SalesOutbox';

function reasonOf(failure: InventoryFailure | undefined): 'business.waiting.offline' | 'business.waiting.staff' | 'business.waiting.later' {
  return failure === undefined || failure.status === 0 ? 'business.waiting.offline' : failure.code === 'owner_or_member_only' ? 'business.waiting.staff' : 'business.waiting.later';
}

interface WaitingSalesProps {
  readonly outbox: SalesOutbox;
  readonly counter: Counter;
  readonly businessId: string;
}

/** On every page: how many sales this device still has to send, why, and which. Nothing while there are none. */
export function WaitingSales({ outbox, counter, businessId }: WaitingSalesProps) {
  const texts = useTexts();
  const { t } = useBusinessTexts();
  const { sales, awaited, problems } = useAccount(outbox);
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = sales.filter(({ id, place }) => place === businessId && !awaited.has(id));
  const count = mine.filter(({ refusal }) => refusal === undefined).length;
  if (mine.length === 0) {
    return null;
  }

  const send = async (): Promise<void> => {
    setBusy(true);
    await outbox.sync();
    setBusy(false);
  };
  // What the server refused has to be seen: it does not go by itself.
  const shown = isOpen ? mine : mine.filter(({ refusal }) => refusal !== undefined);
  return (
    <Alert severity="warning" sx={{ borderRadius: 0, overflowWrap: 'anywhere', '& .MuiAlert-message': { flex: 1, minWidth: 0 } }}>
      {count > 0 && (
        <>
          <Box role="status">
            <strong>{t('business.waiting', { count })}</strong> {t(reasonOf(problems.get(businessId)))}
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <Button color="inherit" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
              {t(isOpen ? 'business.waiting.hide' : 'business.waiting.show')}
            </Button>
            <Button color="inherit" disabled={busy} onClick={() => void send()}>
              {t('business.waiting.send')}
            </Button>
          </Box>
        </>
      )}
      {shown.length > 0 && (
        <Box component="ul" aria-label={t('business.waiting.list')} sx={{ listStyle: 'none', m: 0, p: 0, maxHeight: '40dvh', overflowY: 'auto' }}>
          {shown.map((sale) => {
            const items = describeSold(sale.items, texts);
            return (
              <Box component="li" key={sale.id} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid', borderColor: 'divider' }}>
                <Box sx={{ flex: '1 1 10rem', minWidth: 0, py: 0.5 }}>
                  <Typography variant="body2" sx={{ textDecoration: sale.isUndone ? 'line-through' : undefined }}>
                    {items}
                  </Typography>
                  <Typography variant="body2">
                    {formatWhen(sale.at, texts)}
                    {sale.refusal !== undefined
                      ? ` · ${t(sale.isUndone ? 'business.waiting.notUndone' : 'business.waiting.refused')}`
                      : sale.isUndone && ` · ${t('business.waiting.undone')}`}
                  </Typography>
                </Box>
                {sale.refusal !== undefined ? (
                  <Button color="inherit" aria-label={t('business.waiting.removeThis', { items })} onClick={() => void outbox.remove(sale.id)}>
                    {t('business.waiting.remove')}
                  </Button>
                ) : (
                  !sale.isUndone && (
                    <Button color="inherit" aria-label={t('business.waiting.undoThis', { items })} onClick={() => void counter.undoWaiting(sale.id)}>
                      {t('business.waiting.undo')}
                    </Button>
                  )
                )}
              </Box>
            );
          })}
        </Box>
      )}
    </Alert>
  );
}
