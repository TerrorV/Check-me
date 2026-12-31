import { useState, type FormEvent } from 'react';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { useTexts } from '../i18n/context';
import { useBackCloses } from '../navigation/useBackCloses';
import { PictureField } from '../pictures/PictureField';
import type { PictureKeeper } from '../pictures/usePictureKeeper';
import { normalizeName } from '../store/applyOp';
import { maxNameLength, type Amount, type Item, type ListView, type OpResult, type Unit } from '../store/types';
import { AmountFields } from './AmountFields';
import { parseAmount, quantityText, type AmountError } from './amount';
import { UnsavedDialog } from './UnsavedDialog';

interface EditItemDialogProps {
  readonly list: ListView;
  readonly item: Item;
  readonly onRename: (name: string) => Promise<OpResult>;
  /** null clears the amount. */
  readonly onSetQuantity: (amount: Amount | null) => Promise<OpResult>;
  /** Keeps a picture as soon as it is there; "Save" is for the name and the amount. */
  readonly pictures: PictureKeeper;
  readonly onRemove: () => void;
  /** `isSaved`: with "Save", and not in one of the ways out that keep only the picture. */
  readonly onClose: (isSaved: boolean) => void;
}

export function EditItemDialog({ list, item, onRename, onSetQuantity, pictures, onRemove, onClose }: EditItemDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  // A bare number keeps having no unit; an item without an amount offers pcs first.
  const [initial] = useState(() => ({
    name: item.name,
    quantity: quantityText(item, texts),
    unit: item.unit ?? (item.quantity === undefined ? ('pcs' as const) : null),
  }));
  const [name, setName] = useState(initial.name);
  const [error, setError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(initial.quantity);
  const [unit, setUnit] = useState<Unit | null>(initial.unit);
  const [amountError, setAmountError] = useState<AmountError | null>(null);
  /** The dialog was to close with something typed that is not saved. */
  const [asking, setAsking] = useState(false);

  const amountText = quantity.trim();
  const isChanged =
    normalizeName(name) !== normalizeName(initial.name) || amountText !== initial.quantity || (amountText !== '' && unit !== initial.unit);

  /** For a tap beside the dialog, Escape or Back: what was typed is not dropped without a word. */
  const mayClose = (): boolean => {
    if (asking || isChanged) {
      setAsking(!asking);
      return false;
    }
    return true;
  };
  const closeUnsaved = (): void => onClose(false);
  const close = useBackCloses(mayClose, closeUnsaved);

  const save = async (): Promise<void> => {
    const trimmed = normalizeName(name);
    if (trimmed === '') {
      setError(t('common.nameMissing'));
      return;
    }
    const amount = parseAmount(quantity, unit);
    if (!amount.ok) {
      setAmountError(amount.error);
      return;
    }
    const result = await onRename(trimmed);
    if (result.status === 'rejected') {
      setError(result.reason === 'name_taken' ? t('edit.nameTaken', { name: trimmed }) : t('edit.nameRefused'));
      return;
    }
    // A change-nothing amount is a noop and queues nothing.
    await onSetQuantity(amount.amount);
    close(() => onClose(true));
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void save();
  };

  return (
    <>
      <Dialog open onClose={() => mayClose() && close(closeUnsaved)} fullWidth aria-labelledby="edit-item-title">
        <form onSubmit={submit}>
          <DialogTitle id="edit-item-title">{t('edit.title')}</DialogTitle>
          <DialogContent>
            <TextField
              autoFocus
              fullWidth
              margin="dense"
              label={t('common.name')}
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
            <PictureField list={list} item={item} pictures={pictures} />
          </DialogContent>
          <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Button color="error" startIcon={<DeleteOutlineRounded />} onClick={() => close(onRemove)} sx={{ mr: 'auto' }}>
              {t('edit.remove')}
            </Button>
            <Button onClick={() => close(closeUnsaved)}>{t('common.cancel')}</Button>
            <Button type="submit" variant="contained">
              {t('edit.save')}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
      {asking && (
        <UnsavedDialog
          text={t('edit.unsaved.text')}
          onBack={() => setAsking(false)}
          onDiscard={() => close(closeUnsaved)}
          onSave={() => {
            setAsking(false);
            void save();
          }}
        />
      )}
    </>
  );
}
