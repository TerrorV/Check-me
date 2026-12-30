import { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { moneyText } from '../receipts/money';
import type { InventoryApi, InventoryFailure, Recipe, StockItem } from './client';
import { CostDialog } from './CostDialog';
import { costText, describeCost, describeLeft, pricedUnit } from './costFormat';
import { describeFailure, isUnsupported, type Problem } from './failures';
import { createInsightsApi, householdCurrency, type ItemPrice, type MissingPrice, type RecipeCost } from './insightsClient';
import { useInsightsTexts } from './insightsTexts';
import { PackDialog } from './PackDialog';
import { askedOf, missingAmount, noteAmount, type PackUnit } from './packSize';
import { ProblemAlert } from './ProblemAlert';
import { PurchaseDialog } from './PurchaseDialog';
import { ShareTable, type ShareRow } from './ShareTable';
import { formatQuantity } from './stockFormat';

interface CostOfMakingProps {
  readonly api: InventoryApi;
  /** What the recipe makes. */
  readonly item: StockItem;
  /** Every item, for the prices that are missing. */
  readonly items: readonly StockItem[];
  readonly recipe: Recipe;
  readonly onRecipe: (recipe: Recipe) => void;
  /** An item has a selling price or takes another unit now. */
  readonly onItem: (item: StockItem) => void;
  readonly onNotice: (message: string) => void;
}

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly cost: RecipeCost };

/** An InventoryService that knows no costs, somebody who may not see them, and a recipe with nothing in it, which is said already. */
const hasNoCost = (failure: InventoryFailure): boolean => isUnsupported(failure) || failure.status === 403 || failure.code === 'recipe-empty';

type Open =
  | { readonly kind: 'amounts' }
  | { readonly kind: 'purchase'; readonly item: StockItem }
  | { readonly kind: 'pack'; readonly item: StockItem; readonly asked: PackUnit; readonly purchase: ItemPrice };

/** Under what an item is made of: what that costs, and what is left of its selling price (PLAN.md D32). For an `OptionalPart`. */
export function CostOfMaking({ api, item, items, recipe, onRecipe, onItem, onNotice }: CostOfMakingProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const insights = useMemo(() => api.insights(createInsightsApi), [api]);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<Open | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const titleId = `cost-${item.id}-title`;

  // Again also when the item was read again: something may have been bought or made. Until then the earlier amounts stay.
  useEffect(() => {
    let live = true;
    void insights.getRecipeCost(recipe.id).then((result) => {
      if (live) {
        setLoad(result.ok ? { kind: 'ready', cost: result.value } : { kind: 'failed', failure: result });
      }
    });
    return () => {
      live = false;
    };
  }, [insights, recipe, item, attempt]);

  if (load.kind === 'failed' && hasNoCost(load.failure)) {
    return null;
  }

  const refresh = (): void => setAttempt((n) => n + 1);
  /** The purchase says how much it was, as far as that is known. */
  const count = async (purchase: ItemPrice): Promise<void> => {
    setProblem(null);
    setBusy(true);
    const failure = await noteAmount(insights, purchase);
    setBusy(false);
    if (failure !== null) {
      setProblem(describeFailure(failure, texts));
    }
    refresh();
  };

  const hasAmounts = recipe.otherCost !== undefined || item.sellingPrice !== undefined;
  return (
    <Stack spacing={1.5} component="section" aria-labelledby={titleId} sx={{ pt: 1 }}>
      <Typography id={titleId} variant="subtitle2" component="h4">
        {t('insights.cost.title')}
      </Typography>
      {load.kind === 'loading' && (
        <Box>
          <CircularProgress size={24} aria-label={t('insights.cost.loading')} />
        </Box>
      )}
      {load.kind === 'failed' && (
        <>
          <ProblemAlert problem={describeFailure(load.failure, texts)} />
          <Box>
            <Button
              variant="outlined"
              onClick={() => {
                setLoad({ kind: 'loading' });
                refresh();
              }}
            >
              {texts.t('inventory.tryAgain')}
            </Button>
          </Box>
        </>
      )}
      {load.kind === 'ready' && (
        <>
          <Result cost={load.cost} sellingPrice={item.sellingPrice} />
          {load.cost.missing.length > 0 && (
            <Stack spacing={0.5} sx={{ alignItems: 'flex-start' }}>
              {load.cost.missing.map((missing) => (
                <Missing key={`${missing.itemId} ${missing.reason}`} {...{ missing, busy }} item={items.find((x) => x.id === missing.itemId)} onOpen={setOpen} onCount={(purchase) => void count(purchase)} />
              ))}
            </Stack>
          )}
          {problem !== null && <ProblemAlert problem={problem} />}
          <Parts titleId={titleId} cost={load.cost} />
          <div>
            <Button variant="outlined" onClick={() => setOpen({ kind: 'amounts' })}>
              {t(hasAmounts ? 'insights.cost.change' : 'insights.cost.enter')}
            </Button>
          </div>
        </>
      )}
      {open?.kind === 'amounts' && (
        <CostDialog
          api={insights}
          {...{ item, recipe, onRecipe, onItem }}
          onSaved={() => {
            setOpen(null);
            onNotice(t('insights.cost.saved'));
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'purchase' && (
        <PurchaseDialog
          api={insights}
          item={open.item}
          items={[open.item]}
          onSaved={({ name }) => {
            setOpen(null);
            onNotice(t('insights.purchase.saved', { name }));
            refresh();
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'pack' && (
        <PackDialog
          api={insights}
          item={open.item}
          asked={open.asked}
          onSaved={(saved) => {
            setOpen(null);
            onItem(saved);
            void count(open.purchase);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </Stack>
  );
}

/** For one piece, kg or l: the cost, and with a selling price what is left of it. */
function Result({ cost, sellingPrice }: { readonly cost: RecipeCost; readonly sellingPrice: number | undefined }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const unit = pricedUnit(cost.priceUnit, t);
  const left = sellingPrice === undefined ? null : describeLeft(sellingPrice, cost, texts, t);
  const rows = [
    { key: 'cost', label: t('insights.cost.each', { unit }), text: describeCost(cost, texts, t) },
    ...(sellingPrice === undefined || left === null
      ? []
      : [
          { key: 'price', label: t('insights.cost.price', { unit }), text: moneyText(sellingPrice, householdCurrency, texts) },
          { key: 'left', label: t('insights.cost.left', { unit }), text: left.text },
        ]),
  ];
  return (
    <div>
      <Box component="dl" sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 4, rowGap: 1, m: 0 }}>
        {rows.map(({ key, label, text }) => (
          <div key={key}>
            <Typography component="dt" variant="body2" color="text.secondary">
              {label}
            </Typography>
            <Typography component="dd" sx={{ m: 0, fontWeight: 500, overflowWrap: 'anywhere' }}>
              {text}
            </Typography>
          </div>
        ))}
      </Box>
      {left?.isLoss === true && <Typography sx={{ mt: 1 }}>{t('insights.cost.loss')}</Typography>}
    </div>
  );
}

interface MissingProps {
  readonly missing: MissingPrice;
  /** Undefined when it is not among the items that were read. */
  readonly item: StockItem | undefined;
  readonly busy: boolean;
  readonly onOpen: (open: Open) => void;
  readonly onCount: (purchase: ItemPrice) => void;
}

/** The way to a price that is missing: to enter it, or to say how much was bought for what a receipt says. */
function Missing({ missing: { name, reason, purchase }, item, busy, onOpen, onCount }: MissingProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  if (reason === 'recipeUnitNotAllowed' || reason === 'recipeEmpty') {
    return (
      <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
        {t(reason === 'recipeEmpty' ? 'insights.cost.recipeEmpty' : 'insights.cost.unitWrong', { name })}
      </Typography>
    );
  }
  if (item === undefined) {
    return null;
  }
  const isPaid = purchase !== null && (reason === 'noQuantity' || reason === 'noUnit' || reason === 'unitNotAllowed');
  const asked = isPaid ? askedOf(purchase, item) : null;
  const amount = isPaid ? missingAmount(purchase, item) : null;
  const button = { size: 'small', variant: 'outlined', disabled: busy, sx: { textAlign: 'start', overflowWrap: 'anywhere' } } as const;
  if (isPaid && asked !== null) {
    return (
      <Button {...button} onClick={() => onOpen({ kind: 'pack', item, asked, purchase })}>
        {`${name}: ${t(`insights.pack.${asked}`)}`}
      </Button>
    );
  }
  if (isPaid && amount !== null && purchase.line !== null) {
    return (
      <Button {...button} onClick={() => onCount(purchase)}>
        {`${name}: ${t('insights.prices.countAs', { amount: formatQuantity(amount.quantity, amount.unit, texts) })}`}
      </Button>
    );
  }
  return (
    <>
      {reason === 'otherCurrency' && purchase !== null && (
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          {t('insights.cost.otherCurrency', { name, currency: purchase.currency, own: householdCurrency })}
        </Typography>
      )}
      <Button {...button} onClick={() => onOpen({ kind: 'purchase', item })}>
        {t('insights.cost.enterPrice', { name })}
      </Button>
    </>
  );
}

/** What each material costs, for all that the recipe makes, with how much of the whole it is. */
function Parts({ titleId, cost: { currency, quantity, unit, priceUnit, lines, other, total, complete } }: { readonly titleId: string; readonly cost: RecipeCost }) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const amount = formatQuantity(quantity, unit ?? '', texts);
  const share = (cost: number): number => (total === 0 ? 0 : cost / total);
  const rows: ShareRow[] = [
    ...lines.map((line) => ({
      key: String(line.lineId),
      name: `${line.name} ${formatQuantity(line.quantity, line.unit, texts)}`,
      share: share(line.cost ?? 0),
      text: line.cost === null ? t('insights.cost.noPrice') : costText(line.cost, currency, line.complete, texts, t),
    })),
    ...(other === 0 ? [] : [{ key: 'other', name: t('insights.cost.others'), share: share(other), text: moneyText(other, currency, texts) }]),
  ];
  return (
    <div>
      <ShareTable titleId={titleId} columns={[t('insights.cost.for', { amount }), t('insights.cost.cost')]} rows={rows} />
      {!(quantity === 1 && unit === priceUnit) && (
        <Typography variant="body2">{t('insights.cost.together', { total: costText(total, currency, complete, texts, t), amount })}</Typography>
      )}
    </div>
  );
}
