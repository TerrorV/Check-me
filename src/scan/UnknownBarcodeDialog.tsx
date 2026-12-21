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
import type { Product } from '../inventory/client';
import { AmountFields } from '../screens/AmountFields';
import { formatAmount, parseAmount, quantityText } from '../screens/amount';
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
  const [name, setName] = useState(knownName ?? product?.name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(() => quantityText({ quantity: product?.packQuantity ?? undefined }));
  const [unit, setUnit] = useState<Unit | null>(product?.packUnit ?? 'pcs');
  const [amountError, setAmountError] = useState<string | null>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const trimmed = normalizeName(name);
    if (trimmed === '') {
      setNameError('Enter a name.');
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
      <DialogTitle id="unknown-barcode-title">Which item is this?</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {reason} Barcode {barcode}.
        </DialogContentText>
        {items.length > 0 && (
          <List aria-label="Items to get" sx={{ maxHeight: '35vh', overflowY: 'auto' }}>
            {items.map((item) => (
              <ListItemButton key={item.id} divider onClick={() => onPick(item)}>
                <ListItemText primary={item.name} secondary={formatAmount(item)} />
              </ListItemButton>
            ))}
          </List>
        )}
        <Box component="form" noValidate onSubmit={submit} aria-labelledby="add-bought-title" sx={{ mt: 2 }}>
          <Typography id="add-bought-title" variant="subtitle2" component="h3">
            Not on the list: add it as bought
          </Typography>
          <TextField
            fullWidth
            size="small"
            margin="dense"
            label="Name"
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
            Add as bought
          </Button>
          {product?.source === 'openfoodfacts' && <OpenFoodFactsAttribution barcode={barcode} />}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onSkip}>Skip</Button>
      </DialogActions>
    </Dialog>
  );
}

/** The credit the Open Database License asks for where Open Food Facts data is shown. */
function OpenFoodFactsAttribution({ barcode }: { readonly barcode: string }) {
  return (
    <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1 }}>
      Product data:{' '}
      <Link href={`https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`} target="_blank" rel="noreferrer">
        Open Food Facts
      </Link>
      ,{' '}
      <Link href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
        ODbL
      </Link>
    </Typography>
  );
}
