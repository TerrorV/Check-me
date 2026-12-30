import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi, InventoryFailure, Recipe, StockItem } from './client';
import { describeFailure } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { RecipeDialog } from './RecipeDialog';
import { describeLines, describeProduct } from './recipeFormat';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | { readonly kind: 'ready'; readonly recipes: readonly Recipe[]; readonly items: readonly StockItem[] };

/** Every recipe with what goes into it and what it makes; a tap opens one to change or delete it (InventoryService PLAN D20). */
export function RecipesScreen({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const { t } = texts;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [open, setOpen] = useState<Recipe | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const read = useCallback(async (): Promise<Load> => {
    const [recipes, items] = await Promise.all([api.getRecipes(), api.getItems()]);
    if (!recipes.ok) {
      return { kind: 'failed', failure: recipes };
    }
    return items.ok ? { kind: 'ready', recipes: recipes.value, items: items.value } : { kind: 'failed', failure: items };
  }, [api]);

  useEffect(() => {
    let live = true;
    void read().then((result) => {
      if (live) {
        setLoad(result);
      }
    });
    return () => {
      live = false;
    };
  }, [read]);

  const reload = (): void => {
    setLoad({ kind: 'loading' });
    void read().then(setLoad);
  };

  const closed = (message: string | null): void => {
    setOpen(null);
    setNotice(message);
    // What was here stays in view meanwhile, and focus with it.
    void read().then(setLoad);
  };

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('inventory.recipes.loading')} />
      </Box>
    );
  }

  if (load.kind === 'failed') {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        {notice !== null && (
          <Alert severity="success" role="status">
            {notice}
          </Alert>
        )}
        <ProblemAlert problem={describeFailure(load.failure, texts)} />
        <Box>
          <Button variant="outlined" onClick={reload}>
            {t('inventory.tryAgain')}
          </Button>
        </Box>
      </Stack>
    );
  }

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {notice !== null && (
        <Alert severity="success" role="status" onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      <Box>
        <Button variant="contained" startIcon={<AddRounded />} onClick={() => setOpen('new')}>
          {t('inventory.recipes.add')}
        </Button>
      </Box>
      {load.recipes.length === 0 ? (
        <Typography color="text.secondary">{t('inventory.recipes.empty')}</Typography>
      ) : (
        <List disablePadding aria-label={t('inventory.recipes.title')}>
          {load.recipes.map((recipe) => {
            const product = describeProduct(recipe, load.items, texts);
            return (
              <ListItem key={recipe.id} disablePadding divider>
                <ListItemButton onClick={() => setOpen(recipe)}>
                  <ListItemText
                    primary={recipe.name}
                    secondary={
                      <>
                        {describeLines(recipe, load.items, texts)}
                        {product !== null && (
                          <Box component="span" sx={{ display: 'block' }}>
                            {product}
                          </Box>
                        )}
                      </>
                    }
                    sx={{ overflowWrap: 'anywhere' }}
                  />
                </ListItemButton>
              </ListItem>
            );
          })}
        </List>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <Button onClick={reload}>{t('inventory.refresh')}</Button>
      </Box>
      {open !== null && (
        <RecipeDialog
          api={api}
          recipe={open === 'new' ? null : open}
          items={load.items}
          onItems={(items) => setLoad((current) => (current.kind === 'ready' ? { ...current, items } : current))}
          onSaved={(saved) => closed(t('inventory.recipes.saved', { name: saved.name }))}
          onDeleted={(gone) => closed(t('inventory.recipes.deleted', { name: gone.name }))}
          onClose={() => closed(null)}
        />
      )}
    </Stack>
  );
}
