import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import type { Household } from '../../account/api';
import { useAccount } from '../../account/useAccount';
import { familyPath } from '../../apps';
import { BatchDialog } from '../../inventory/BatchDialog';
import type { InventoryApi, Recipe, StockItem } from '../../inventory/client';
import type { Problem } from '../../inventory/failures';
import { canMake, missingFor } from '../../inventory/material';
import { ProblemAlert } from '../../inventory/ProblemAlert';
import { describeUndoFailure, itemName, type StockRecord } from '../../inventory/recordFormat';
import { RecordNotice } from '../../inventory/RecordNotice';
import { formatQuantity } from '../../inventory/stockFormat';
import { undoRecord } from '../../inventory/undoRecord';
import { useTexts } from '../../i18n/context';
import type { BusinessSession } from '../BusinessSession';
import { lastHash } from '../places';
import { useBusinessTexts } from '../texts';
import type { Trade } from '../trades';
import { amountText } from './amountText';
import type { Counter } from './Counter';
import { ProductTile, Tiles } from './ProductTile';
import type { SalesOutbox } from './SalesOutbox';
import { NothingYet, StockState } from './StockState';
import { useStockPage } from './useStockPage';

interface MakePageProps {
  readonly session: BusinessSession;
  readonly business: Household;
  readonly trade: Trade;
  readonly api: InventoryApi;
  readonly counter: Counter;
  readonly outbox: SalesOutbox;
}

/** What is made ahead for stock (PLAN.md D35): choose it, say how many, and see what is missing for the next ones. */
export function MakePage({ session, business, trade, api, counter, outbox }: MakePageProps) {
  const texts = useTexts();
  const { t } = useBusinessTexts();
  const state = useAccount(counter);
  const { sales } = useAccount(outbox);
  useStockPage(counter);
  const [making, setMaking] = useState<StockItem | null>(null);
  const [last, setLast] = useState<{ readonly record: StockRecord; readonly isUndone: boolean } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const { stock } = state;
  const waiting = useMemo(() => sales.filter(({ place }) => place === business.id), [sales, business.id]);
  const left = useMemo(() => counter.left([], waiting), [counter, stock, waiting]); // eslint-disable-line react-hooks/exhaustive-deps -- `stock` is what `left` reads
  const recipes = stock?.recipes ?? [];
  const products = left
    .flatMap((item) => {
      const recipe = recipes.find(({ product }) => product?.itemId === item.id && product.mode === 'forStock');
      return recipe === undefined ? [] : [{ item, recipe }];
    })
    .sort((a, b) => a.item.name.localeCompare(b.item.name));

  /** "For 20 more you still need 300 g of flour."; null when nothing is missing, or when that cannot be told. */
  const missingText = (recipe: Recipe, made: number, items: readonly StockItem[]): string | null => {
    const missing = missingFor(recipe, items, made) ?? [];
    return missing.length === 0
      ? null
      : t('business.make.need', {
          amount: amountText(made, recipe.product?.unit ?? '', texts),
          items: texts.formatList(missing.map((line) => t('business.make.of', { amount: formatQuantity(line.quantity, line.unit, texts), name: itemName(line.itemId, items, texts) }))),
        });
  };
  const outlook = (item: StockItem, recipe: Recipe): readonly string[] => {
    const missing = missingText(recipe, recipe.product?.quantity ?? 1, left);
    if (missing !== null) {
      return [missing];
    }
    const more = canMake(recipe, left);
    return more === null ? [] : [t('business.make.enoughFor', { amount: amountText(more, item.baseUnit, texts) })];
  };

  const undo = async (record: StockRecord): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const result = await undoRecord(api, record);
    setBusy(false);
    if (result.ok) {
      setLast({ record, isUndone: true });
      void counter.refresh();
    } else {
      setProblem(describeUndoFailure(record, result, left, texts));
    }
  };
  const close = (): void => {
    setMaking(null);
    void counter.refresh(); // also when nothing was recorded: there may have been no answer, or the stock was corrected
  };

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <StockState counter={counter} state={state} />
      {last !== null && (
        <RecordNotice
          {...last}
          items={left}
          busy={busy}
          onUndo={() => void undo(last.record)}
          onClose={() => {
            setLast(null);
            setProblem(null);
          }}
        />
      )}
      {problem !== null && <ProblemAlert problem={problem} />}
      {stock !== null && products.length === 0 && <NothingYet session={session} business={business} place="make" trade={trade} />}
      {products.length > 0 && (
        <Tiles wide label={t('business.make.products')}>
          {products.map(({ item, recipe }) => (
            <ProductTile
              key={item.id}
              name={item.name}
              isWarning={item.amount <= 0}
              notes={[
                item.amount <= 0 ? t('business.stock.none') : t('business.stock.left', { amount: amountText(item.amount, item.baseUnit, texts) }),
                ...outlook(item, recipe),
              ]}
              onTap={() => setMaking(item)}
            />
          ))}
        </Tiles>
      )}
      {stock !== null && (
        <Box>
          <Button component="a" href={lastHash('make')}>
            {texts.t('inventory.log.open')}
          </Button>
        </Box>
      )}
      {making !== null && (
        <BatchDialog
          api={api}
          item={making}
          noteFor={missingText}
          openRecipes={
            business.role === 'staff'
              ? null
              : () => {
                  session.prepareFamily(business);
                  window.location.assign(`${familyPath}#/inventory/recipes`);
                }
          }
          onRecorded={(batch) => {
            setLast({ record: { kind: 'batch', batch }, isUndone: false });
            setProblem(null);
            close();
          }}
          onClose={close}
        />
      )}
    </Stack>
  );
}
