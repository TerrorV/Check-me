import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { Unit } from '../store/types';
import { describeFailure, type ConsumptionProposal, type InventoryApi, type Recipe, type StockItem } from './client';
import { ProposalCard } from './ProposalCard';
import { RecipeProposeForm } from './RecipeProposeForm';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | {
      readonly kind: 'ready';
      readonly proposals: readonly ConsumptionProposal[];
      readonly items: readonly StockItem[];
      readonly recipes: readonly Recipe[];
    };

async function loadAll(api: InventoryApi): Promise<Load> {
  const [proposals, items, recipes] = await Promise.all([api.getProposals('proposed'), api.getItems(), api.getRecipes()]);
  if (!proposals.ok) {
    return { kind: 'failed', message: describeFailure(proposals) };
  }
  if (!items.ok) {
    return { kind: 'failed', message: describeFailure(items) };
  }
  if (!recipes.ok) {
    return { kind: 'failed', message: describeFailure(recipes) };
  }
  return { kind: 'ready', proposals: proposals.value, items: items.value, recipes: recipes.value };
}

/**
 * Deductions (InventoryService PLAN D9): proposed consumption, oldest first, each edited, confirmed or rejected here;
 * a recipe and servings create a new proposal.
 */
export function DeductionsScreen({ api }: { readonly api: InventoryApi }) {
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

  const done = (proposal: ConsumptionProposal, message: string): void => {
    setNotice({ severity: 'success', text: message });
    remove(proposal);
    // A confirmation changed stock: take the server's amounts for the remaining cards.
    if (proposal.status === 'confirmed') {
      void api.getItems().then((items) => {
        if (items.ok) {
          update(() => ({ items: items.value }));
        }
      });
    }
  };

  if (load.kind === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
        <CircularProgress aria-label="Loading deductions" />
      </Box>
    );
  }

  if (load.kind === 'failed') {
    return (
      <Stack spacing={2} sx={{ p: 2 }}>
        <Alert severity="error">{load.message}</Alert>
        <Box>
          <Button variant="outlined" onClick={reload}>
            Try again
          </Button>
        </Box>
      </Stack>
    );
  }

  const items = new Map(load.items.map((item) => [item.id, item]));

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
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
                text: `Proposed ${recipe.name} for ${servings} ${servings === 1 ? 'serving' : 'servings'}. Check the lines, then confirm.`,
              });
              update((ready) => ({ proposals: [...ready.proposals, proposal] }));
            }}
            onRecipeGone={(recipe) => {
              setNotice({ severity: 'info', text: `${recipe.name} is no longer in InventoryService.` });
              update((ready) => ({ recipes: ready.recipes.filter((r) => r.id !== recipe.id) }));
            }}
          />
        </CardContent>
      </Card>
      <Typography variant="subtitle1" component="h2">
        To confirm
      </Typography>
      {load.proposals.length === 0 ? (
        <Typography color="text.secondary" sx={{ textAlign: 'center', py: 4 }}>
          Nothing to confirm.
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
        <Button onClick={reload}>Refresh</Button>
      </Box>
    </Stack>
  );
}
