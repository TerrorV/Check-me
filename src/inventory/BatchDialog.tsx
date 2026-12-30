import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { quantityText } from '../screens/amount';
import { newId } from '../store/newId';
import type { Batch, BatchRequest, ConsumptionLine, InventoryApi, InventoryFailure, Recipe, RecipeProduct, StockItem } from './client';
import { CountDialog, type Correction } from './CountDialog';
import { ExpiryField } from './ExpiryField';
import { createReadLastSpan, expiryDay, isExpiryWrong, noExpiry, useLastSpan, type Expiry } from './expiry';
import { describeFailure, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { RecordDialog } from './RecordDialog';
import { itemName } from './recordFormat';
import { inventoryHash } from './route';
import { scaled, shortagesOf, stillMissing, type Shortage } from './shortage';
import { ShortageList } from './ShortageList';
import { formatQuantity, unitText } from './stockFormat';
import { readCount } from './typedQuantity';
import { useRecording } from './useRecording';

/** A recipe that makes its product ahead: only that has batches. */
type StockRecipe = Recipe & { readonly product: RecipeProduct };

const isForStock = (recipe: Recipe): recipe is StockRecipe => recipe.product?.mode === 'forStock';

/** What is entered about a batch of one recipe. */
interface Draft {
  readonly recipeId: number;
  readonly good: string;
  /** Null: not asked for. */
  readonly failed: string | null;
  /** What was typed in place of the amounts worked out from the recipe, by the ID of its line. */
  readonly used: ReadonlyMap<number, string>;
  readonly expiry: Expiry;
}

function draftOf({ id, product }: StockRecipe, decimalSign: string): Draft {
  return { recipeId: id, good: String(product.quantity).replace('.', decimalSign), failed: null, used: new Map(), expiry: noExpiry };
}

/** The same for as long as nobody saves the recipe: that gives its lines new IDs. */
const madeOf = ({ lines, product }: StockRecipe): string => JSON.stringify([lines, product]);

const toRecipes = (): void => {
  window.location.hash = inventoryHash('recipes');
};

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly recipes: readonly StockRecipe[]; readonly items: readonly StockItem[] };

interface BatchDialogProps {
  readonly api: InventoryApi;
  /** What was made, where that is known. */
  readonly item?: StockItem;
  readonly onRecorded: (batch: Batch) => void;
  readonly onClose: () => void;
  /** To where recipes are changed, when there is none to choose; null where the user cannot go there. The page of this app when left out. */
  readonly openRecipes?: (() => void) | null;
  /** What to say below the number, such as what is missing for so many. `items`: the stock as it was read here. */
  readonly noteFor?: (recipe: Recipe, made: number, items: readonly StockItem[]) => string | null;
}

/** What was made ahead for stock: how many, and what that used up (InventoryService PLAN D20). */
export function BatchDialog({ api, item, onRecorded, onClose, openRecipes = toRecipes, noteFor }: BatchDialogProps) {
  const texts = useTexts();
  const { t, decimalSign } = texts;
  const id = useId();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [initial, setInitial] = useState<Draft | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** Whether to show what is wrong with it: once it was to be recorded. */
  const [isChecked, setIsChecked] = useState(false);
  const [isDateWrong, setIsDateWrong] = useState(false);
  const [shortages, setShortages] = useState<readonly Shortage[]>([]);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [counting, setCounting] = useState<StockItem | null>(null);
  /** False when the stock could not be read after it was, or may have been, corrected. */
  const [isStockCurrent, setIsStockCurrent] = useState(true);
  const unconfirmed = useRef<Correction | null>(null);
  const failedField = useRef<HTMLInputElement>(null);
  const itemId = item?.id;

  const read = useCallback(async (): Promise<Load> => {
    const [recipes, items] = await Promise.all([api.getRecipes(), api.getItems()]);
    if (!recipes.ok) {
      return { kind: 'failed', failure: recipes };
    }
    return items.ok ? { kind: 'ready', recipes: recipes.value.filter(isForStock), items: items.value } : { kind: 'failed', failure: items };
  }, [api]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void read().then((result) => {
      if (!live) {
        return;
      }
      setLoad(result);
      if (result.kind === 'ready' && result.recipes.length > 0) {
        const start = draftOf(result.recipes.find(({ product }) => product.itemId === itemId) ?? result.recipes[0], decimalSign);
        setInitial(start);
        setDraft(start);
      }
    });
    return () => {
      live = false;
    };
  }, [read, itemId, decimalSign, attempt]);

  const recipes = load.kind === 'ready' ? load.recipes : [];
  const items = load.kind === 'ready' ? load.items : [];
  const recipe = recipes.find(({ id }) => id === draft?.recipeId);
  const readLastSpan = useMemo(() => createReadLastSpan(api), [api]);
  const lastSpan = useLastSpan(readLastSpan, items.find((x) => x.id === recipe?.product.itemId));
  const contentOf = (x: Draft | null): string => (x === null ? '' : JSON.stringify([x.recipeId, x.good, x.failed ?? '', [...x.used], x.expiry]));
  const recording = useRecording({ isChanged: contentOf(draft) !== contentOf(initial), onClose });

  const edit = (change: Partial<Draft>): void => {
    setDraft((current) => (current === null ? null : { ...current, ...change }));
    setIsChecked(false);
    setShortages([]);
    setFailure(null);
  };

  const good = draft === null ? 0 : readCount(draft.good);
  const failed = draft === null || draft.failed === null ? 0 : readCount(draft.failed);
  const made = typeof good === 'number' && typeof failed === 'number' ? good + failed : 0;
  /** Each line of the recipe with what was used: worked out, or as it was typed. */
  const used =
    draft === null || recipe === undefined
      ? []
      : recipe.lines.map((line) => {
          const typed = draft.used.get(line.id);
          const amount = scaled(line.quantity, made, recipe.product.quantity);
          return {
            line,
            text: typed ?? (made === 0 ? '' : quantityText({ quantity: amount }, texts)),
            // Worked out, less than a thousandth is not nothing: it has to be said how much it was.
            quantity: typed === undefined ? (amount === 0 ? ('amount.tooSmall' as const) : amount) : typed.trim() === '' ? null : readCount(typed),
          };
        });
  const lines: readonly ConsumptionLine[] = used.flatMap(({ line, quantity }) =>
    typeof quantity === 'number' && quantity > 0 ? [{ itemId: line.itemId, quantity, unit: line.unit }] : [],
  );
  const usedProblem = ({ quantity }: (typeof used)[number]): string | undefined =>
    quantity === null ? t('inventory.quantityMissing') : typeof quantity === 'string' ? t(quantity) : lines.length === 0 ? t('amount.tooSmall') : undefined;
  const goodProblem = typeof good === 'string' ? t(good) : made === 0 && typeof failed === 'number' ? t('inventory.batch.nothingMade') : undefined;
  const failedProblem = typeof failed === 'string' ? t(failed) : undefined;

  const refused = async (request: BatchRequest, taken: readonly ConsumptionLine[], result: InventoryFailure): Promise<void> => {
    const isShort = result.code === 'insufficient-stock' && result.shortfalls !== undefined;
    if (!isShort && result.status !== 400 && result.status !== 409) {
      setFailure(describeFailure(result, texts));
      return;
    }
    // The recipe, or the stock, is not what it was when the dialog opened.
    const now = await read();
    const name = recipe === undefined ? '' : itemName(recipe.product.itemId, items, texts);
    if (now.kind !== 'ready') {
      setFailure(describeFailure(result, texts));
      return;
    }
    setLoad(now);
    setIsStockCurrent(true);
    const current = now.recipes.find(({ id }) => id === request.recipeId);
    if (current !== undefined && recipe !== undefined && madeOf(current) !== madeOf(recipe)) {
      setDraft((entered) => (entered === null ? null : { ...entered, used: new Map() }));
      setFailure({ text: t('inventory.batch.recipeChanged', { name }) });
    } else if (isShort) {
      setShortages(shortagesOf(result.shortfalls ?? [], taken, now.items));
    } else if (current === undefined) {
      const next = now.recipes.length === 0 ? null : draftOf(now.recipes[0], decimalSign);
      setInitial(next);
      setDraft(next);
      setFailure({ text: t('inventory.batch.recipeGone', { name }) });
    } else if (result.code === 'recipe-empty' || current.lines.length === 0) {
      setFailure({ text: t('inventory.recipe.noLines', { name: current.name }) });
    } else {
      setFailure(describeFailure(result, texts));
    }
  };

  const submit = (): void => {
    if (draft === null || recipe === undefined) {
      return;
    }
    const hasBadDate = isExpiryWrong(draft.expiry);
    setIsChecked(true);
    setIsDateWrong(hasBadDate);
    setShortages([]);
    setFailure(null);
    if (recipe.lines.length === 0) {
      setFailure({ text: t('inventory.recipe.noLines', { name: recipe.name }) });
    }
    if (typeof good === 'string' || typeof failed === 'string' || goodProblem !== undefined || hasBadDate || recipe.lines.length === 0 || used.some(usedProblem)) {
      recording.stop();
      return;
    }
    const request: BatchRequest = {
      recipeId: recipe.id,
      good,
      failed,
      expiresOn: expiryDay(draft.expiry),
      lines: draft.used.size === 0 ? null : lines,
    };
    const key = newId();
    recording.run(
      () => api.createBatch(request, key),
      onRecorded,
      (result) => refused(request, lines, result),
    );
  };

  const missing = stillMissing(shortages, items);
  const note = recipe === undefined || made === 0 ? null : (noteFor?.(recipe, made, items) ?? null);
  const unit = recipe === undefined ? '' : unitText(recipe.product.unit, 2, texts);

  return (
    <>
      <RecordDialog
        recording={recording}
        title={t('inventory.batch.open')}
        submitLabel={t('inventory.batch.submit')}
        onSubmit={recipe === undefined ? null : submit}
        unsaved={t('inventory.batch.unsaved')}
        problem={
          <>
            {failure !== null && <ProblemAlert problem={failure} sx={{ mx: 2, flexShrink: 0 }} />}
            {missing.length > 0 && (
              <ShortageList shortages={missing} items={items} onCorrect={setCounting}>
                <Typography variant="body2">{t('inventory.batch.short')}</Typography>
              </ShortageList>
            )}
          </>
        }
      >
        {load.kind === 'loading' && (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
            <CircularProgress aria-label={t('inventory.recipes.loading')} />
          </Box>
        )}
        {load.kind === 'failed' && (
          <Stack spacing={2}>
            <ProblemAlert problem={describeFailure(load.failure, texts)} />
            <Box>
              <Button
                variant="outlined"
                onClick={() => {
                  setLoad({ kind: 'loading' });
                  setAttempt((n) => n + 1);
                }}
              >
                {t('inventory.tryAgain')}
              </Button>
            </Box>
          </Stack>
        )}
        {load.kind === 'ready' && recipe === undefined && (
          <Stack spacing={2}>
            <Typography>{t('inventory.batch.none', { mode: t('inventory.recipes.mode.forStock') })}</Typography>
            {openRecipes !== null && (
              <Box>
                <Button variant="outlined" onClick={() => recording.closeFor(openRecipes)}>
                  {t('inventory.recipes.open')}
                </Button>
              </Box>
            )}
          </Stack>
        )}
        {draft !== null && recipe !== undefined && (
          <Stack spacing={2}>
            <TextField
              select
              label={t('inventory.batch.product')}
              value={recipe.id}
              onChange={(e) => {
                const next = recipes.find(({ id }) => id === Number(e.target.value));
                if (next !== undefined) {
                  edit({ ...draftOf(next, decimalSign), expiry: draft.expiry });
                }
              }}
              slotProps={{ select: { native: true } }}
            >
              {[...recipes]
                .map(({ id, product }) => ({ id, name: itemName(product.itemId, items, texts) }))
                .sort((a, b) => a.name.localeCompare(b.name))
                .map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
            </TextField>
            <TextField
              label={t('inventory.batch.good', { unit })}
              autoComplete="off"
              value={draft.good}
              onChange={(e) => edit({ good: e.target.value })}
              error={isChecked && goodProblem !== undefined}
              helperText={(isChecked ? goodProblem : undefined) ?? note}
              slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
            />
            {draft.failed === null ? (
              <Box>
                <Button
                  onClick={() => {
                    edit({ failed: '' });
                    setTimeout(() => failedField.current?.focus()); // once it is there
                  }}
                >
                  {t('inventory.batch.someFailed')}
                </Button>
              </Box>
            ) : (
              <TextField
                inputRef={failedField}
                label={t('inventory.batch.failed', { unit })}
                autoComplete="off"
                value={draft.failed}
                onChange={(e) => edit({ failed: e.target.value })}
                error={isChecked && failedProblem !== undefined}
                helperText={isChecked && failedProblem !== undefined ? failedProblem : t('inventory.batch.failedHelp')}
                slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
              />
            )}
            <Stack spacing={2} component="section" aria-label={t('inventory.batch.used')}>
              <Box>
                <Typography variant="subtitle1" component="h3">
                  {t('inventory.batch.used')}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {t(recipe.lines.length === 0 ? 'inventory.recipes.noLines' : 'inventory.batch.usedHelp')}
                </Typography>
              </Box>
              {used.map((entry) => {
                const { line, text } = entry;
                const stock = items.find((x) => x.id === line.itemId);
                const problem = isChecked && goodProblem === undefined ? usedProblem(entry) : undefined;
                const fieldId = `${id}-used-${line.id}`;
                // The name beside the field, not in it: there a long one is cut off.
                return (
                  <Box key={line.id} sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
                    <Box sx={{ flex: '1 1 0', minWidth: 0, overflowWrap: 'anywhere' }}>
                      <Typography component="label" htmlFor={fieldId}>
                        {`${itemName(line.itemId, items, texts)} (${unitText(line.unit, 2, texts)})`}
                      </Typography>
                      {stock !== undefined && (
                        <Typography variant="body2" color="text.secondary">
                          {t('inventory.deduction.inStock', { amount: formatQuantity(stock.amount, stock.baseUnit, texts) })}
                        </Typography>
                      )}
                    </Box>
                    <TextField
                      id={fieldId}
                      size="small"
                      autoComplete="off"
                      value={text}
                      onChange={(e) => edit({ used: new Map([...draft.used, [line.id, e.target.value]]) })}
                      error={problem !== undefined}
                      helperText={problem}
                      sx={{ width: '8rem', flexShrink: 0 }}
                      slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 }, formHelperText: { sx: { mx: 0 } } }}
                    />
                  </Box>
                );
              })}
            </Stack>
            <ExpiryField value={draft.expiry} last={lastSpan} isWrong={isChecked && isDateWrong} onChange={(expiry) => edit({ expiry })} />
          </Stack>
        )}
      </RecordDialog>
      {counting !== null && (
        <CountDialog
          item={counting}
          isCurrent={isStockCurrent}
          unconfirmedRef={unconfirmed}
          api={api}
          onClose={() => {
            // Also without a correction: one may have arrived although there was no answer.
            void read().then((now) => {
              if (now.kind === 'ready') {
                setLoad(now);
              }
              setIsStockCurrent(now.kind === 'ready');
              setFailure(now.kind === 'failed' ? describeFailure(now.failure, texts) : null);
              setCounting(null);
            });
          }}
        />
      )}
    </>
  );
}
