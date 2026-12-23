import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Texts } from '../i18n/messages';
import { parseAmount, quantityText } from '../screens/amount';
import type { Unit } from '../store/types';
import type { ConsumptionLine, ConsumptionProposal, InventoryApi, InventoryFailure, Shortfall, StockItem } from './client';
import { describeFailure, describeUnitRefusal, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { formatQuantity, formatWhen, proposalTitle, unitText } from './stockFormat';

/** A line as the form shows it: the quantity as typed. */
interface Draft {
  readonly itemId: number;
  readonly quantity: string;
  readonly unit: string;
}

function draftsOf(proposal: ConsumptionProposal, texts: Texts): Draft[] {
  return proposal.lines.map((line) => ({ itemId: line.itemId, quantity: quantityText(line, texts), unit: line.unit }));
}

interface ProposalCardProps {
  readonly proposal: ConsumptionProposal;
  readonly items: ReadonlyMap<number, StockItem>;
  readonly api: InventoryApi;
  /** New lines were saved. */
  readonly onChange: (proposal: ConsumptionProposal) => void;
  /** Confirmed or rejected here; `message` says what happened. */
  readonly onDone: (proposal: ConsumptionProposal, message: string) => void;
  /** InventoryService no longer has it as proposed (deleted, or decided elsewhere). */
  readonly onGone: (proposal: ConsumptionProposal, message: string) => void;
  /** A 422 named the units an item accepts. */
  readonly onAllowedUnits: (itemId: number, allowed: readonly Unit[]) => void;
}

/**
 * One proposed deduction: each line's quantity and unit can be edited (saved with "Save changes", or before
 * confirming); Confirm uses the stock up, all lines or none, and a 409 shows every short line; Reject drops it.
 */
export function ProposalCard({ proposal, items, api, onChange, onDone, onGone, onAllowedUnits }: ProposalCardProps) {
  const texts = useTexts();
  const { t } = texts;
  const [drafts, setDrafts] = useState<Draft[]>(() => draftsOf(proposal, texts));
  const [quantityErrors, setQuantityErrors] = useState<ReadonlyMap<number, string>>(new Map());
  const [unitErrors, setUnitErrors] = useState<ReadonlyMap<number, string>>(new Map());
  /** Short lines of the last confirm, by line index. */
  const [shortfalls, setShortfalls] = useState<ReadonlyMap<number, Shortfall>>(new Map());
  const [error, setError] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const nameOf = (itemId: number): string => items.get(itemId)?.name ?? t('inventory.itemNumber', { id: String(itemId) });
  const title = proposalTitle(proposal, texts);
  const titleId = `proposal-${proposal.id}-title`;

  const dirty = drafts.some((draft, index) => {
    const line = proposal.lines[index];
    return draft.unit !== line.unit || draft.quantity.trim() !== quantityText(line, texts);
  });

  const edit = (index: number, change: Partial<Draft>): void => {
    setDrafts((current) => current.map((draft, i) => (i === index ? { ...draft, ...change } : draft)));
    setNotice(null);
    setShortfalls(new Map());
    if (change.quantity !== undefined) {
      setQuantityErrors((current) => new Map([...current].filter(([i]) => i !== index)));
    }
    if (change.unit !== undefined) {
      setUnitErrors((current) => new Map([...current].filter(([i]) => i !== index)));
    }
  };

  /** The drafts as lines, or null after showing what is wrong with them. */
  const validLines = (): ConsumptionLine[] | null => {
    const errors = new Map<number, string>();
    const lines: ConsumptionLine[] = [];
    drafts.forEach((draft, index) => {
      const parsed = parseAmount(draft.quantity, null);
      if (!parsed.ok) {
        errors.set(index, t(parsed.error));
      } else if (parsed.amount === null) {
        errors.set(index, t('inventory.quantityMissing'));
      } else {
        lines.push({ itemId: draft.itemId, quantity: parsed.amount.quantity, unit: draft.unit });
      }
    });
    setQuantityErrors(errors);
    return errors.size === 0 ? lines : null;
  };

  /** Shows why a call failed; `lines` are the lines it sent or confirmed (with the server's ids for a confirm). */
  const fail = (result: InventoryFailure, lines: readonly (ConsumptionLine & { readonly id?: number })[]): void => {
    if (result.status === 404) {
      onGone(proposal, t('inventory.deduction.gone', { title }));
      return;
    }
    if (result.status === 409 && result.code === 'proposal-decided') {
      const key =
        result.proposalStatus === 'confirmed'
          ? 'inventory.deduction.wasConfirmed'
          : result.proposalStatus === 'rejected'
            ? 'inventory.deduction.wasRejected'
            : 'inventory.deduction.wasDecided';
      onGone(proposal, t(key, { title }));
      return;
    }
    if (result.status === 409 && result.code === 'insufficient-stock' && result.shortfalls !== undefined) {
      // A save before the confirm gave the lines new ids: match them against the lines that were confirmed.
      const ids = new Map(lines.map((line, index) => [line.id, index]));
      setShortfalls(
        new Map(
          result.shortfalls
            .map((shortfall) => [ids.get(shortfall.lineId), shortfall] as const)
            .filter((pair): pair is readonly [number, Shortfall] => pair[0] !== undefined),
        ),
      );
      setError({ text: t('inventory.deduction.shortLines', { count: result.shortfalls.length }) });
      return;
    }
    if (result.status === 409 && result.code === 'proposal-empty') {
      setError({ text: t('inventory.deduction.noLines') });
      return;
    }
    if (result.status === 422 && result.unit !== undefined) {
      const refused = result.unit;
      const accepted = result.allowedUnits ?? [];
      const at = lines.flatMap((line, index) => (line.unit === refused ? [index] : []));
      if (at.length === 1) {
        const itemId = lines[at[0]].itemId;
        if (accepted.length > 0) {
          onAllowedUnits(itemId, accepted);
        }
        setUnitErrors(new Map([[at[0], describeUnitRefusal(nameOf(itemId), refused, accepted, texts)]]));
        return;
      }
    }
    setError(describeFailure(result, texts));
  };

  /** Saves the drafts; the proposal with its new line ids, or null after showing why not. */
  const save = async (lines: readonly ConsumptionLine[]): Promise<ConsumptionProposal | null> => {
    const result = await api.replaceProposalLines(proposal.id, lines);
    if (!result.ok) {
      fail(result, lines);
      return null;
    }
    onChange(result.value);
    setDrafts(draftsOf(result.value, texts));
    return result.value;
  };

  const start = (): void => {
    setError(null);
    setNotice(null);
    setUnitErrors(new Map());
    setShortfalls(new Map());
  };

  const saveChanges = async (): Promise<void> => {
    start();
    const lines = validLines();
    if (lines === null) {
      return;
    }
    setBusy(true);
    const saved = await save(lines);
    setBusy(false);
    if (saved !== null) {
      setNotice(t('inventory.deduction.saved'));
    }
  };

  const confirm = async (): Promise<void> => {
    start();
    const lines = validLines();
    if (lines === null) {
      return;
    }
    setBusy(true);
    // Confirm what the card shows: unsaved edits are saved first.
    const current = dirty ? await save(lines) : proposal;
    if (current === null) {
      setBusy(false);
      return;
    }
    const result = await api.confirmProposal(proposal.id);
    setBusy(false);
    if (!result.ok) {
      fail(result, current.lines);
      return;
    }
    const used = current.lines.map((line) => `${nameOf(line.itemId)} ${formatQuantity(line.quantity, line.unit, texts)}`).join(', ');
    onDone(result.value, t('inventory.deduction.confirmed', { title, items: used }));
  };

  const reject = async (): Promise<void> => {
    start();
    setBusy(true);
    const result = await api.rejectProposal(proposal.id);
    setBusy(false);
    if (!result.ok) {
      fail(result, proposal.lines);
      return;
    }
    onDone(result.value, t('inventory.deduction.rejected', { title }));
  };

  return (
    <Card variant="outlined" component="section" aria-labelledby={titleId}>
      <CardContent>
        <Stack spacing={2}>
          <Box>
            <Typography id={titleId} variant="subtitle1" component="h3">
              {title}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t(`inventory.deduction.${proposal.kind}`)} · {formatWhen(proposal.createdAt, texts)}
            </Typography>
          </Box>
          {drafts.map((draft, index) => {
            const item = items.get(draft.itemId);
            const name = nameOf(draft.itemId);
            const units = item === undefined ? [draft.unit] : [...item.allowedUnits];
            const options = (units as string[]).includes(draft.unit) ? units : [...units, draft.unit];
            const quantityError = quantityErrors.get(index) ?? null;
            const unitError = unitErrors.get(index) ?? null;
            const shortfall = shortfalls.get(index);
            return (
              <Stack key={proposal.lines[index]?.id ?? index} spacing={1} role="group" aria-label={name}>
                <Typography variant="body1" sx={{ fontWeight: 500 }}>
                  {name}
                  {item !== undefined && (
                    <Typography component="span" variant="body2" color="text.secondary">
                      {` · ${t('inventory.deduction.inStock', { amount: formatQuantity(item.amount, item.baseUnit, texts) })}`}
                    </Typography>
                  )}
                </Typography>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 1 }}>
                  <TextField
                    size="small"
                    label={t('amount.quantity')}
                    autoComplete="off"
                    value={draft.quantity}
                    onChange={(e) => edit(index, { quantity: e.target.value })}
                    error={quantityError !== null}
                    helperText={quantityError}
                    sx={{ width: '9rem' }}
                    slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
                  />
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    aria-label={t('amount.unit')}
                    value={draft.unit}
                    onChange={(_, value: string | null) => {
                      if (value !== null) {
                        edit(index, { unit: value });
                      }
                    }}
                  >
                    {options.map((u) => (
                      <ToggleButton key={u} value={u} sx={{ textTransform: 'none', px: 1.5 }}>
                        {unitText(u, 2, texts)}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </Stack>
                {unitError !== null && (
                  <Typography variant="body2" color="error" role="alert">
                    {unitError}
                  </Typography>
                )}
                {shortfall !== undefined && (
                  <Typography variant="body2" color="error">
                    {t('inventory.deduction.short', {
                      available: formatQuantity(shortfall.available, shortfall.baseUnit, texts),
                      required: formatQuantity(shortfall.required, shortfall.baseUnit, texts),
                    })}
                  </Typography>
                )}
              </Stack>
            );
          })}
          {error !== null && <ProblemAlert problem={error} />}
          {notice !== null && (
            <Alert severity="success" role="status" onClose={() => setNotice(null)}>
              {notice}
            </Alert>
          )}
        </Stack>
      </CardContent>
      <CardActions sx={{ justifyContent: 'flex-end', flexWrap: 'wrap', rowGap: 1, px: 2, pb: 2 }}>
        <Button color="inherit" disabled={busy} onClick={() => void reject()}>
          {t('inventory.deduction.reject')}
        </Button>
        <Button variant="outlined" disabled={busy || !dirty} onClick={() => void saveChanges()}>
          {t('inventory.deduction.save')}
        </Button>
        <Button variant="contained" disabled={busy} onClick={() => void confirm()}>
          {t('inventory.deduction.confirm')}
        </Button>
      </CardActions>
    </Card>
  );
}
