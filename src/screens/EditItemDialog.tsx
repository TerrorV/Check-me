import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { brand } from '../brand';
import { useTexts } from '../i18n/context';
import { PictureField } from '../pictures/PictureField';
import { normalizeName } from '../store/applyOp';
import { maxNameLength, type Amount, type Item, type OpResult, type Unit } from '../store/types';
import { AmountFields } from './AmountFields';
import { parseAmount, quantityText, type AmountError } from './amount';

interface EditItemDialogProps {
  readonly item: Item;
  readonly onRename: (name: string) => Promise<OpResult>;
  /** null clears the amount. */
  readonly onSetQuantity: (amount: Amount | null) => Promise<OpResult>;
  /** null removes the picture. */
  readonly onSetPicture: (picture: Blob | null) => Promise<OpResult>;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}

export function EditItemDialog({ item, onRename, onSetQuantity, onSetPicture, onRemove, onClose }: EditItemDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  const [name, setName] = useState(item.name);
  const [error, setError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(() => quantityText(item, texts));
  // A bare number keeps having no unit; an item without an amount offers pcs first.
  const [unit, setUnit] = useState<Unit | null>(item.unit ?? (item.quantity === undefined ? 'pcs' : null));
  const [amountError, setAmountError] = useState<AmountError | null>(null);
  /** What the user wants instead of the item's picture; undefined: nothing else. */
  const [newPicture, setNewPicture] = useState<Blob | null | undefined>(undefined);
  const [preparing, setPreparing] = useState(false);
  const [notSaved, setNotSaved] = useState(false);

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (preparing) {
      return; // by the Enter key; the picture would be left out
    }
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
    if (newPicture !== undefined) {
      try {
        await onSetPicture(newPicture);
      } catch (failure) {
        console.warn(`${brand.name}: a picture could not be saved`, failure);
        setNotSaved(true);
        return;
      }
    }
    onClose();
  };

  return (
    <Dialog open onClose={onClose} fullWidth aria-labelledby="edit-item-title">
      <form onSubmit={(e) => void save(e)}>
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
          <PictureField
            name={item.name}
            picture={newPicture === undefined ? (item.picture ?? null) : newPicture}
            onChange={(picture) => {
              setNewPicture(picture);
              setNotSaved(false);
            }}
            busy={preparing}
            onBusyChange={setPreparing}
          />
          {notSaved && (
            <Alert severity="error" sx={{ mt: 1 }}>
              {t('picture.notSaved')}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button color="error" onClick={onRemove} sx={{ mr: 'auto' }}>
            {t('edit.remove')}
          </Button>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="contained" disabled={preparing}>
            {t('edit.save')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
