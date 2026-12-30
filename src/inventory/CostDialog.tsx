import { useState } from 'react';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useTexts } from '../i18n/context';
import { moneyInput, parseMoney } from '../receipts/money';
import type { Recipe, StockItem } from './client';
import { pricedUnit } from './costFormat';
import { describeFailure, isGone, type Problem } from './failures';
import { FormDialog } from './FormDialog';
import { householdCurrency, type InsightsApi } from './insightsClient';
import { useInsightsTexts } from './insightsTexts';

interface CostDialogProps {
  readonly api: InsightsApi;
  /** What the recipe makes. */
  readonly item: StockItem;
  readonly recipe: Recipe;
  /** Each as soon as it is saved: the other one can still fail. */
  readonly onRecipe: (recipe: Recipe) => void;
  readonly onItem: (item: StockItem) => void;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}

type Field = 'other' | 'price';

/** What a piece costs besides the material, and what it sells for: both for one piece, kg or l, and both optional. */
export function CostDialog({ api, item, recipe, onRecipe, onItem, onSaved, onClose }: CostDialogProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const [initial] = useState(() => ({ other: moneyInput(recipe.otherCost, texts), price: moneyInput(item.sellingPrice, texts) }));
  const [typed, setTyped] = useState<Readonly<Record<Field, string>>>(initial);
  const [wrong, setWrong] = useState<Readonly<Partial<Record<Field, boolean>>>>({});
  const [refusals, setRefusals] = useState(0);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const named = { unit: pricedUnit(item.baseUnit, t), currency: householdCurrency };

  const save = async (close: (saved: () => void) => void): Promise<void> => {
    setFailure(null);
    const price = parseMoney(typed.price);
    const read = parseMoney(typed.other);
    if (read === undefined || price === undefined) {
      setWrong({ other: read === undefined, price: price === undefined });
      setRefusals((n) => n + 1);
      return;
    }
    const other = read === 0 ? null : read;
    const refused = (problem: Problem): void => {
      setBusy(false);
      setFailure(problem);
    };
    setBusy(true);
    // The recipe and the item are what was saved last, so a second try sends only what is left.
    if (other !== (recipe.otherCost ?? null)) {
      const result = await api.setOtherCost(recipe.id, other);
      if (!result.ok) {
        refused(describeFailure(result, texts));
        return;
      }
      onRecipe(result.value);
    }
    if (price !== (item.sellingPrice ?? null)) {
      const result = await api.setSellingPrice(item.id, price);
      if (!result.ok) {
        refused(isGone(result) ? { text: texts.t('inventory.itemGone', { name: item.name }) } : describeFailure(result, texts));
        return;
      }
      onItem(result.value);
    }
    setBusy(false);
    close(onSaved);
  };

  const field = (name: Field, label: string, help: string) => (
    <TextField
      size="small"
      label={label}
      autoComplete="off"
      autoFocus={name === 'other'}
      value={typed[name]}
      onChange={(e) => {
        setTyped({ ...typed, [name]: e.target.value });
        setWrong({ ...wrong, [name]: false });
      }}
      error={wrong[name] === true}
      helperText={wrong[name] === true ? t('insights.receipt.amountWrong') : help}
      slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 10 } }}
    />
  );

  return (
    <FormDialog
      {...{ busy, failure, refusals, onClose }}
      title={t('insights.cost.dialog')}
      unsaved={typed.other.trim() !== initial.other || typed.price.trim() !== initial.price ? t('insights.cost.unsaved') : null}
      onSave={(close) => void save(close)}
    >
      <Stack spacing={3} sx={{ pt: 1 }}>
        {field('other', t('insights.cost.otherField', named), t('insights.cost.otherHelp'))}
        {field('price', t('insights.cost.priceField', named), t('insights.cost.priceHelp'))}
      </Stack>
    </FormDialog>
  );
}
