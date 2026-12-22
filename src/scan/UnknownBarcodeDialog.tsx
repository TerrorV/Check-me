import { useState, type FormEvent } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Link from '@mui/material/Link';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Product } from '../inventory/client';
import { AmountFields } from '../screens/AmountFields';
import { formatAmount, parseAmount, quantityText, type AmountError } from '../screens/amount';
import { normalizeName } from '../store/applyOp';
import { maxNameLength, type Amount, type Item, type Unit } from '../store/types';

interface UnknownBarcodeDialogProps {
  readonly barcode: string;
  /** Why the user is asked, in one sentence. */
  readonly reason: string;
  /** Outstanding items, the likely ones first. */
  readonly items: readonly Item[];
  /** What the product is called, when that is known: the name to start with for a new item. */
  readonly knownName: string | null;
  /** What the product lookup found: the form starts with it, and the user can change everything. */
  readonly product?: Product;
  readonly onPick: (item: Item) => void;
  readonly onAddBought: (name: string, amount?: Amount) => void;
  /** Leave the barcode alone and go on scanning. */
  readonly onSkip: () => void;
}

/** Asks which item a scanned barcode is: an outstanding one, or a new one that is already bought. */
export function UnknownBarcodeDialog({
  barcode,
  reason,
  items,
  knownName,
  product,
  onPick,
  onAddBought,
  onSkip,
}: UnknownBarcodeDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  const [name, setName] = useState(knownName ?? product?.name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(() => quantityText({ quantity: product?.packQuantity ?? undefined }, texts));
  const [unit, setUnit] = useState<Unit | null>(product?.packUnit ?? 'pcs');
  const [amountError, setAmountError] = useState<AmountError | null>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const trimmed = normalizeName(name);
    if (trimmed === '') {
      setNameError(t('common.nameMissing'));
      return;
    }
    const amount = parseAmount(quantity, unit);
    if (!amount.ok) {
      setAmountError(amount.error);
      return;
    }
    onAddBought(trimmed, amount.amount ?? undefined);
  };

  return (
    <Dialog open onClose={onSkip} fullWidth maxWidth="sm" aria-labelledby="unknown-barcode-title">
      <DialogTitle id="unknown-barcode-title">{t('scan.which')}</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {reason} {t('scan.barcode', { barcode })}
        </DialogContentText>
        {items.length > 0 && (
          <List aria-label={t('scan.choices')} sx={{ maxHeight: '35vh', overflowY: 'auto' }}>
            {items.map((item) => (
              <ListItemButton key={item.id} divider onClick={() => onPick(item)}>
                <ListItemText
                  primary={item.name}
                  secondary={formatAmount(item, texts)}
                  sx={{ overflowWrap: 'anywhere' }}
                />
              </ListItemButton>
            ))}
          </List>
        )}
        <Box component="form" noValidate onSubmit={submit} aria-labelledby="add-bought-title" sx={{ mt: 2 }}>
          <Typography id="add-bought-title" variant="subtitle2" component="h3">
            {t('scan.addTitle')}
          </Typography>
          <TextField
            fullWidth
            size="small"
            margin="dense"
            label={t('common.name')}
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameError(null);
            }}
            error={nameError !== null}
            helperText={nameError ?? ' '}
            slotProps={{ htmlInput: { maxLength: maxNameLength } }}
          />
          <AmountFields
            quantity={quantity}
            unit={unit}
            error={amountError}
            onQuantityChange={(value) => {
              setQuantity(value);
              setAmountError(null);
            }}
            onUnitChange={setUnit}
          />
          <Button type="submit" variant="outlined" sx={{ mt: 2 }}>
            {t('scan.add')}
          </Button>
          {product?.source === 'openfoodfacts' && <OpenFoodFactsAttribution barcode={barcode} />}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onSkip}>{t('scan.skip')}</Button>
      </DialogActions>
    </Dialog>
  );
}

// Names, the same in every language.
const openFoodFacts = 'Open Food Facts';
const openDatabaseLicense = 'ODbL';

/** The credit the Open Database License asks for where Open Food Facts data is shown. */
function OpenFoodFactsAttribution({ barcode }: { readonly barcode: string }) {
  const { t } = useTexts();
  return (
    <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1 }}>
      {t('scan.credit')}{' '}
      <Link href={`https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`} target="_blank" rel="noreferrer">
        {openFoodFacts}
      </Link>
      ,{' '}
      <Link href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
        {openDatabaseLicense}
      </Link>
    </Typography>
  );
}
