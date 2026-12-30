import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Unit } from '../store/types';
import type { ConsumptionProposal, InventoryApi, InventoryFailure, Recipe, StockItem } from './client';
import { describeFailure } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { ProposalCard } from './ProposalCard';
import { RecipeProposeForm } from './RecipeProposeForm';
import { inventoryHash } from './route';
import { SellAndMake } from './SellAndMake';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly failure: InventoryFailure }
  | {
      readonly kind: 'ready';
      readonly proposals: readonly ConsumptionProposal[];
      readonly items: readonly StockItem[];
      readonly recipes: readonly Recipe[];
    };

async function loadAll(api: InventoryApi): Promise<Load> {
  const [proposals, items, recipes] = await Promise.all([api.getProposals('proposed'), api.getItems(), api.getRecipes()]);
  if (!proposals.ok) {
    return { kind: 'failed', failure: proposals };
  }
  if (!items.ok) {
    return { kind: 'failed', failure: items };
  }
  if (!recipes.ok) {
    return { kind: 'failed', failure: recipes };
  }
  return { kind: 'ready', proposals: proposals.value, items: items.value, recipes: recipes.value };
}

/**
 * Deductions (InventoryService PLAN D9): proposed consumption, oldest first, each edited, confirmed or rejected here;
 * a recipe and servings create a new proposal.
 */
export function DeductionsScreen({ api }: { readonly api: InventoryApi }) {
  const texts = useTexts();
  const { t } = texts;
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState<{ readonly severity: 'success' | 'info'; readonly text: string } | null>(null);

  useEffect(() => {
    let live = true;
    void loadAll(api).then((result) => {
      if (live) {
        setLoad(result);
      }
    });
    return () => {
      live = false;
    };
  }, [api, attempt]);

  const reload = (): void => {
    setLoad({ kind: 'loading' });
    setNotice(null);
    setAttempt((n) => n + 1);
  };

  const update = (change: (ready: Extract<Load, { kind: 'ready' }>) => Partial<Extract<Load, { kind: 'ready' }>>): void => {
    setLoad((current) => (current.kind === 'ready' ? { ...current, ...change(current) } : current));
  };

  const remove = (proposal: ConsumptionProposal): void => {
    update((ready) => ({ proposals: ready.proposals.filter((p) => p.id !== proposal.id) }));
  };

  /** Stock changed: take the server's amounts for the cards. */
  const refreshItems = (): void => {
    void api.getItems().then((items) => {
      if (items.ok) {
        update(() => ({ items: items.value }));
      }
    });
  };

  const done = (proposal: ConsumptionProposal, message: string): void => {
    setNotice({ severity: 'success', text: message });
    remove(proposal);
    if (proposal.status === 'confirmed') {
      refreshItems();
    }
  };

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label={t('inventory.deduction.loading')} />
      </Box>
    );
  }

  if (load.kind === 'failed') {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <ProblemAlert problem={describeFailure(load.failure, texts)} />
        <Box>
          <Button variant="outlined" onClick={reload}>
            {t('inventory.tryAgain')}
          </Button>
        </Box>
      </Stack>
    );
  }

  const items = new Map(load.items.map((item) => [item.id, item]));

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {load.items.length > 0 && <SellAndMake api={api} items={load.items} onChanged={refreshItems} />}
      {notice !== null && (
        <Alert severity={notice.severity} role="status" onClose={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}
      <Card variant="outlined">
        <CardContent>
          <RecipeProposeForm
            recipes={load.recipes}
            api={api}
            onProposed={(proposal, recipe, servings) => {
              setNotice({
                severity: 'success',
                text: t('inventory.recipe.proposed', { name: recipe.name, count: servings }),
              });
              update((ready) => ({ proposals: [...ready.proposals, proposal] }));
            }}
            onRecipeGone={(recipe) => {
              setNotice({ severity: 'info', text: t('inventory.recipe.gone', { name: recipe.name }) });
              update((ready) => ({ recipes: ready.recipes.filter((r) => r.id !== recipe.id) }));
            }}
          />
          <Button component="a" href={inventoryHash('recipes')} sx={{ mt: 1 }}>
            {t('inventory.recipes.open')}
          </Button>
        </CardContent>
      </Card>
      <Typography variant="subtitle1" component="h2">
        {t('inventory.deduction.toConfirm')}
      </Typography>
      {load.proposals.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          {t('inventory.deduction.empty')}
        </Typography>
      ) : (
        load.proposals.map((proposal) => (
          <ProposalCard
            key={proposal.id}
            proposal={proposal}
            items={items}
            api={api}
            onChange={(changed) =>
              update((ready) => ({ proposals: ready.proposals.map((p) => (p.id === changed.id ? changed : p)) }))
            }
            onDone={done}
            onGone={(gone, message) => {
              setNotice({ severity: 'info', text: message });
              remove(gone);
            }}
            onAllowedUnits={(itemId: number, allowed: readonly Unit[]) =>
              update((ready) => ({
                items: ready.items.map((item) => (item.id === itemId ? { ...item, allowedUnits: allowed } : item)),
              }))
            }
          />
        ))
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
        <Button onClick={reload}>{t('inventory.refresh')}</Button>
      </Box>
    </Stack>
  );
}
