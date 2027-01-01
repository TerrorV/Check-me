import { useState, type FormEvent } from 'react';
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
import { parseAmount, quantityText } from '../screens/amount';
import { sameName } from '../store/applyOp';
import {
  isUnit,
  type AssignIntakeRequest,
  type IntakeEntry,
  type InventoryApi,
  type InventoryFailure,
  type StockItem,
  type StockLocation,
} from './client';
import { ExpiryField } from './ExpiryField';
import { expiryDay, isExpiryWrong, noExpiry, useLastSpan, type Expiry, type ReadLastSpan } from './expiry';
import { describeFailure, describeUnitRefusal, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';
import { ScanToPick } from './ScanToPick';
import { formatQuantity, unitText } from './stockFormat';

/** The item picker's value: an existing item's id, or a new item named in the form. */
type Choice = number | 'new';

interface IntakeCardProps {
  readonly entry: IntakeEntry;
  readonly items: readonly StockItem[];
  readonly locations: readonly StockLocation[];
  readonly api: InventoryApi;
  /** How long an item kept the last time; null when InventoryService does not keep a date for each purchase. */
  readonly readLastSpan: ReadLastSpan | null;
  /** Staff of a business make no item and give none another place, and dismiss nothing: the server refuses it. */
  readonly isStaff?: boolean;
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

/** One purchase to put away: item (the suggestion preselected), quantity, unit, best-before date and locations; or dismiss it. */
export function IntakeCard({ entry, items, locations, api, readLastSpan, isStaff = false, onDone, onAllowedUnits, onItemFound }: IntakeCardProps) {
  const texts = useTexts();
  const { t } = texts;
  const [choice, setChoice] = useState<Choice>(() => initialChoice(entry, items));
  const [newName, setNewName] = useState(entry.name);
  const [quantity, setQuantity] = useState(quantityText({ quantity: entry.quantity ?? undefined }, texts));
  const [unit, setUnit] = useState<Unit>(() => defaultUnit(entry, initialChoice(entry, items), items));
  const [locationIds, setLocationIds] = useState<number[]>([]);
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [isItemMissing, setIsItemMissing] = useState(false);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [expiry, setExpiry] = useState(noExpiry);
  const [isDateWrong, setIsDateWrong] = useState(false);
  const [error, setError] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  /** The item a scan picked here. */
  const [scannedId, setScannedId] = useState<number | null>(null);

  const allowed = allowedUnits(choice, items);
  // The 422 path can narrow the item's units after the unit was picked.
  const shownUnit = allowed.includes(unit) ? unit : defaultUnit(entry, choice, items);
  const chosenItem = choice === 'new' ? undefined : items.find((item) => item.id === choice);
  const itemName = chosenItem?.name ?? newName.trim();
  const bought = entry.quantity === null ? null : formatQuantity(entry.quantity, isUnit(entry.unit) ? entry.unit : '', texts);
  const titleId = `intake-${entry.id}-title`;

  // Scanning is for an entry whose package or item is still unknown.
  const canScan = entry.barcode === null || initialChoice(entry, items) === 'new';

  /** Nothing is picked: for staff there is no new item. */
  const isUnpicked = isStaff && choice === 'new';
  const itemHint = (): string => {
    if (isUnpicked) {
      return t('inventory.intake.pickItem');
    }
    if (chosenItem === undefined) {
      return ' ';
    }
    if (chosenItem.id === scannedId) {
      return t('inventory.intake.scanned');
    }
    if (chosenItem.id === entry.suggestedItemId) {
      // InventoryService prefers the barcode, so another name can only mean the barcode matched.
      return t(sameName(chosenItem.name, entry.name) ? 'inventory.intake.sameName' : 'inventory.intake.sameBarcode');
    }
    return chosenItem.locations.length > 0
      ? t('inventory.keptIn', { locations: chosenItem.locations.map((l) => l.name).join(', ') })
      : ' ';
  };

  const choose = (next: Choice, list: readonly StockItem[] = items): void => {
    setChoice(next);
    setScannedId(null);
    setUnit(defaultUnit(entry, next, list));
    setUnitError(null);
    setNameError(null);
    setIsItemMissing(false);
  };

  /** A 409 or 404 means someone else already dealt with the entry. */
  const gone = (failure: InventoryFailure): boolean => {
    if (failure.status === 404) {
      onDone(entry, t('inventory.intake.gone', { name: entry.name }));
      return true;
    }
    if (failure.status === 409 && failure.entryStatus !== undefined && failure.entryStatus !== 'pending') {
      const key = failure.entryStatus === 'assigned' ? 'inventory.intake.wasAssigned' : 'inventory.intake.wasDismissed';
      onDone(entry, t(key, { name: entry.name }));
      return true;
    }
    return false;
  };

  const assign = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    setUnitError(null);
    const parsed = parseAmount(quantity, shownUnit);
    const quantityProblem = !parsed.ok ? t(parsed.error) : parsed.amount === null ? t('inventory.quantityMissing') : null;
    const nameProblem = choice === 'new' && newName.trim() === '' ? t('common.nameMissing') : null;
    setQuantityError(quantityProblem);
    setNameError(nameProblem);
    setIsItemMissing(isUnpicked);
    const hasWrongDate = isExpiryWrong(expiry);
    setIsDateWrong(hasWrongDate);
    if (!parsed.ok || parsed.amount === null || nameProblem !== null || isUnpicked || hasWrongDate) {
      return;
    }
    const expiresAt = expiryDay(expiry);
    const request: AssignIntakeRequest = {
      ...(choice === 'new' ? { newItem: { name: newName.trim(), baseUnit: shownUnit } } : { itemId: choice }),
      quantity: parsed.amount.quantity,
      unit: shownUnit,
      ...(expiresAt !== null && { expiresAt }),
      locationIds,
    };
    setBusy(true);
    const result = await api.assignIntake(entry.id, request);
    if (result.ok) {
      onDone(entry, t('inventory.intake.done', { name: itemName, amount: formatQuantity(request.quantity, shownUnit, texts) }));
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
      setUnitError(describeUnitRefusal(itemName, shownUnit, accepted, texts));
      return;
    }
    setError(describeFailure(result, texts));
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
      onDone(entry, t('inventory.intake.dismissed', { name: entry.name }));
      return;
    }
    setBusy(false);
    if (!gone(result)) {
      setError(describeFailure(result, texts));
    }
  };

  const options: Choice[] = [...(isStaff ? [] : (['new'] as const)), ...[...items].sort((a, b) => a.name.localeCompare(b.name)).map((item) => item.id)];
  const label = (option: Choice): string =>
    option === 'new'
      ? t('inventory.intake.newItem')
      : (items.find((item) => item.id === option)?.name ?? t('inventory.itemNumber', { id: String(option) }));

  return (
    <Card component="section" variant="outlined" aria-labelledby={titleId}>
      <form onSubmit={(e) => void assign(e)} noValidate>
        <CardContent>
          <Typography id={titleId} variant="h6" component="h2">
            {entry.name}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: entry.barcode === null ? 2 : 0 }}>
            {bought === null ? t('inventory.intake.boughtOnly') : t('inventory.intake.bought', { amount: bought })}
            {entry.unit !== null && !isUnit(entry.unit) && ` (${entry.unit})`}
          </Typography>
          {entry.barcode !== null && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {t('inventory.barcode', { barcode: entry.barcode })}
            </Typography>
          )}
          <Stack spacing={2}>
            <Autocomplete<Choice, false, boolean>
              disableClearable
              options={options}
              value={isUnpicked ? null : choice}
              onChange={(_, value) => value !== null && choose(value)}
              getOptionLabel={label}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={t('inventory.item')}
                  helperText={itemHint()}
                  error={isItemMissing}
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
                {t('inventory.intake.scan')}
              </Button>
            )}
            {choice === 'new' && !isStaff && (
              <TextField
                label={t('inventory.intake.newName')}
                autoComplete="off"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setNameError(null);
                }}
                error={nameError !== null}
                helperText={nameError ?? t('inventory.intake.countedIn', { unit: unitText(shownUnit, 2, texts) })}
              />
            )}
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: 1 }}>
              <TextField
                size="small"
                label={t('amount.quantity')}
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
                aria-label={t('amount.unit')}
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
            {readLastSpan !== null && (
              <PurchaseExpiry
                read={readLastSpan}
                item={chosenItem}
                value={expiry}
                isWrong={isDateWrong}
                onChange={(next) => {
                  setExpiry(next);
                  setIsDateWrong(false);
                }}
              />
            )}
            {isStaff ? null : locations.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t('inventory.intake.noLocations')}
              </Typography>
            ) : (
              <Stack spacing={0.5}>
                <Typography variant="body2" color="text.secondary" id={`${titleId}-locations`}>
                  {t('inventory.intake.putIn')}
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
            {error !== null && <ProblemAlert problem={error} />}
          </Stack>
        </CardContent>
        <CardActions sx={{ justifyContent: 'flex-end' }}>
          {!isStaff && (
            <Button disabled={busy} onClick={() => void dismiss()}>
              {t('inventory.dismiss')}
            </Button>
          )}
          <Button type="submit" variant="contained" disabled={busy}>
            {t('inventory.intake.submit')}
          </Button>
        </CardActions>
      </form>
      {/* Outside the form: a dialog's submit event bubbles through its portal and would put the purchase away. */}
      {__FEATURE_SCAN__ && scanning && <ScanToPick api={api} onFound={pickScanned} onClose={() => setScanning(false)} />}
    </Card>
  );
}

interface PurchaseExpiryProps {
  readonly read: ReadLastSpan;
  /** Undefined for a new one. */
  readonly item: StockItem | undefined;
  readonly value: Expiry;
  readonly isWrong: boolean;
  readonly onChange: (value: Expiry) => void;
}

function PurchaseExpiry({ read, item, ...field }: PurchaseExpiryProps) {
  return <ExpiryField last={useLastSpan(read, item)} {...field} />;
}
