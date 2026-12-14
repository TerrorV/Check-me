import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { describeFailure, type ConsumptionProposal, type InventoryApi, type Recipe } from './client';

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
  const [recipeId, setRecipeId] = useState<number>(recipes[0]?.id ?? 0);
  /** Typed servings; null follows the recipe's own. */
  const [servingsText, setServingsText] = useState<string | null>(null);
  const [servingsError, setServingsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
      setServingsError('Use a whole number of 1 or more.');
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
      setError(`${recipe.name} has no lines left: their items were deleted.`);
      return;
    }
    setError(describeFailure(result));
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate aria-labelledby="recipe-propose-title">
      <Stack spacing={2}>
        <Typography id="recipe-propose-title" variant="subtitle1" component="h3">
          From a recipe
        </Typography>
        {recipes.length === 0 ? (
          <Typography color="text.secondary">No recipes yet.</Typography>
        ) : (
          <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 2 }}>
              <TextField
                select
                size="small"
                label="Recipe"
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
                    {`${r.name} (${r.servings} ${r.servings === 1 ? 'serving' : 'servings'})`}
                  </option>
                ))}
              </TextField>
              <TextField
                size="small"
                label="Servings"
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
            {error !== null && <Alert severity="error">{error}</Alert>}
            <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
              <Button type="submit" variant="contained" disabled={busy}>
                Propose
              </Button>
            </Stack>
          </>
        )}
      </Stack>
    </form>
  );
}
