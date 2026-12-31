import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { InventoryApi, StockItem } from '../../inventory/client';
import { pricedUnit } from '../../inventory/costFormat';
import { describeFailure, isGone, type Problem } from '../../inventory/failures';
import { createInsightsApi, householdCurrency } from '../../inventory/insightsClient';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { moneyInput, parseMoney } from '../../receipts/money';
import { costOf, leftOf, type RowTexts } from './rowText';
import type { StockRow } from './stockRows';
import { useStockTexts } from './stockTexts';
import { labelled } from './words';

interface SellingPriceFormProps {
  readonly api: InventoryApi;
  readonly row: StockRow;
  readonly how: RowTexts;
  readonly onSaved: (item: StockItem) => void;
  readonly onGone: () => void;
}

/** What something that is not made here sells for, with what it cost and what is left of the price. A recipe has its own form for that. */
export function SellingPriceForm({ api, row, how, onSaved, onGone }: SellingPriceFormProps) {
  const { texts, insights } = how;
  const t = useStockTexts();
  const { item } = row;
  /** Null until something is typed: then the price of the item shows, also when it is read again. */
  const [typed, setTyped] = useState<string | null>(null);
  const [isWrong, setIsWrong] = useState(false);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const titleId = `selling-price-${item.id}-title`;
  const left = leftOf(row, how);
  const text = typed ?? moneyInput(item.sellingPrice, texts);

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setFailure(null);
    const price = parseMoney(text);
    setIsWrong(price === undefined);
    if (price === undefined) {
      return;
    }
    setBusy(true);
    const result = await api.insights(createInsightsApi).setSellingPrice(item.id, price);
    setBusy(false);
    if (result.ok) {
      setTyped(null);
      onSaved(result.value);
    } else if (isGone(result)) {
      onGone();
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  return (
    <Stack component="form" noValidate spacing={2} aria-labelledby={titleId} onSubmit={(event) => void save(event)}>
      <div>
        <Typography id={titleId} variant="subtitle1" component="h3">
          {t('stock.column.price')}
        </Typography>
        {row.cost != null && (
          <Typography variant="body2" color="text.secondary">
            {labelled(t('stock.column.cost'), costOf(row, how))}
          </Typography>
        )}
        {left !== null && (
          <Typography variant="body2" color={left.isLoss ? 'error' : 'text.secondary'}>
            {labelled(t('stock.column.left'), left.text)}
          </Typography>
        )}
      </div>
      <TextField
        label={insights('insights.cost.priceField', { unit: pricedUnit(item.baseUnit, insights), currency: householdCurrency })}
        autoComplete="off"
        value={text}
        onChange={(e) => {
          setTyped(e.target.value);
          setIsWrong(false);
        }}
        error={isWrong}
        helperText={isWrong ? insights('insights.receipt.amountWrong') : t('stock.price.help')}
        slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 10 } }}
      />
      {failure !== null && <ProblemAlert problem={failure} />}
      <div>
        <Button type="submit" variant="outlined" disabled={busy}>
          {t('stock.price.save')}
        </Button>
      </div>
    </Stack>
  );
}
