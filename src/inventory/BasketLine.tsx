import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import ShoppingBasketRounded from '@mui/icons-material/ShoppingBasketRounded';
import { useTexts } from '../i18n/context';
import { basketWeeks } from './basket';
import { markSeenThisWeek, wasSeenThisWeek } from './basketNotes';
import type { InventoryApi } from './client';
import { InventoryLine, type LineState } from './InventoryLine';
import { inventoryHash } from './route';

interface BasketLineProps {
  readonly api: InventoryApi;
  readonly householdId: string;
  readonly line: LineState;
}

/**
 * Leads to "Our basket" once a week, until the page was opened or the line closed. Only where the household has it
 * switched on and there is something to see; when that cannot be found out, there is no line and no message.
 */
export function BasketLine({ api, householdId, line }: BasketLineProps) {
  const { t } = useTexts();
  const [isShown, setIsShown] = useState(false);

  useEffect(() => {
    let live = true;
    const isWanted = async (): Promise<boolean> => {
      const enabled = await api.getBasketEnabled();
      if (!live || !enabled.ok || !enabled.value) {
        return false;
      }
      const basket = await api.getBasket(basketWeeks);
      return basket.ok && basket.value.weeksWithPurchases > 0;
    };
    if (!wasSeenThisWeek(householdId)) {
      void isWanted().then((wanted) => {
        if (live) {
          setIsShown(wanted);
        }
      });
    }
    return () => {
      live = false;
    };
  }, [api, householdId]);

  if (!isShown) {
    return null;
  }
  return (
    <InventoryLine id="basket-line" icon={<ShoppingBasketRounded color="action" />} title={t('inventory.basket.title')} {...line}>
      <Typography variant="body2" color="text.secondary" sx={{ px: 2 }}>
        {t('inventory.basket.card')}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', px: 1, pb: 0.5 }}>
        <Button href={inventoryHash('basket')}>{t('inventory.basket.look')}</Button>
        <Button
          color="inherit"
          onClick={() => {
            markSeenThisWeek(householdId);
            setIsShown(false);
          }}
        >
          {t('common.close')}
        </Button>
      </Box>
    </InventoryLine>
  );
}
