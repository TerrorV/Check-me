import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { InventoryApi, InventoryFailure, Recipe, StockItem } from './client';
import { describeFailure, isGone } from './failures';
import { lazyPart } from './lazyPart';
import { OptionalPart } from './OptionalPart';
import { ProblemAlert } from './ProblemAlert';
import { RecipeDialog } from './RecipeDialog';
import { describeLines, describeProduct } from './recipeFormat';

// Not part of the start: it brings the texts and the calls of "Insights".
const CostOfMaking = lazyPart(() => import('./CostOfMaking').then((module) => module.CostOfMaking));

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly recipe: Recipe };

interface MadeOfCardProps {
  readonly item: StockItem;
  readonly items: readonly StockItem[];
  readonly api: InventoryApi;
  readonly onItems: (items: readonly StockItem[]) => void;
  /** The recipe was saved or deleted, which `message` says, or is gone: the items may say something else now. */
  readonly onChanged: (message: string | null) => void;
  /** This item, or one that goes into it, has a selling price or takes another unit now. */
  readonly onItem: (item: StockItem) => void;
  readonly onNotice: (message: string) => void;
}

/** On an item: what it is made of and what that costs, or the way to say it (InventoryService PLAN D20, D22). */
export function MadeOfCard({ item, items, api, onItems, onChanged, onItem, onNotice }: MadeOfCardProps) {
  const texts = useTexts();
  const { t } = texts;
  const recipeId = item.madeBy?.recipeId ?? null;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const titleId = `made-of-${item.id}-title`;

  // The latest onChanged, so a new closure from the parent does not load the recipe again.
  const changedRef = useRef(onChanged);
  useEffect(() => {
    changedRef.current = onChanged;
  });

  useEffect(() => {
    if (recipeId === null) {
      return undefined;
    }
    let live = true;
    void api.getRecipe(recipeId).then((result) => {
      if (!live) {
        return;
      }
      setLoad(result.ok ? { kind: 'ready', recipe: result.value } : { kind: 'failed', failure: result });
      if (!result.ok && isGone(result)) {
        changedRef.current(null);
      }
    });
    return () => {
      live = false;
    };
  }, [api, recipeId, attempt]);

  // One recipe can follow another here, and nothing be known of the next one yet.
  const recipe = recipeId !== null && load.kind === 'ready' && load.recipe.id === recipeId ? load.recipe : null;
  const failure = recipeId !== null && load.kind === 'failed' ? load.failure : null;
  const product = recipe === null ? null : describeProduct(recipe, items, texts);

  const changed = (message: string): void => {
    setOpen(false);
    setAttempt((n) => n + 1);
    onChanged(message);
  };

  return (
    <Stack spacing={1} component="section" aria-labelledby={titleId}>
      <Typography id={titleId} variant="subtitle1" component="h3">
        {t('inventory.recipes.madeOf')}
      </Typography>
      {recipeId === null && (
        <Typography variant="body2" color="text.secondary">
          {t('inventory.recipes.item.ask')}
        </Typography>
      )}
      {recipeId !== null && recipe === null && failure === null && (
        <Box>
          <CircularProgress size={24} aria-label={t('inventory.recipes.item.loading')} />
        </Box>
      )}
      {recipe !== null && (
        <>
          <Typography sx={{ overflowWrap: 'anywhere' }}>{describeLines(recipe, items, texts)}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
            {product}
          </Typography>
        </>
      )}
      {failure !== null && <ProblemAlert problem={describeFailure(failure, texts)} />}
      <div>
        {failure !== null ? (
          <Button
            variant="outlined"
            onClick={() => {
              setLoad({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            {t('inventory.tryAgain')}
          </Button>
        ) : (
          <Button variant="outlined" disabled={recipeId !== null && recipe === null} onClick={() => setOpen(true)}>
            {t(recipeId === null ? 'inventory.recipes.item.add' : 'inventory.recipes.item.change')}
          </Button>
        )}
      </div>
      {recipe !== null && (
        <OptionalPart>
          <CostOfMaking {...{ api, item, items, recipe, onItem, onNotice }} onRecipe={(saved) => setLoad({ kind: 'ready', recipe: saved })} />
        </OptionalPart>
      )}
      {open && (
        <RecipeDialog
          api={api}
          recipe={recipe}
          product={item}
          items={items}
          onItems={onItems}
          onSaved={(saved) => changed(t('inventory.recipes.saved', { name: saved.name }))}
          onDeleted={(gone) => changed(t('inventory.recipes.deleted', { name: gone.name }))}
          onClose={() => setOpen(false)}
        />
      )}
    </Stack>
  );
}
