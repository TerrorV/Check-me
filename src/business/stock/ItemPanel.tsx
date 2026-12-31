import { useCallback, useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CloseRounded from '@mui/icons-material/CloseRounded';
import type { Household, Me } from '../../account/api';
import type { InventoryApi, Recipe, StockItem } from '../../inventory/client';
import { ItemDates, ItemHistory } from '../../inventory/ItemHistory';
import { MadeOfCard } from '../../inventory/MadeOfCard';
import { MovementForm } from '../../inventory/MovementForm';
import { PricesCard } from '../../inventory/PricesCard';
import { describeLines, describeProduct } from '../../inventory/recipeFormat';
import { describeReorder } from '../../inventory/reorderFormat';
import { ReorderSettingsForm } from '../../inventory/ReorderSettingsForm';
import type { People } from '../../inventory/stockFormat';
import { useItemHistory } from '../../inventory/useItemHistory';
import type { BusinessSession } from '../BusinessSession';
import { Marks } from './Marks';
import { PlacesForm } from './PlacesForm';
import { amountOf, type RowTexts } from './rowText';
import { SellingPriceForm } from './SellingPriceForm';
import type { StockRow } from './stockRows';
import { useStockTexts } from './stockTexts';

interface ItemPanelProps {
  readonly session: BusinessSession;
  readonly me: Me;
  readonly business: Household;
  readonly api: InventoryApi;
  readonly row: StockRow;
  /** The items as the server has them: without what still waits on this device to be sent. */
  readonly items: readonly StockItem[];
  readonly recipes: readonly Recipe[];
  readonly places: readonly string[];
  readonly how: RowTexts;
  /** The server told of these. */
  readonly onItems: (items: readonly StockItem[]) => void;
  /** Something else changed with it, such as a recipe. */
  readonly onStockChange: () => void;
  /** What things cost may be something else now. */
  readonly onCosts: () => void;
  readonly onGone: () => void;
  readonly onClose: () => void;
}

const Section = ({ children }: { readonly children: ReactNode }) => (
  <Card variant="outlined">
    <CardContent>{children}</CardContent>
  </Card>
);

/** One item, at the side of the tables: how much there is, a form to correct it, where it is kept, what it is made of, prices and history. Staff see no prices, and change only the amount. */
export function ItemPanel({ session, me, business, api, row, items, recipes, places, how, onItems, onStockChange, onCosts, onGone, onClose }: ItemPanelProps) {
  const { texts } = how;
  const { t: say } = texts;
  const t = useStockTexts();
  const [notice, setNotice] = useState<string | null>(null);
  const isStaff = business.role === 'staff';
  const loadPeople = useCallback(async (): Promise<People | null> => {
    const party = await session.loadHousehold(business.id);
    return party.ok ? { me: me.id, members: party.value.members } : null;
  }, [session, business.id, me.id]);
  // The amount of the server, where the forms begin; the row has what is left once the sales that wait are sent.
  const item = items.find(({ id }) => id === row.item.id) ?? row.item;
  const past = useItemHistory(isStaff ? null : api, item.id, loadPeople, onGone);
  const recipe = recipes.find(({ product }) => product?.itemId === item.id);
  const titleId = `stock-item-${item.id}-title`;
  const saved = (next: StockItem, message: string | null): void => {
    if (message !== null) {
      setNotice(message);
    }
    onItems([next]);
  };

  return (
    <Drawer
      open
      anchor="right"
      onClose={onClose}
      slotProps={{ paper: { role: 'dialog', 'aria-labelledby': titleId, sx: { width: { xs: '100%', sm: 480, lg: 560 } } } }}
    >
      <Box sx={{ position: 'sticky', top: 0, zIndex: 1, display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 1, py: 1, bgcolor: 'background.paper', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography id={titleId} variant="h6" component="h2" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          {item.name}
        </Typography>
        <IconButton autoFocus aria-label={say('common.close')} onClick={onClose}>
          <CloseRounded />
        </IconButton>
      </Box>
      <Stack spacing={2} sx={{ p: 2 }}>
        <Stack spacing={0.5}>
          <Typography variant="h6" component="p" aria-label={say('inventory.stock.amount')}>
            {amountOf(row, how)}
          </Typography>
          <Marks row={row} />
          {isStaff && (
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {row.place === '' ? say('inventory.noLocation') : say('inventory.keptIn', { locations: row.place })}
            </Typography>
          )}
        </Stack>
        <ItemDates item={item} titleId={`${titleId}-dates`} />
        {notice !== null && (
          <Alert severity="success" role="status" onClose={() => setNotice(null)}>
            {notice}
          </Alert>
        )}
        <Section>
          <MovementForm
            item={item}
            api={api}
            onRecorded={(movement, message) => {
              past.add(movement);
              saved({ ...item, amount: movement.amountAfter }, message);
            }}
            onAllowedUnits={(allowedUnits) => saved({ ...item, allowedUnits }, null)}
            onAmount={(amount) => saved({ ...item, amount }, null)}
            onGone={onGone}
          />
        </Section>
        {isStaff ? (
          recipe !== undefined && (
            <Box component="section" aria-labelledby={`${titleId}-recipe`}>
              <Typography id={`${titleId}-recipe`} variant="subtitle1" component="h3">
                {say('inventory.recipes.madeOf')}
              </Typography>
              <Typography sx={{ overflowWrap: 'anywhere' }}>{describeLines(recipe, items, texts)}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                {describeProduct(recipe, items, texts)}
              </Typography>
            </Box>
          )
        ) : (
          <>
            <Section>
              <MadeOfCard
                {...{ item, items, api, onItems }}
                onChanged={(message) => {
                  if (message !== null) {
                    setNotice(message);
                  }
                  onStockChange();
                }}
                onItem={(next) => {
                  saved(next, null);
                  onCosts();
                }}
                onNotice={(message) => {
                  setNotice(message);
                  onCosts();
                }}
              />
            </Section>
            {(recipe === undefined || recipe.lines.length === 0) && (
              <Section>
                <SellingPriceForm {...{ api, row, how, onGone }} onSaved={(next) => saved(next, t('stock.price.saved'))} />
              </Section>
            )}
            <PricesCard
              {...{ api, item }}
              onChange={(next) => {
                saved(next, null);
                onCosts();
              }}
              onNotice={(message) => {
                setNotice(message);
                onCosts();
              }}
            />
            <Section>
              <PlacesForm {...{ api, item, places, onGone }} onSaved={(next) => saved(next, t('stock.places.saved'))} />
            </Section>
            <Section>
              <ReorderSettingsForm item={item} api={api} onSaved={(next) => saved(next, say('inventory.reorder.saved', { state: describeReorder(next, texts) }))} onGone={onGone} />
            </Section>
            <Box component="section" aria-labelledby={`${titleId}-history`}>
              <Typography variant="subtitle1" component="h3" id={`${titleId}-history`}>
                {say('inventory.stock.history')}
              </Typography>
              <ItemHistory item={item} state={past} titleId={`${titleId}-history`} />
            </Box>
          </>
        )}
      </Stack>
    </Drawer>
  );
}
