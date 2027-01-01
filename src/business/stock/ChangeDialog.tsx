import { useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { InventoryApi, InventoryFailure, InventoryResult, StockItem, StockLocation } from '../../inventory/client';
import { describeFailure, isGone, type Problem } from '../../inventory/failures';
import { FormDialog } from '../../inventory/FormDialog';
import { findOrMakePlaces, maxPlaceName } from '../../inventory/itemPlaces';
import { createPlacesApi } from '../../inventory/placesClient';
import { parseThreshold } from '../../inventory/reorderFormat';
import { unitText } from '../../inventory/stockFormat';
import { useTexts } from '../../i18n/context';
import type { Unit } from '../../store/types';
import { useStockTexts } from './stockTexts';
import { labelled } from './words';

interface ChangeDialogProps {
  readonly api: InventoryApi;
  readonly items: readonly StockItem[];
  /** The names of the places there are. */
  readonly places: readonly string[];
  /** These were changed; when `isAll` is false the dialog stays open for the others. */
  readonly onChanged: (items: readonly StockItem[], isAll: boolean) => void;
  readonly onClose: () => void;
}

interface Change {
  readonly place: StockLocation | null;
  readonly thresholds: ReadonlyMap<Unit, number>;
}

/** The next one would fail in the same way. */
const isForAll = ({ status }: InventoryFailure): boolean => status === 0 || status === 401 || status === 403 || status === 429 || status >= 500;

/** Both of one item, each only when it is another one; the item as it is then. */
async function change(api: InventoryApi, item: StockItem, { place, thresholds }: Change): Promise<InventoryResult<StockItem>> {
  let result: InventoryResult<StockItem> = { ok: true, value: item };
  if (place !== null && !(item.locations.length === 1 && item.locations[0].id === place.id)) {
    result = await api.insights(createPlacesApi).setPlaces(item.id, [place.id]);
  }
  const threshold = thresholds.get(item.baseUnit);
  if (!result.ok || threshold === undefined || threshold === result.value.reorderThreshold) {
    return result;
  }
  const { reorderMode, reorderThreshold } = result.value;
  // As for one item: with its first threshold it is suggested, and whoever switched that off keeps it so.
  return api.updateReorderSettings(item.id, { threshold, mode: reorderMode === 'off' && reorderThreshold === null ? 'suggest' : reorderMode });
}

/** A place or a threshold for several items at once. What is left empty stays as it is. */
export function ChangeDialog({ api, items, places, onChanged, onClose }: ChangeDialogProps) {
  const texts = useTexts();
  const t = useStockTexts();
  const units = [...new Set(items.map(({ baseUnit }) => baseUnit))];
  const [place, setPlace] = useState('');
  const [typed, setTyped] = useState<Readonly<Partial<Record<Unit, string>>>>({});
  const [isChecked, setIsChecked] = useState(false);
  const [refusals, setRefusals] = useState(0);
  const [done, setDone] = useState<number | null>(null);
  const [failure, setFailure] = useState<Problem | null>(null);
  const read = units.map((unit) => ({ unit, threshold: parseThreshold(typed[unit] ?? '') }));
  const isEmpty = place.trim() === '' && read.every(({ threshold }) => threshold === null);

  const save = async (close: (saved: () => void) => void): Promise<void> => {
    setFailure(null);
    setIsChecked(true);
    if (isEmpty || read.some(({ threshold }) => threshold === undefined)) {
      setRefusals((n) => n + 1);
      return;
    }
    setDone(0);
    const found = place.trim() === '' ? { ok: true as const, value: [] } : await findOrMakePlaces(api, [place]);
    if (!found.ok) {
      setDone(null);
      setFailure(describeFailure(found, texts));
      return;
    }
    const wanted: Change = { place: found.value[0] ?? null, thresholds: new Map(read.flatMap(({ unit, threshold }) => (threshold == null ? [] : [[unit, threshold] as const]))) };
    const changed: StockItem[] = [];
    const refused: { readonly name: string; readonly problem: Problem }[] = [];
    let stopped: InventoryFailure | null = null;
    for (const item of items) {
      const result = await change(api, item, wanted);
      if (result.ok) {
        changed.push(result.value);
        setDone(changed.length);
      } else if (isForAll(result)) {
        stopped = result;
        break;
      } else {
        refused.push({ name: item.name, problem: isGone(result) ? { text: texts.t('inventory.itemGone', { name: item.name }) } : describeFailure(result, texts) });
      }
    }
    setDone(null);
    if (stopped === null && refused.length === 0) {
      close(() => onChanged(changed, true));
      return;
    }
    const said = t('stock.change.some', { count: changed.length, all: items.length });
    const why = stopped === null ? { text: refused.map(({ name, problem }) => labelled(name, problem.text)).join(' ') } : describeFailure(stopped, texts);
    setFailure({ ...why, text: `${said} ${why.text}` });
    if (changed.length > 0) {
      onChanged(changed, false);
    }
  };

  return (
    <FormDialog
      {...{ failure, refusals, onClose }}
      busy={done !== null}
      title={t('stock.change.title', { count: items.length })}
      unsaved={isEmpty ? null : t('stock.change.unsaved')}
      onSave={(close) => void save(close)}
    >
      <Stack spacing={3} sx={{ pt: 1 }}>
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          {texts.formatList(items.slice(0, 20).map(({ name }) => name))}
          {items.length > 20 && ` ${t('stock.more', { count: items.length - 20 })}`}
        </Typography>
        <Autocomplete
          freeSolo
          options={places}
          inputValue={place}
          onInputChange={(_, value) => setPlace(value)}
          renderInput={(params) => (
            <TextField
              {...params}
              autoFocus
              label={t('stock.place')}
              error={isChecked && isEmpty}
              helperText={isChecked && isEmpty ? t('stock.change.empty') : t('stock.change.placeHelp')}
              slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, maxLength: maxPlaceName } }}
            />
          )}
        />
        {read.map(({ unit, threshold }) => (
          <TextField
            key={unit}
            label={units.length === 1 ? texts.t('inventory.reorder.level') : t('stock.change.threshold', { unit: unitText(unit, 2, texts) })}
            autoComplete="off"
            value={typed[unit] ?? ''}
            onChange={(e) => setTyped({ ...typed, [unit]: e.target.value })}
            error={isChecked && threshold === undefined}
            helperText={isChecked && threshold === undefined ? texts.t('inventory.reorder.levelWrong') : t('stock.change.keep')}
            slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { endAdornment: <InputAdornment position="end">{unitText(unit, 2, texts)}</InputAdornment> } }}
          />
        ))}
        {done !== null && <Typography role="status">{t('stock.change.progress', { count: done, all: items.length })}</Typography>}
      </Stack>
    </FormDialog>
  );
}
