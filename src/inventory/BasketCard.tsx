import { useEffect, useState } from 'react';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Typography from '@mui/material/Typography';
import ShoppingBasketRounded from '@mui/icons-material/ShoppingBasketRounded';
import { useTexts } from '../i18n/context';
import { basketWeeks } from './basket';
import { markSeenThisWeek, wasSeenThisWeek } from './basketNotes';
import type { InventoryApi } from './client';
import { inventoryHash } from './route';

interface BasketCardProps {
  readonly api: InventoryApi;
  readonly householdId: string;
}

/**
 * Leads to "Our basket" once a week, until the page was opened or the card closed. Only where the household has it
 * switched on and there is something to see; when that cannot be found out, there is no card and no message.
 */
export function BasketCard({ api, householdId }: BasketCardProps) {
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
    <Card variant="outlined" component="section" aria-labelledby="basket-card">
      <CardContent sx={{ display: 'flex', gap: 1.5, pb: 0 }}>
        <ShoppingBasketRounded color="action" />
        <div>
          <Typography id="basket-card" variant="subtitle1" component="h3" sx={{ lineHeight: 1.5 }}>
            {t('inventory.basket.title')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('inventory.basket.card')}
          </Typography>
        </div>
      </CardContent>
      <CardActions sx={{ flexWrap: 'wrap' }} disableSpacing>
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
      </CardActions>
    </Card>
  );
}
