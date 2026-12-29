import { useId, useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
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
          <DialogActions>
            <Button color="error" onClick={() => close(onRemove)} sx={{ mr: 'auto' }}>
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

interface UnsavedDialogProps {
  readonly onBack: () => void;
  readonly onDiscard: () => void;
  readonly onSave: () => void;
}

/** Asks what to do with a name or an amount that was typed and not saved. */
function UnsavedDialog({ onBack, onDiscard, onSave }: UnsavedDialogProps) {
  const { t } = useTexts();
  const id = useId();
  return (
    <Dialog open onClose={onBack} fullWidth maxWidth="xs" role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}>
      <DialogTitle id={`${id}-title`}>{t('edit.unsaved')}</DialogTitle>
      <DialogContent>
        <DialogContentText id={`${id}-text`}>{t('edit.unsaved.text')}</DialogContentText>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <Button onClick={onBack} sx={{ mr: 'auto' }}>
          {t('edit.unsaved.back')}
        </Button>
        <Button color="error" onClick={onDiscard}>
          {t('edit.unsaved.discard')}
        </Button>
        <Button autoFocus variant="contained" onClick={onSave}>
          {t('edit.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
