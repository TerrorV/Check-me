import { useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import RemoveRounded from '@mui/icons-material/RemoveRounded';
import SearchRounded from '@mui/icons-material/SearchRounded';
import { useTexts } from '../i18n/context';
import { quantityText } from '../screens/amount';
import { newId } from '../store/newId';
import type { Unit } from '../store/types';
import type { ConsumptionLine, InventoryApi, InventoryFailure, Sale, SaleRequest, StockItem } from './client';
import { describeFailure, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { RecordDialog } from './RecordDialog';
import { describeAmounts } from './recordFormat';
import { round3, shortagesOf, takenBy, type Shortage } from './shortage';
import { ShortageList } from './ShortageList';
import { formatQuantity, unitText } from './stockFormat';
import { readCount } from './typedQuantity';
import { useRecording } from './useRecording';

/** How much was sold of an item, as typed. */
interface Pick {
  readonly quantity: string;
  readonly unit: Unit;
}
type Picks = ReadonlyMap<number, Pick>;

/** What one tap on plus or minus is: nobody sells flour by the gram. */
const step = (unit: Unit): number => (unit === 'g' || unit === 'ml' ? 100 : 1);

function usualUnit({ defaultConsumptionUnit, baseUnit, allowedUnits }: StockItem): Unit {
  return [defaultConsumptionUnit, baseUnit].find((unit) => unit !== null && allowedUnits.includes(unit)) ?? allowedUnits[0];
}

function firstPick(item: StockItem): Pick {
  const unit = usualUnit(item);
  return { quantity: String(step(unit)), unit };
}

interface SaleDialogProps {
  readonly api: InventoryApi;
  readonly items: readonly StockItem[];
  /** Sold once already when it opens. */
  readonly item?: StockItem;
  readonly onRecorded: (sale: Sale) => void;
  readonly onClose: () => void;
}

/** What was sold: a tap on plus for each, and done (InventoryService PLAN D20). */
export function SaleDialog({ api, items: known, item: first, onRecorded, onClose }: SaleDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  /** As they were read here, after a refusal. */
  const [fresh, setFresh] = useState<readonly StockItem[] | null>(null);
  const items = fresh ?? known;
  const [initial] = useState<Picks>(() => new Map(first === undefined ? [] : [[first.id, firstPick(first)]]));
  const [picks, setPicks] = useState(initial);
  const [query, setQuery] = useState('');
  /** Whether to show what is wrong with it: once it was to be recorded. */
  const [isChecked, setIsChecked] = useState(false);
  const [short, setShort] = useState<{ readonly request: SaleRequest; readonly shortages: readonly Shortage[] } | null>(null);
  const [failure, setFailure] = useState<Problem | null>(null);

  const read = [...picks].map(([itemId, { quantity, unit }]) => ({ itemId, unit, quantity: readCount(quantity) }));
  const sold = read.filter((line): line is ConsumptionLine & { unit: Unit } => typeof line.quantity === 'number' && line.quantity > 0);
  const isWrong = read.some(({ quantity }) => typeof quantity === 'string');
  const contentOf = (all: Picks): string => JSON.stringify([...all].filter(([, { quantity }]) => readCount(quantity) !== 0));
  const recording = useRecording({ isChanged: contentOf(picks) !== contentOf(initial), onClose });

  const edit = (item: StockItem, pick: Pick | null): void => {
    setPicks((current) => {
      const next = new Map(current);
      if (pick === null) {
        next.delete(item.id);
      } else {
        next.set(item.id, pick);
      }
      return next;
    });
    setIsChecked(false);
    setShort(null);
    setFailure(null);
  };

  const refused = async (request: SaleRequest, result: InventoryFailure): Promise<void> => {
    const isShort = result.code === 'insufficient-stock' && result.shortfalls !== undefined;
    if (!isShort && result.code !== 'recipe-empty' && result.status !== 400) {
      setFailure(describeFailure(result, texts));
      return;
    }
    // The answer names items by their ID, or does not say which one it is about.
    const [now, recipes] = await Promise.all([api.getItems(), api.getRecipes()]);
    const stock = now.ok ? now.value : items;
    const made = recipes.ok ? recipes.value : [];
    if (now.ok) {
      setFresh(now.value);
    }
    if (isShort) {
      setShort({ request, shortages: shortagesOf(result.shortfalls ?? [], takenBy(request.items, stock, made), stock) });
      return;
    }
    const gone = request.items.filter(({ itemId }) => !stock.some((x) => x.id === itemId));
    if (gone.length > 0) {
      const names = gone.map(({ itemId }) => items.find((x) => x.id === itemId)?.name ?? '');
      setPicks((current) => new Map([...current].filter(([itemId]) => !gone.some((x) => x.itemId === itemId))));
      setFailure({ text: t('inventory.itemGone', { name: texts.formatList(names) }) });
      return;
    }
    const empty = made.find(({ lines, product }) => lines.length === 0 && request.items.some(({ itemId }) => itemId === product?.itemId));
    setFailure(
      result.code === 'recipe-empty' && empty !== undefined ? { text: t('inventory.recipe.noLines', { name: empty.name }) } : describeFailure(result, texts),
    );
  };

  const record = (request: SaleRequest): void => {
    const key = newId();
    recording.run(
      () => api.createSale(request, key),
      onRecorded,
      (result) => refused(request, result),
    );
  };

  const submit = (): void => {
    setIsChecked(true);
    setShort(null);
    setFailure(null);
    if (isWrong || sold.length === 0) {
      setQuery(''); // what is wrong may be hidden
      if (!isWrong) {
        setFailure({ text: t('inventory.sale.nothing') });
      }
      recording.stop();
      return;
    }
    record({ items: sold, recordShort: false });
  };

  const needle = query.trim().toLocaleLowerCase();
  // What it was opened for comes first, and nothing moves while things are picked.
  const sorted = useMemo(
    () => [...items].sort((a, b) => Number(b.id === first?.id) - Number(a.id === first?.id) || a.name.localeCompare(b.name)),
    [items, first],
  );
  const shown = sorted.filter(({ name }) => name.toLocaleLowerCase().includes(needle));
  const sections = [
    { title: t('inventory.sale.made'), rows: shown.filter(({ madeBy }) => madeBy !== null) },
    { title: t('inventory.sale.rest'), rows: shown.filter(({ madeBy }) => madeBy === null) },
  ].filter(({ rows }) => rows.length > 0);
  const hasBoth = items.some(({ madeBy }) => madeBy !== null) && items.some(({ madeBy }) => madeBy === null);

  return (
    <RecordDialog
      recording={recording}
      title={t('inventory.sale.open')}
      submitLabel={t('inventory.sale.submit')}
      onSubmit={submit}
      unsaved={t('inventory.sale.unsaved')}
      problem={
        <>
          <Typography aria-live="polite" variant="body2" sx={{ px: 3, py: 1, flexShrink: 0, overflowWrap: 'anywhere' }}>
            {sold.length === 0 ? '' : describeAmounts(sold, items, texts)}
          </Typography>
          {failure !== null && <ProblemAlert problem={failure} sx={{ mx: 2, flexShrink: 0 }} />}
          {short !== null && (
            <ShortageList shortages={short.shortages} items={items}>
              <Typography variant="body2">{t('inventory.sale.short')}</Typography>
              <Button
                color="inherit"
                variant="outlined"
                size="small"
                disabled={recording.busy}
                sx={{ mt: 1 }}
                onClick={() => record({ ...short.request, recordShort: true })}
              >
                {t('inventory.sale.anyway')}
              </Button>
            </ShortageList>
          )}
        </>
      }
    >
      <Stack spacing={1}>
        <TextField
          type="search"
          size="small"
          label={t('inventory.stock.search')}
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault(); // it looks for something; it does not record
            }
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded />
                </InputAdornment>
              ),
            },
          }}
        />
        {shown.length === 0 && <Typography color="text.secondary">{t('inventory.stock.noMatch', { query: query.trim() })}</Typography>}
        {sections.map(({ title, rows }) => (
          <Box key={title}>
            {hasBoth && (
              <Typography variant="subtitle2" component="h3" color="text.secondary" sx={{ pt: 1 }}>
                {title}
              </Typography>
            )}
            <List disablePadding aria-label={title}>
              {rows.map((item) => (
                <SaleRow key={item.id} item={item} pick={picks.get(item.id) ?? null} isChecked={isChecked} onEdit={(pick) => edit(item, pick)} />
              ))}
            </List>
          </Box>
        ))}
      </Stack>
    </RecordDialog>
  );
}

interface SaleRowProps {
  readonly item: StockItem;
  readonly pick: Pick | null;
  readonly isChecked: boolean;
  /** Null: not sold after all. */
  readonly onEdit: (pick: Pick | null) => void;
}

function SaleRow({ item, pick, isChecked, onEdit }: SaleRowProps) {
  const texts = useTexts();
  const { t } = texts;
  const more = useRef<HTMLButtonElement>(null);
  const count = pick === null ? 0 : readCount(pick.quantity);
  const problem = isChecked && typeof count === 'string' ? t(count) : undefined;

  const add = (direction: 1 | -1): void => {
    if (pick === null) {
      onEdit(firstPick(item));
      return;
    }
    const next = round3((typeof count === 'number' ? count : 0) + direction * step(pick.unit));
    if (next > 0) {
      onEdit({ ...pick, quantity: quantityText({ quantity: next }, texts) });
    } else {
      onEdit(null);
      more.current?.focus(); // minus goes away
    }
  };

  return (
    <ListItem disableGutters divider>
      <Box role="group" aria-label={item.name} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, width: '100%' }}>
        <Box sx={{ flex: '1 1 0', minWidth: '6rem', overflowWrap: 'anywhere' }}>
          <Typography>{item.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            {item.madeBy?.mode === 'toOrder'
              ? t('inventory.recipes.is.toOrder')
              : t('inventory.deduction.inStock', { amount: formatQuantity(item.amount, item.baseUnit, texts) })}
          </Typography>
        </Box>
        {pick !== null && (
          <>
            <IconButton aria-label={t('inventory.sale.less', { name: item.name })} onClick={() => add(-1)}>
              <RemoveRounded />
            </IconButton>
            <TextField
              size="small"
              autoComplete="off"
              value={pick.quantity}
              onChange={(e) => onEdit({ ...pick, quantity: e.target.value })}
              error={problem !== undefined}
              sx={{ width: '4.5rem', '& input': { px: 0.5 } }}
              slotProps={{
                htmlInput: {
                  inputMode: 'decimal',
                  maxLength: 13,
                  'aria-label': t('amount.quantity'),
                  'aria-describedby': problem === undefined ? undefined : `sale-${item.id}-problem`,
                  style: { textAlign: 'center' },
                },
              }}
            />
          </>
        )}
        <IconButton ref={more} color="primary" aria-label={t('inventory.sale.more', { name: item.name })} onClick={() => add(1)}>
          <AddRounded />
        </IconButton>
        {pick !== null && item.allowedUnits.length > 1 && (
          <Box sx={{ flexBasis: '100%', display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
            <ToggleButtonGroup
              exclusive
              size="small"
              aria-label={t('amount.unit')}
              value={pick.unit}
              onChange={(_, unit: Unit | null) => {
                if (unit !== null) {
                  onEdit({ ...pick, unit });
                }
              }}
            >
              {item.allowedUnits.map((unit) => (
                <ToggleButton key={unit} value={unit} sx={{ textTransform: 'none', px: 1.5 }}>
                  {unitText(unit, 2, texts)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
        )}
        {problem !== undefined && (
          <Typography id={`sale-${item.id}-problem`} variant="body2" color="error" sx={{ flexBasis: '100%', textAlign: 'right' }}>
            {problem}
          </Typography>
        )}
      </Box>
    </ListItem>
  );
}
