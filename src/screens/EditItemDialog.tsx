import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { normalizeName } from '../store/applyOp';
import { maxNameLength, type Amount, type Item, type OpResult, type Unit } from '../store/types';
import { AmountFields } from './AmountFields';
import { parseAmount, quantityText } from './amount';

interface EditItemDialogProps {
  readonly item: Item;
  readonly onRename: (name: string) => Promise<OpResult>;
  /** null clears the amount. */
  readonly onSetQuantity: (amount: Amount | null) => Promise<OpResult>;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}

export function EditItemDialog({ item, onRename, onSetQuantity, onRemove, onClose }: EditItemDialogProps) {
  const [name, setName] = useState(item.name);
  const [error, setError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(quantityText(item));
  // A bare number keeps having no unit; an item without an amount offers pcs first.
  const [unit, setUnit] = useState<Unit | null>(item.unit ?? (item.quantity === undefined ? 'pcs' : null));
  const [amountError, setAmountError] = useState<string | null>(null);

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmed = normalizeName(name);
    if (trimmed === '') {
      setError('Enter a name.');
      return;
    }
    const amount = parseAmount(quantity, unit);
    if (!amount.ok) {
      setAmountError(amount.error);
      return;
    }
    const result = await onRename(trimmed);
    if (result.status === 'rejected') {
      setError(result.reason === 'name_taken' ? `"${trimmed}" is already on this list.` : 'That name cannot be used.');
      return;
    }
    // A change-nothing amount is a noop and queues nothing.
    await onSetQuantity(amount.amount);
    onClose();
  };

  return (
    <Dialog open onClose={onClose} fullWidth aria-labelledby="edit-item-title">
      <form onSubmit={(e) => void save(e)}>
        <DialogTitle id="edit-item-title">Edit item</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="Name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            error={error !== null}
            helperText={error ?? ' '}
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
        </DialogContent>
        <DialogActions>
          <Button color="error" onClick={onRemove} sx={{ mr: 'auto' }}>
            Remove
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained">
            Save
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
