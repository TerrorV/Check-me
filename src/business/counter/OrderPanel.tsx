import { useEffect, useRef } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import RemoveRounded from '@mui/icons-material/RemoveRounded';
import type { ConsumptionLine, StockItem } from '../../inventory/client';
import { describeFailure } from '../../inventory/failures';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { describeAmounts, itemName } from '../../inventory/recordFormat';
import { RecordNotice } from '../../inventory/RecordNotice';
import { stepOf } from '../../inventory/saleUnit';
import { ShortageList } from '../../inventory/ShortageList';
import { unitText } from '../../inventory/stockFormat';
import { readCount } from '../../inventory/typedQuantity';
import { useTexts } from '../../i18n/context';
import type { Unit } from '../../store/types';
import { useBusinessTexts } from '../texts';
import { lineOf, type Counter, type CounterState, type HeldSale, type LastSale, type Pick } from './Counter';
import { describeSold } from './describeSold';
import { centsText, priceOf } from './price';
import { visuallyHidden } from './visuallyHidden';

interface OrderPanelProps {
  readonly counter: Counter;
  readonly state: CounterState;
  readonly seesPrices: boolean;
  /** It was to be recorded with nothing in it, or with a number that is none. */
  readonly isChecked: boolean;
  readonly onChecked: (isChecked: boolean) => void;
}

/** The order that is being put together, and what became of the last ones. */
export function OrderPanel({ counter, state, seesPrices, isChecked, onChecked }: OrderPanelProps) {
  const texts = useTexts();
  const { t } = useBusinessTexts();
  const { t: say } = texts;
  const soldButton = useRef<HTMLButtonElement>(null);
  const { order, held, last, late } = state;
  const items = state.stock?.items ?? [];
  const lines = order.flatMap((pick): ConsumptionLine[] => {
    const line = lineOf(pick);
    return line === null || line.quantity === 0 ? [] : [line];
  });
  const isWrong = order.some((pick) => lineOf(pick) === null);
  const itemOf = ({ itemId }: { readonly itemId: number }): StockItem | undefined => items.find(({ id }) => id === itemId);
  const priced = lines.map((line) => {
    const item = itemOf(line);
    return { line, cents: item === undefined ? null : priceOf(line, item) };
  });
  const unpriced = priced.filter(({ cents }) => cents === null).map(({ line }) => itemName(line.itemId, items, texts));

  const sell = (): void => {
    const canSell = !isWrong && lines.length > 0;
    onChecked(!canSell);
    if (canSell) {
      void counter.sell();
    }
  };

  return (
    <Paper
      component="section"
      aria-label={t('business.sell.order')}
      elevation={4}
      square
      sx={{
        position: 'sticky',
        zIndex: 1,
        bottom: { xs: 'var(--bar-bottom, 0px)', md: 'auto' },
        top: { md: 72 },
        // What was not recorded needs an answer, and gets the room for it on a phone.
        maxHeight: { xs: held.length > 0 ? '70dvh' : 'max(45dvh, 17rem)', md: 'calc(100dvh - 88px)' },
        mx: { xs: -2, md: 0 },
        display: 'flex',
        flexDirection: 'column',
        borderRadius: { md: 2 },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', px: 2, pt: 1, minHeight: 48 }}>
        <Typography variant="h6" component="h2" sx={{ flex: 1 }}>
          {t('business.sell.order')}
        </Typography>
        {order.length > 0 && (
          <Button
            onClick={() => {
              counter.clear();
              onChecked(false);
              soldButton.current?.focus(); // this button goes away
            }}
          >
            {t('business.sell.clear')}
          </Button>
        )}
      </Box>
      <Stack spacing={1} sx={{ px: 2, pb: 1, overflowY: 'auto', minHeight: 0, flex: '1 1 auto' }}>
        {held.map((sale) => (
          <Held key={sale.id} sale={sale} counter={counter} items={items} />
        ))}
        {late.length > 0 && (
          <Alert severity="warning" onClose={() => counter.dismissLate()} sx={{ overflowWrap: 'anywhere' }}>
            {t('business.sell.late', { items: describeAmounts(late.flatMap(({ missing }) => missing), items, texts) })}
          </Alert>
        )}
        {order.length === 0 && last === null && held.length === 0 && <Typography color="text.secondary">{t('business.sell.text')}</Typography>}
        {order.length > 0 && (
          <Box component="ul" aria-label={t('business.sell.order')} sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {order.map((pick) => (
              <OrderLine
                key={pick.itemId}
                pick={pick}
                item={itemOf(pick)}
                name={itemName(pick.itemId, items, texts)}
                price={seesPrices ? (priced.find(({ line }) => line.itemId === pick.itemId)?.cents ?? null) : null}
                isChecked={isChecked}
                onStep={(direction) => {
                  counter.step(pick, direction);
                  onChecked(false);
                }}
                onEdit={(next) => counter.edit(pick.itemId, next)}
                onGone={() => soldButton.current?.focus()}
              />
            ))}
          </Box>
        )}
        {/* Below the next order: what is tapped now is what there is to see. */}
        {last !== null && <Last last={last} counter={counter} state={state} items={items} />}
      </Stack>
      <Box sx={{ px: 2, pb: 2, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
        {/* What a tap did, for whoever does not see it. */}
        <Box aria-live="polite" sx={visuallyHidden}>
          {describeAmounts(lines, items, texts)}
        </Box>
        {seesPrices && lines.length > 0 && (
          <>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', typography: 'h6' }}>
              <span>{t('business.sell.total')}</span>
              <span>{centsText(priced.reduce((sum, { cents }) => sum + (cents ?? 0), 0), texts)}</span>
            </Box>
            {unpriced.length > 0 && (
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                {t('business.sell.noPrice', { names: texts.formatList(unpriced) })}
              </Typography>
            )}
          </>
        )}
        {isChecked && order.length === 0 && (
          <Typography role="alert" color="error">
            {say('inventory.sale.nothing')}
          </Typography>
        )}
        <Button ref={soldButton} fullWidth variant="contained" size="large" onClick={sell} sx={{ mt: 1, minHeight: 56, fontSize: '1.1rem' }}>
          {t('business.sell.sold')}
        </Button>
      </Box>
    </Paper>
  );
}

interface HeldProps {
  readonly sale: HeldSale;
  readonly counter: Counter;
  readonly items: readonly StockItem[];
}

/** One that was not recorded: what is missing or wrong, and what to do about it. */
function Held({ sale, counter, items }: HeldProps) {
  const texts = useTexts();
  const { t } = useBusinessTexts();
  const { t: say } = texts;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const what = sale.items.length === 0 ? null : <Typography variant="body2">{t('business.sell.held', { items: describeSold(sale.items, texts) })}</Typography>;
  const back = (
    <Button color="inherit" sx={{ mt: 1, mr: 1 }} onClick={() => counter.putBack(sale)}>
      {t(sale.items.length === 0 ? 'common.close' : 'business.sell.back')}
    </Button>
  );
  if (sale.failure !== null) {
    const problem = sale.gone.length > 0 ? { text: say('inventory.itemGone', { name: texts.formatList(sale.gone) }) } : sale.failure.code === 'recipe-empty' ? { text: say('inventory.recipes.noLines') } : describeFailure(sale.failure, texts);
    return (
      <Box ref={box} role="group" aria-label={describeSold(sale.items, texts)}>
        <ProblemAlert problem={problem} />
        {what}
        {back}
      </Box>
    );
  }
  return (
    // At the edges of the panel, as ShortageList is made for a dialog.
    <Box ref={box} role="group" aria-label={describeSold(sale.items, texts)} sx={{ mx: -2, flexShrink: 0, '& .MuiAlert-root': { maxHeight: 'none' } }}>
      <ShortageList shortages={sale.shortages} items={items}>
        {what}
        <Typography variant="body2">{say('inventory.sale.short')}</Typography>
        <Button color="inherit" variant="outlined" sx={{ mt: 1, mr: 1 }} onClick={() => void counter.sellAnyway(sale)}>
          {say('inventory.sale.anyway')}
        </Button>
        {back}
      </ShortageList>
    </Box>
  );
}

interface LastProps {
  readonly last: LastSale;
  readonly counter: Counter;
  readonly state: CounterState;
  readonly items: readonly StockItem[];
}

/** What became of the last sale, and the way back from it. */
function Last({ last, counter, state: { isUndoing, undoFailure }, items }: LastProps) {
  const texts = useTexts();
  const { t } = useBusinessTexts();
  const { t: say } = texts;
  const { sale } = last;
  const sold = { items: describeSold(last.items, texts) };
  return (
    <>
      {sale !== undefined ? (
        <RecordNotice
          record={{ kind: 'sale', sale }}
          isUndone={last.state === 'undone'}
          items={items}
          busy={isUndoing}
          onUndo={() => void counter.undoLast()}
          onClose={() => counter.dismissLast()}
        />
      ) : (
        <Alert
          severity={last.state === 'waiting' ? 'warning' : last.state === 'sending' ? 'info' : 'success'}
          role="status"
          sx={{ flexWrap: 'wrap', overflowWrap: 'anywhere', '& .MuiAlert-message': { flex: '1 1 10rem', minWidth: 0 } }}
          action={
            <>
              {last.state !== 'undone' && (
                <Button color="inherit" disabled={isUndoing} onClick={() => void counter.undoLast()}>
                  {say('inventory.undo')}
                </Button>
              )}
              <IconButton color="inherit" aria-label={t('common.close')} onClick={() => counter.dismissLast()}>
                <CloseRounded fontSize="small" />
              </IconButton>
            </>
          }
        >
          {last.state === 'undone'
            ? say('inventory.sale.undone', sold)
            : last.state === 'sent'
              ? say('inventory.sale.done', sold)
              : t(last.state === 'waiting' ? 'business.sell.waiting' : 'business.sell.sending', sold)}
        </Alert>
      )}
      {undoFailure !== null &&
        (undoFailure.status === 404 ? (
          <Alert severity="error">{t('business.sell.elsewhere', { log: say('inventory.log.open') })}</Alert>
        ) : (
          <ProblemAlert problem={describeFailure(undoFailure, texts)} />
        ))}
    </>
  );
}

interface OrderLineProps {
  readonly pick: Pick;
  /** Undefined when it is no longer in the stock. */
  readonly item: StockItem | undefined;
  readonly name: string;
  readonly price: number | null;
  readonly isChecked: boolean;
  readonly onStep: (direction: 1 | -1) => void;
  readonly onEdit: (pick: Pick) => void;
  /** The last of it was taken out, and the line goes. */
  readonly onGone: () => void;
}

function OrderLine({ pick, item, name, price, isChecked, onStep, onEdit, onGone }: OrderLineProps) {
  const texts = useTexts();
  const { t } = texts;
  const count = readCount(pick.quantity);
  const problem = isChecked && typeof count === 'string' ? t(count) : undefined;
  const problemId = `order-${pick.itemId}-problem`;
  const units = item?.allowedUnits ?? [];
  // On a phone only some lines are in sight: the one just tapped is.
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    row.current?.scrollIntoView?.({ block: 'nearest' }); // newer browsers return a promise, which must not become the clean-up
  }, [pick.quantity]);
  return (
    <Box component="li" ref={row} sx={{ py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
      <Box role="group" aria-label={name} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 0.5 }}>
        <Box sx={{ flex: '1 1 7rem', minWidth: 0, overflowWrap: 'anywhere' }}>
          <Typography>{name}</Typography>
          {price !== null && (
            <Typography variant="body2" color="text.secondary">
              {centsText(price, texts)}
            </Typography>
          )}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          <IconButton
            aria-label={t('inventory.sale.less', { name })}
            onClick={() => {
              const isLast = !(typeof count === 'number' && count > stepOf(pick.unit));
              onStep(-1);
              if (isLast) {
                onGone();
              }
            }}
          >
            <RemoveRounded />
          </IconButton>
          <TextField
            size="small"
            autoComplete="off"
            value={pick.quantity.replace('.', texts.decimalSign)}
            onChange={(e) => onEdit({ ...pick, quantity: e.target.value })}
            error={problem !== undefined}
            sx={{ width: '4.5rem', '& input': { px: 0.5 } }}
            slotProps={{
              htmlInput: {
                inputMode: 'decimal',
                maxLength: 13,
                'aria-label': `${name}: ${t('amount.quantity')}`,
                'aria-describedby': problem === undefined ? undefined : problemId,
                style: { textAlign: 'center' },
              },
            }}
          />
          <IconButton color="primary" aria-label={t('inventory.sale.more', { name })} onClick={() => onStep(1)}>
            <AddRounded />
          </IconButton>
        </Box>
        {units.length > 1 && (
          <Box sx={{ flexBasis: '100%', display: 'flex', justifyContent: 'flex-end', mt: 0.5 }}>
            <ToggleButtonGroup
              exclusive
              aria-label={`${name}: ${t('amount.unit')}`}
              value={pick.unit}
              onChange={(_, unit: Unit | null) => {
                if (unit !== null) {
                  onEdit({ ...pick, unit });
                }
              }}
            >
              {units.map((unit) => (
                <ToggleButton key={unit} value={unit} sx={{ textTransform: 'none', px: 1.5 }}>
                  {unitText(unit, 2, texts)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
        )}
        {problem !== undefined && (
          <Typography id={problemId} variant="body2" color="error" sx={{ flexBasis: '100%', textAlign: 'right' }}>
            {problem}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
