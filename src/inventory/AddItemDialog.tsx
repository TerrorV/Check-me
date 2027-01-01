import { useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { OpenFoodFactsCredit } from '../scan/OpenFoodFactsCredit';
import { parseAmount, quantityText } from '../screens/amount';
import { normalizeName, sameName } from '../store/applyOp';
import { newId } from '../store/newId';
import { units, type Unit } from '../store/types';
import type { InventoryApi, InventoryFailure, MovementRequest, StockItem } from './client';
import { createReadLastSpan, expiryDay, isExpiryWrong, keepsDates, noExpiry, useLastSpan } from './expiry';
import { ExpiryField } from './ExpiryField';
import { describeFailure, describeUnitRefusal, isGone, mayHaveArrived, type Problem } from './failures';
import { FormDialog } from './FormDialog';
import { findOrMakePlaces, maxPlaceName, placeNames } from './itemPlaces';
import { createPlacesApi } from './placesClient';
import { formatQuantity, unitText } from './stockFormat';

/** As InventoryService takes it. */
const maxItemName = 200;

/** What the form begins with when a barcode was scanned. */
export interface AddStart {
  readonly name: string;
  readonly quantity?: number;
  readonly unit?: Unit;
  /** The item that has the barcode. */
  readonly item?: StockItem;
  /** What is added gets it, unless it has it. */
  readonly barcode?: string;
  /** Where the name and the amount come from, which has to be said. */
  readonly isFromOpenFoodFacts?: boolean;
}

interface AddItemDialogProps {
  readonly api: InventoryApi;
  readonly items: readonly StockItem[];
  readonly start?: AddStart;
  /** A new item can be made without any of it in stock, such as something that is made to order. */
  readonly mayBeNone?: boolean;
  /** It is in stock. Its portions may be those from before: read the items again. */
  readonly onAdded: (item: StockItem, isNew: boolean) => void;
  /** Without anything having been added. */
  readonly onClose: () => void;
}

/** In stock at the server already, while its place or its barcode is not saved yet. */
interface Added {
  readonly item: StockItem;
  readonly isNew: boolean;
}

/**
 * Puts something into the stock by hand: its name, how much, its best-before date and where it is kept. Under a name that
 * is in stock already it is added to that item, and the form says so.
 */
export function AddItemDialog({ api, items, start, mayBeNone = false, onAdded, onClose }: AddItemDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  /** As last read: others may have added something since the page was opened. */
  const [known, setKnown] = useState<readonly StockItem[]>(() => (start?.item === undefined ? items : [...items.filter(({ id }) => id !== start.item?.id), start.item]));
  const [name, setName] = useState(start?.name ?? '');
  const [quantity, setQuantity] = useState(() => quantityText({ quantity: start?.quantity }, texts));
  const [unit, setUnit] = useState<Unit | null>(start?.unit ?? null);
  const [expiry, setExpiry] = useState(noExpiry);
  const [places, setPlaces] = useState<readonly string[]>([]);
  const [typedPlace, setTypedPlace] = useState('');
  const [allPlaces, setAllPlaces] = useState<readonly string[]>([]);
  const [hasDates, setHasDates] = useState(() => items.some(({ portions }) => portions !== undefined));
  const [nameError, setNameError] = useState<string | null>(null);
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [isDateWrong, setIsDateWrong] = useState(false);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [refusals, setRefusals] = useState(0);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<Added | null>(null);
  /** The key of the last movement that was sent, for the same one again. */
  const attempt = useRef<{ readonly key: string; readonly body: string } | null>(null);
  /** A new item that was sent without an answer: it may be there. */
  const unanswered = useRef<string | null>(null);
  const readLastSpan = useMemo(() => createReadLastSpan(api), [api]);

  useEffect(() => {
    let live = true;
    void api.getLocations().then((result) => {
      if (live && result.ok) {
        setAllPlaces(result.value.map((place) => place.name).sort((a, b) => a.localeCompare(b)));
      }
    });
    void keepsDates(api, items).then((isKept) => {
      if (live) {
        setHasDates(isKept);
      }
    });
    return () => {
      live = false;
    };
  }, [api]); // eslint-disable-line react-hooks/exhaustive-deps -- as it was when the dialog opened

  /** The one a barcode was scanned of, as long as its name stays; else the one with this name. */
  const findIn = (list: readonly StockItem[]): StockItem | undefined => {
    const named = list.filter((item) => sameName(item.name, name));
    return named.find(({ id }) => id === start?.item?.id) ?? named.at(0);
  };
  const existing = added === null ? findIn(known) : undefined;
  const allowed = added !== null ? added.item.allowedUnits : (existing?.allowedUnits ?? units);
  const shownUnit = unit !== null && allowed.includes(unit) ? unit : existing !== undefined && allowed.includes(existing.baseUnit) ? existing.baseUnit : allowed[0];
  const last = useLastSpan(readLastSpan, existing);

  const fail = (why: InventoryFailure): void => {
    setBusy(false);
    setFailure(describeFailure(why, texts));
  };

  /** Somebody deleted it: the form is for a new one from here on. */
  const gone = ({ id, name: of }: StockItem): void => {
    setKnown((current) => current.filter((x) => x.id !== id));
    setBusy(false);
    setFailure({ text: t('inventory.itemGone', { name: of }) });
  };

  /** It is in stock. Its places and its barcode are calls of their own, each of which can be tried again. */
  const finish = async (stored: Added, close: (saved: () => void) => void): Promise<void> => {
    let { item } = stored;
    const more = api.insights(createPlacesApi);
    const stop = (why: InventoryFailure): void => {
      const problem = describeFailure(why, texts);
      setAdded({ ...stored, item });
      setBusy(false);
      setFailure({ ...problem, text: `${t('inventory.add.partly', { name: item.name })} ${problem.text}` });
    };
    const wanted = placeNames([...places, typedPlace]);
    if (wanted.length > 0) {
      const found = await findOrMakePlaces(api, wanted);
      if (!found.ok) {
        stop(found);
        return;
      }
      const ids = [...new Set([...item.locations, ...found.value].map(({ id }) => id))];
      if (ids.length > item.locations.length) {
        const kept = await more.setPlaces(item.id, ids);
        if (!kept.ok) {
          stop(kept);
          return;
        }
        item = kept.value;
      }
    }
    if (start?.barcode !== undefined && start.item === undefined && item.barcodes?.includes(start.barcode) !== true) {
      const linked = await more.linkBarcode(item.id, start.barcode);
      if (!linked.ok) {
        stop(linked);
        return;
      }
      item = linked.value;
    }
    close(() => onAdded(item, stored.isNew));
  };

  const addTo = async (item: StockItem, request: MovementRequest, close: (saved: () => void) => void): Promise<void> => {
    const body = JSON.stringify([item.id, request]);
    const key = attempt.current?.body === body ? attempt.current.key : newId();
    attempt.current = { key, body };
    const result = await api.recordMovement(item.id, request, key);
    if (result.ok) {
      await finish({ item: { ...item, amount: result.value.amountAfter }, isNew: false }, close);
      return;
    }
    if (result.status === 422) {
      const accepted = result.allowedUnits ?? [];
      if (accepted.length > 0) {
        setKnown((current) => current.map((x) => (x.id === item.id ? { ...x, allowedUnits: accepted } : x)));
      }
      setBusy(false);
      setUnitError(describeUnitRefusal(item.name, request.unit, accepted, texts));
      return;
    }
    if (isGone(result)) {
      gone(item);
      return;
    }
    if (result.status === 409) {
      attempt.current = null; // the key was used for something else: the next try gets a new one
    }
    fail(result);
  };

  const save = async (close: (saved: () => void) => void): Promise<void> => {
    setFailure(null);
    setUnitError(null);
    if (added !== null) {
      setBusy(true);
      await finish(added, close);
      return;
    }
    const wanted = normalizeName(name);
    const parsed = parseAmount(quantity, shownUnit);
    const mayBeEmpty = mayBeNone && existing === undefined;
    const quantityProblem = !parsed.ok ? t(parsed.error) : parsed.amount === null && !mayBeEmpty ? t('inventory.quantityMissing') : null;
    const hasWrongDate = isExpiryWrong(expiry);
    setNameError(wanted === '' ? t('common.nameMissing') : null);
    setQuantityError(quantityProblem);
    setIsDateWrong(hasWrongDate);
    if (!parsed.ok || quantityProblem !== null || wanted === '' || hasWrongDate) {
      setRefusals((n) => n + 1);
      return;
    }
    const amount = parsed.amount?.quantity ?? 0;
    const day = hasDates && amount > 0 ? expiryDay(expiry) : null;
    const dated = day === null ? {} : { expiresAt: day };
    setBusy(true);
    const now = await api.getItems();
    if (!now.ok) {
      fail(now);
      return;
    }
    const there = findIn(now.value);
    if (existing !== undefined) {
      setKnown(now.value);
      if (there === undefined) {
        gone(existing);
        return;
      }
      await addTo(there, { quantity: amount, unit: shownUnit, reason: 'intake', ...dated }, close);
      return;
    }
    const body = JSON.stringify([wanted, shownUnit, amount, day]);
    if (there !== undefined) {
      if (unanswered.current === body && there.baseUnit === shownUnit && there.amount === amount) {
        await finish({ item: there, isNew: true }, close); // it had arrived, and only its answer had not
        return;
      }
      setKnown(now.value); // somebody else has added it: the form says so, and what is entered here goes with that
      setBusy(false);
      return;
    }
    const made = await api.createItem(wanted, shownUnit, { amount, ...dated });
    if (made.ok) {
      await finish({ item: made.value, isNew: true }, close);
      return;
    }
    unanswered.current = mayHaveArrived(made) ? body : null;
    fail(made);
  };

  const isLocked = busy || added !== null;
  return (
    <FormDialog
      {...{ busy, failure, refusals }}
      title={t('inventory.add')}
      saveLabel={existing === undefined ? undefined : t('inventory.add.toIt')}
      unsaved={added === null && (name.trim() !== '' || quantity.trim() !== '') ? t('inventory.add.unsaved') : null}
      onSave={(close) => void save(close)}
      onClose={() => (added === null ? onClose() : onAdded(added.item, added.isNew))}
    >
      <Stack spacing={2.5} sx={{ pt: 1 }}>
        <TextField
          autoFocus={start === undefined || start.name === ''}
          label={t('common.name')}
          autoComplete="off"
          disabled={isLocked}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(null);
            setUnitError(null);
          }}
          error={nameError !== null}
          helperText={nameError}
          slotProps={{ htmlInput: { maxLength: maxItemName } }}
        />
        {existing !== undefined && (
          <Alert severity="info" role="status" sx={{ overflowWrap: 'anywhere' }}>
            {t('inventory.add.isThere', { name: existing.name, stock: formatQuantity(existing.amount, existing.baseUnit, texts) })}
          </Alert>
        )}
        {start?.barcode !== undefined && (
          <Typography variant="body2" color="text.secondary">
            {t('inventory.barcode', { barcode: start.barcode })}
          </Typography>
        )}
        <Stack direction="row" sx={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 1 }}>
          <TextField
            autoFocus={start !== undefined && start.name !== ''}
            label={t('amount.quantity')}
            autoComplete="off"
            disabled={isLocked}
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value);
              setQuantityError(null);
            }}
            error={quantityError !== null}
            helperText={quantityError ?? (mayBeNone && existing === undefined ? t('inventory.add.none') : undefined)}
            sx={{ width: '9rem' }}
            slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
          />
          <ToggleButtonGroup
            exclusive
            color="primary"
            disabled={isLocked}
            aria-label={t('amount.unit')}
            value={shownUnit}
            onChange={(_, value: Unit | null) => {
              if (value !== null) {
                setUnit(value);
                setUnitError(null);
              }
            }}
          >
            {allowed.map((one) => (
              <ToggleButton key={one} value={one} sx={{ textTransform: 'none', px: 1.5 }}>
                {unitText(one, 2, texts)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>
        {unitError !== null && (
          <Typography variant="body2" color="error" role="alert">
            {unitError}
          </Typography>
        )}
        {hasDates && added === null && (
          <ExpiryField
            value={expiry}
            last={last}
            isWrong={isDateWrong}
            onChange={(next) => {
              setExpiry(next);
              setIsDateWrong(false);
            }}
          />
        )}
        <Autocomplete
          multiple
          freeSolo
          disabled={busy}
          options={allPlaces}
          value={[...places]}
          inputValue={typedPlace}
          onChange={(_, value) => setPlaces(placeNames(value))}
          onInputChange={(_, value) => setTypedPlace(value)}
          renderInput={(params) => (
            <TextField
              {...params}
              label={t('inventory.add.place')}
              helperText={
                existing !== undefined && existing.locations.length > 0
                  ? t('inventory.keptIn', { locations: existing.locations.map((place) => place.name).join(', ') })
                  : t('inventory.add.placeHelp')
              }
              slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, maxLength: maxPlaceName } }}
            />
          )}
        />
        {__FEATURE_SCAN__ && start?.barcode !== undefined && start.isFromOpenFoodFacts === true && <OpenFoodFactsCredit barcode={start.barcode} />}
      </Stack>
    </FormDialog>
  );
}
