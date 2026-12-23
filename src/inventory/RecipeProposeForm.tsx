import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { ConsumptionProposal, InventoryApi, Recipe } from './client';
import { describeFailure, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';

const servingsPattern = /^\d{1,4}$/;

interface RecipeProposeFormProps {
  readonly recipes: readonly Recipe[];
  readonly api: InventoryApi;
  /** A proposal was created from a recipe. */
  readonly onProposed: (proposal: ConsumptionProposal, recipe: Recipe, servings: number) => void;
  /** A 404: the recipe is gone. */
  readonly onRecipeGone: (recipe: Recipe) => void;
}

/** Picks a recipe and the servings to cook; InventoryService scales the recipe's lines into a new proposal. */
export function RecipeProposeForm({ recipes, api, onProposed, onRecipeGone }: RecipeProposeFormProps) {
  const texts = useTexts();
  const { t } = texts;
  const [recipeId, setRecipeId] = useState<number>(recipes[0]?.id ?? 0);
  /** Typed servings; null follows the recipe's own. */
  const [servingsText, setServingsText] = useState<string | null>(null);
  const [servingsError, setServingsError] = useState<string | null>(null);
  const [error, setError] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const recipe = recipes.find((r) => r.id === recipeId) ?? recipes[0];
  const shownServings = servingsText ?? String(recipe?.servings ?? '');

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    if (recipe === undefined) {
      return;
    }
    const text = shownServings.trim();
    const servings = Number(text);
    if (!servingsPattern.test(text) || servings < 1) {
      setServingsError(t('inventory.recipe.servingsWrong'));
      return;
    }
    setServingsError(null);
    setBusy(true);
    const result = await api.proposeRecipe(recipe.id, servings);
    setBusy(false);
    if (result.ok) {
      setServingsText(null);
      onProposed(result.value, recipe, servings);
      return;
    }
    if (result.status === 404) {
      onRecipeGone(recipe);
      return;
    }
    if (result.status === 409 && result.code === 'recipe-empty') {
      setError({ text: t('inventory.recipe.noLines', { name: recipe.name }) });
      return;
    }
    setError(describeFailure(result, texts));
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby="recipe-propose-title">
      <Stack spacing={2}>
        <Typography id="recipe-propose-title" variant="subtitle1" component="h3">
          {t('inventory.recipe.title')}
        </Typography>
        {recipes.length === 0 ? (
          <Typography color="text.secondary">{t('inventory.recipe.none')}</Typography>
        ) : (
          <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 2 }}>
              <TextField
                select
                size="small"
                label={t('inventory.recipe.pick')}
                value={recipe?.id ?? ''}
                onChange={(e) => {
                  setRecipeId(Number(e.target.value));
                  setServingsText(null);
                  setServingsError(null);
                  setError(null);
                }}
                sx={{ minWidth: '12rem', flexGrow: 1 }}
                slotProps={{ select: { native: true } }}
              >
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {t('inventory.recipe.option', { name: r.name, count: r.servings })}
                  </option>
                ))}
              </TextField>
              <TextField
                size="small"
                label={t('inventory.recipe.servings')}
                autoComplete="off"
                value={shownServings}
                onChange={(e) => {
                  setServingsText(e.target.value);
                  setServingsError(null);
                }}
                error={servingsError !== null}
                helperText={servingsError}
                sx={{ width: '7rem' }}
                slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4 } }}
              />
            </Stack>
            {error !== null && <ProblemAlert problem={error} />}
            <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
              <Button type="submit" variant="contained" disabled={busy}>
                {t('inventory.recipe.submit')}
              </Button>
            </Stack>
          </>
        )}
      </Stack>
    </form>
  );
}
