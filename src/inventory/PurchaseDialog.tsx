import { useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { dayOf, isReceiptDay } from '../receipts/day';
import { parseMoney } from '../receipts/money';
import { parseAmount } from '../screens/amount';
import type { Unit } from '../store/types';
import type { StockItem } from './client';
import { describeFailure, describeUnitRefusal, isGone, type Problem } from './failures';
import { FormDialog } from './FormDialog';
import { householdCurrency, type InsightsApi, type ItemPrice } from './insightsClient';
import { useInsightsTexts } from './insightsTexts';
import { unitText } from './stockFormat';

interface PurchaseDialogProps {
  readonly api: InsightsApi;
  /** What was bought, where that is known. */
  readonly item: StockItem | null;
  readonly items: readonly StockItem[];
  readonly onSaved: (item: StockItem, prices: readonly ItemPrice[]) => void;
  readonly onClose: () => void;
}

interface Problems {
  readonly item?: string;
  readonly quantity?: string;
  readonly unit?: string;
  readonly paid?: string;
  readonly day?: string;
}

/** With units to choose from, none is taken for granted: 1 g is no pack of flour. */
const firstUnit = ({ allowedUnits }: StockItem): Unit | null => (allowedUnits.length === 1 ? allowedUnits[0] : null);

/** A purchase without a receipt: what, how much, for how much and when. It gives the item its price (InventoryService PLAN D22). */
export function PurchaseDialog({ api, item: known, items, onSaved, onClose }: PurchaseDialogProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [today] = useState(() => dayOf(new Date()));
  const [itemId, setItemId] = useState(known?.id ?? null);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState(known === null ? null : firstUnit(known));
  const [paid, setPaid] = useState('');
  const [day, setDay] = useState(today);
  const [problems, setProblems] = useState<Problems>({});
  const [refusals, setRefusals] = useState(0);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const item = known ?? items.find((x) => x.id === itemId) ?? null;

  const save = async (close: (saved: () => void) => void): Promise<void> => {
    setFailure(null);
    const amount = parseAmount(quantity, unit);
    const price = parseMoney(paid);
    const wrong: Problems = {
      ...(item === null && { item: t('insights.purchase.itemMissing') }),
      ...(!amount.ok ? { quantity: texts.t(amount.error) } : amount.amount === null && { quantity: texts.t('inventory.quantityMissing') }),
      ...(item !== null && unit === null && { unit: texts.t('inventory.recipes.unitMissing') }),
      ...(typeof price !== 'number' && { paid: t('insights.receipt.amountWrong') }),
      ...(!isReceiptDay(day) && { day: t('insights.purchase.dayWrong') }),
    };
    if (Object.keys(wrong).length > 0 || item === null || unit === null || typeof price !== 'number' || !amount.ok || amount.amount === null) {
      setProblems(wrong);
      setRefusals((n) => n + 1);
      return;
    }
    setBusy(true);
    const result = await api.enterPurchase(item.id, { paid: price, quantity: amount.amount.quantity, unit, day });
    setBusy(false);
    if (result.ok) {
      close(() => onSaved(item, result.value));
    } else if (isGone(result)) {
      setFailure({ text: texts.t('inventory.itemGone', { name: item.name }) });
    } else if (result.status === 422) {
      setFailure({ text: describeUnitRefusal(item.name, unit, result.allowedUnits ?? [], texts) });
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  const edit = (field: keyof Problems, change: () => void): void => {
    change();
    setProblems((current) => ({ ...current, [field]: undefined }));
  };

  return (
    <FormDialog
      {...{ busy, failure, refusals, onClose }}
      title={t('insights.purchase.title')}
      unsaved={quantity.trim() !== '' || paid.trim() !== '' || day !== today || itemId !== (known?.id ?? null) ? t('insights.purchase.unsaved') : null}
      onSave={(close) => void save(close)}
    >
      <Stack spacing={2} sx={{ pt: 1 }}>
        {known !== null ? (
          <Typography sx={{ overflowWrap: 'anywhere' }}>{known.name}</Typography>
        ) : (
          <Autocomplete
            size="small"
            options={[...items].sort((a, b) => a.name.localeCompare(b.name))}
            value={item}
            onChange={(_, next) =>
              edit('item', () => {
                setItemId(next?.id ?? null);
                setUnit(next === null ? null : firstUnit(next));
              })
            }
            getOptionLabel={({ name }) => name}
            getOptionKey={({ id }) => id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} autoFocus label={texts.t('inventory.item')} error={problems.item !== undefined} helperText={problems.item} />}
          />
        )}
        <div>
          <Stack direction="row" sx={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 1 }}>
            <TextField
              size="small"
              label={texts.t('amount.quantity')}
              autoComplete="off"
              autoFocus={known !== null}
              value={quantity}
              onChange={(e) => edit('quantity', () => setQuantity(e.target.value))}
              error={problems.quantity !== undefined}
              helperText={problems.quantity}
              sx={{ width: '8rem' }}
              slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
            />
            {item !== null && (
              <ToggleButtonGroup
                exclusive
                size="small"
                aria-label={texts.t('amount.unit')}
                data-wrong={problems.unit !== undefined || undefined}
                value={unit}
                onChange={(_, next: Unit | null) => next !== null && edit('unit', () => setUnit(next))}
              >
                {item.allowedUnits.map((x) => (
                  <ToggleButton key={x} value={x} sx={{ textTransform: 'none', px: 1.5 }}>
                    {unitText(x, 2, texts)}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            )}
          </Stack>
          {problems.unit !== undefined && (
            <Typography variant="body2" color="error" role="alert" sx={{ mt: 1 }}>
              {problems.unit}
            </Typography>
          )}
        </div>
        <TextField
          size="small"
          label={t('insights.purchase.paid', { currency: householdCurrency })}
          autoComplete="off"
          value={paid}
          onChange={(e) => edit('paid', () => setPaid(e.target.value))}
          error={problems.paid !== undefined}
          helperText={problems.paid}
          slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 10 } }}
        />
        <TextField
          size="small"
          type="date"
          label={t('insights.purchase.day')}
          value={day}
          onChange={(e) => edit('day', () => setDay(e.target.value))}
          error={problems.day !== undefined}
          helperText={problems.day}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }}
        />
        <Typography variant="body2" color="text.secondary">
          {t('insights.purchase.note')}
        </Typography>
      </Stack>
    </FormDialog>
  );
}
