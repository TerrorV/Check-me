import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import QrCodeScannerRounded from '@mui/icons-material/QrCodeScannerRounded';
import { useTexts } from '../i18n/context';
import { units, type Unit } from '../store/types';
import { parseAmount } from '../screens/amount';
import { sameName } from '../store/applyOp';
import {
  describeFailure,
  isUnit,
  type AssignIntakeRequest,
  type IntakeEntry,
  type InventoryApi,
  type InventoryFailure,
  type StockItem,
  type StockLocation,
} from './client';
import { ScanToPick } from './ScanToPick';
import { formatQuantity } from './stockFormat';

/** The item picker's value: an existing item's id, or a new item named in the form. */
type Choice = number | 'new';

interface IntakeCardProps {
  readonly entry: IntakeEntry;
  readonly items: readonly StockItem[];
  readonly locations: readonly StockLocation[];
  readonly api: InventoryApi;
  /** The entry is done (assigned or dismissed); `message` says what happened. */
  readonly onDone: (entry: IntakeEntry, message: string) => void;
  /** A 422 named the units the item accepts. */
  readonly onAllowedUnits: (itemId: number, allowed: readonly Unit[]) => void;
  /** A scanned barcode named this item, which `items` may not have yet. */
  readonly onItemFound: (item: StockItem) => void;
}

function allowedUnits(choice: Choice, items: readonly StockItem[]): readonly Unit[] {
  if (choice === 'new') {
    return units;
  }
  return items.find((item) => item.id === choice)?.allowedUnits ?? units;
}

/** The bought unit when the item takes it, else the item's base unit (or pcs for a new item). */
function defaultUnit(entry: IntakeEntry, choice: Choice, items: readonly StockItem[]): Unit {
  const allowed = allowedUnits(choice, items);
  if (isUnit(entry.unit) && allowed.includes(entry.unit)) {
    return entry.unit;
  }
  const item = choice === 'new' ? undefined : items.find((x) => x.id === choice);
  return item !== undefined && allowed.includes(item.baseUnit) ? item.baseUnit : allowed[0];
}

function initialChoice(entry: IntakeEntry, items: readonly StockItem[]): Choice {
  return entry.suggestedItemId !== null && items.some((item) => item.id === entry.suggestedItemId)
    ? entry.suggestedItemId
    : 'new';
}

/** One purchase to put away: item (the suggestion preselected), quantity, unit and locations; or dismiss it. */
export function IntakeCard({ entry, items, locations, api, onDone, onAllowedUnits, onItemFound }: IntakeCardProps) {
  const { t } = useTexts();
  const [choice, setChoice] = useState<Choice>(() => initialChoice(entry, items));
  const [newName, setNewName] = useState(entry.name);
  const [quantity, setQuantity] = useState(entry.quantity === null ? '' : String(entry.quantity));
  const [unit, setUnit] = useState<Unit>(() => defaultUnit(entry, initialChoice(entry, items), items));
  const [locationIds, setLocationIds] = useState<number[]>([]);
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  /** The item a scan picked here. */
  const [scannedId, setScannedId] = useState<number | null>(null);

  const allowed = allowedUnits(choice, items);
  // The 422 path can narrow the item's units after the unit was picked.
  const shownUnit = allowed.includes(unit) ? unit : defaultUnit(entry, choice, items);
  const chosenItem = choice === 'new' ? undefined : items.find((item) => item.id === choice);
  const itemName = chosenItem?.name ?? newName.trim();
  const bought = entry.quantity === null ? null : formatQuantity(entry.quantity, isUnit(entry.unit) ? entry.unit : '');
  const titleId = `intake-${entry.id}-title`;

  // Scanning is for an entry whose package or item is still unknown.
  const canScan = entry.barcode === null || initialChoice(entry, items) === 'new';

  const itemHint = (): string => {
    if (chosenItem === undefined) {
      return ' ';
    }
    if (chosenItem.id === scannedId) {
      return 'Picked by barcode';
    }
    if (chosenItem.id === entry.suggestedItemId) {
      // InventoryService prefers the barcode, so another name can only mean the barcode matched.
      return sameName(chosenItem.name, entry.name) ? 'Suggested: same name' : 'Suggested: same barcode';
    }
    return chosenItem.locations.length > 0 ? `Kept in ${chosenItem.locations.map((l) => l.name).join(', ')}` : ' ';
  };

  const choose = (next: Choice, list: readonly StockItem[] = items): void => {
    setChoice(next);
    setScannedId(null);
    setUnit(defaultUnit(entry, next, list));
    setUnitError(null);
    setNameError(null);
  };

  /** A 409 or 404 means someone else already dealt with the entry. */
  const gone = (failure: InventoryFailure): boolean => {
    if (failure.status === 404) {
      onDone(entry, `${entry.name} is no longer waiting to be put away.`);
      return true;
    }
    if (failure.status === 409 && failure.entryStatus !== undefined && failure.entryStatus !== 'pending') {
      onDone(entry, `${entry.name} was already ${failure.entryStatus}.`);
      return true;
    }
    return false;
  };

  const assign = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    setUnitError(null);
    const parsed = parseAmount(quantity, shownUnit);
    const quantityProblem = !parsed.ok ? t(parsed.error) : parsed.amount === null ? 'Enter the quantity.' : null;
    const nameProblem = choice === 'new' && newName.trim() === '' ? 'Enter a name.' : null;
    setQuantityError(quantityProblem);
    setNameError(nameProblem);
    if (!parsed.ok || parsed.amount === null || nameProblem !== null) {
      return;
    }
    const request: AssignIntakeRequest = {
      ...(choice === 'new' ? { newItem: { name: newName.trim(), baseUnit: shownUnit } } : { itemId: choice }),
      quantity: parsed.amount.quantity,
      unit: shownUnit,
      locationIds,
    };
    setBusy(true);
    const result = await api.assignIntake(entry.id, request);
    if (result.ok) {
      onDone(entry, `Put away ${itemName}: ${formatQuantity(request.quantity, shownUnit)}.`);
      return;
    }
    setBusy(false);
    if (gone(result)) {
      return;
    }
    if (result.status === 422) {
      const accepted = result.allowedUnits ?? [];
      if (chosenItem !== undefined && accepted.length > 0) {
        onAllowedUnits(chosenItem.id, accepted);
      }
      setUnitError(
        accepted.length > 0
          ? `${itemName} cannot be measured in ${shownUnit}. Use ${accepted.join(', ')}.`
          : describeFailure(result),
      );
      return;
    }
    setError(describeFailure(result));
  };

  const pickScanned = (found: StockItem): void => {
    setScanning(false);
    onItemFound(found);
    choose(found.id, [...items.filter((item) => item.id !== found.id), found]);
    setScannedId(found.id);
    setError(null);
  };

  const dismiss = async (): Promise<void> => {
    setError(null);
    setBusy(true);
    const result = await api.dismissIntake(entry.id);
    if (result.ok) {
      onDone(entry, `Dismissed ${entry.name}.`);
      return;
    }
    setBusy(false);
    if (!gone(result)) {
      setError(describeFailure(result));
    }
  };

  const options: Choice[] = ['new', ...[...items].sort((a, b) => a.name.localeCompare(b.name)).map((item) => item.id)];
  const label = (option: Choice): string =>
    option === 'new' ? 'New item' : (items.find((item) => item.id === option)?.name ?? `Item ${option}`);

  return (
    <Card component="section" variant="outlined" aria-labelledby={titleId}>
      <form onSubmit={(e) => void assign(e)} noValidate>
        <CardContent>
          <Typography id={titleId} variant="h6" component="h2">
            {entry.name}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: entry.barcode === null ? 2 : 0 }}>
            {bought === null ? 'Bought, no amount given' : `Bought ${bought}`}
            {entry.unit !== null && !isUnit(entry.unit) && ` (${entry.unit})`}
          </Typography>
          {entry.barcode !== null && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Barcode {entry.barcode}
            </Typography>
          )}
          <Stack spacing={2}>
            <Autocomplete<Choice, false, true>
              disableClearable
              options={options}
              value={choice}
              onChange={(_, value) => choose(value)}
              getOptionLabel={label}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Item"
                  helperText={itemHint()}
                />
              )}
            />
            {__FEATURE_SCAN__ && canScan && (
              <Button
                variant="outlined"
                startIcon={<QrCodeScannerRounded />}
                disabled={busy}
                onClick={() => setScanning(true)}
                sx={{ alignSelf: 'flex-start' }}
              >
                Scan to pick the item
              </Button>
            )}
            {choice === 'new' && (
              <TextField
                label="New item name"
                autoComplete="off"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setNameError(null);
                }}
                error={nameError !== null}
                helperText={nameError ?? `Counted in ${shownUnit}`}
              />
            )}
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 1 }}>
              <TextField
                size="small"
                label="Quantity"
                autoComplete="off"
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setQuantityError(null);
                }}
                error={quantityError !== null}
                helperText={quantityError ?? undefined}
                sx={{ width: '8rem' }}
                slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
              />
              <ToggleButtonGroup
                exclusive
                size="small"
                aria-label="Unit"
                value={shownUnit}
                onChange={(_, value: Unit | null) => {
                  if (value !== null) {
                    setUnit(value);
                    setUnitError(null);
                  }
                }}
              >
                {allowed.map((u) => (
                  <ToggleButton key={u} value={u} sx={{ textTransform: 'none', px: 1.5 }}>
                    {u}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Stack>
            {unitError !== null && (
              <Typography variant="body2" color="error" role="alert">
                {unitError}
              </Typography>
            )}
            {locations.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No locations yet.
              </Typography>
            ) : (
              <Stack spacing={0.5}>
                <Typography variant="body2" color="text.secondary" id={`${titleId}-locations`}>
                  Put in
                </Typography>
                <ToggleButtonGroup
                  size="small"
                  aria-labelledby={`${titleId}-locations`}
                  value={locationIds}
                  onChange={(_, value: number[]) => setLocationIds(value)}
                  sx={{ flexWrap: 'wrap' }}
                >
                  {locations.map((location) => (
                    <ToggleButton key={location.id} value={location.id} sx={{ textTransform: 'none' }}>
                      {location.name}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Stack>
            )}
            {error !== null && <Alert severity="error">{error}</Alert>}
          </Stack>
        </CardContent>
        <CardActions sx={{ justifyContent: 'flex-end' }}>
          <Button disabled={busy} onClick={() => void dismiss()}>
            Dismiss
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
            Put away
          </Button>
        </CardActions>
      </form>
      {/* Outside the form: a dialog's submit event bubbles through its portal and would put the purchase away. */}
      {__FEATURE_SCAN__ && scanning && <ScanToPick api={api} onFound={pickScanned} onClose={() => setScanning(false)} />}
    </Card>
  );
}
