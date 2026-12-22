import { useState, type FormEvent } from 'react';
import Collapse from '@mui/material/Collapse';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import TextField from '@mui/material/TextField';
import AddRounded from '@mui/icons-material/AddRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import ScaleRounded from '@mui/icons-material/ScaleRounded';
import { useTexts } from '../i18n/context';
import { normalizeName } from '../store/applyOp';
import { maxNameLength, type Amount, type Item, type Unit } from '../store/types';
import { AmountFields } from './AmountFields';
import { parseAmount, type AmountError } from './amount';

interface AddFieldProps {
  /** Done items, offered as matches while typing so they can be put back on the list. */
  readonly doneItems: readonly Item[];
  readonly onAdd: (name: string, amount?: Amount) => void;
  /** `amount` is set when one was entered; it replaces the item's own. */
  readonly onPutBack: (item: Item, amount?: Amount) => void;
  /** Called with true while there is text in the field. */
  readonly onSearchingChange: (searching: boolean) => void;
}

const defaultUnit: Unit = 'pcs';

/**
 * Quick-add: one field and Enter. The amount (quantity and unit) is collapsed behind a toggle
 * and collapses again after each add, so the next item is one field again.
 */
export function AddField({ doneItems, onAdd, onPutBack, onSearchingChange }: AddFieldProps) {
  const { t } = useTexts();
  const [text, setText] = useState('');
  const [amountOpen, setAmountOpen] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<Unit | null>(defaultUnit);
  const [amountError, setAmountError] = useState<AmountError | null>(null);
  const term = normalizeName(text).toLowerCase();
  const matches = term === '' ? [] : doneItems.filter((item) => item.name.toLowerCase().includes(term));

  const change = (value: string): void => {
    setText(value);
    onSearchingChange(normalizeName(value) !== '');
  };

  const reset = (): void => {
    change('');
    setAmountOpen(false);
    setQuantity('');
    setUnit(defaultUnit);
    setAmountError(null);
  };

  /** The entered amount, or null when the fields are invalid (the error is then shown). */
  const readAmount = (): { amount: Amount | undefined } | null => {
    if (!amountOpen) {
      return { amount: undefined };
    }
    const parsed = parseAmount(quantity, unit);
    if (!parsed.ok) {
      setAmountError(parsed.error);
      return null;
    }
    return { amount: parsed.amount ?? undefined };
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const name = normalizeName(text);
    if (name === '') {
      return;
    }
    const read = readAmount();
    if (read !== null) {
      onAdd(name, read.amount);
      reset();
    }
  };

  return (
    <form onSubmit={submit} role="search" aria-label={t('add.title')}>
      <TextField
        fullWidth
        size="small"
        label={t('add.field')}
        autoComplete="off"
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            reset();
          }
        }}
        slotProps={{
          htmlInput: { maxLength: maxNameLength },
          input: {
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  aria-label={t('add.amount')}
                  aria-expanded={amountOpen}
                  aria-controls="add-amount"
                  color={amountOpen ? 'primary' : 'default'}
                  onClick={() => {
                    setAmountOpen((open) => !open);
                    setAmountError(null);
                  }}
                >
                  <ScaleRounded />
                </IconButton>
                <IconButton type="submit" edge="end" aria-label={t('add.submit')} disabled={term === ''}>
                  <AddRounded />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
      <Collapse in={amountOpen} unmountOnExit>
        <div id="add-amount" role="group" aria-label={t('add.amountOfNew')} style={{ paddingTop: 8 }}>
          <AmountFields
            autoFocus
            quantity={quantity}
            unit={unit}
            error={amountError}
            onQuantityChange={(value) => {
              setQuantity(value);
              setAmountError(null);
            }}
            onUnitChange={setUnit}
          />
        </div>
      </Collapse>
      {matches.length > 0 && (
        <List dense aria-label={t('add.matches')}>
          {matches.map((item) => (
            <ListItemButton
              key={item.id}
              onClick={() => {
                const read = readAmount();
                if (read !== null) {
                  onPutBack(item, read.amount);
                  reset();
                }
              }}
            >
              <ListItemIcon>
                <ReplayRounded />
              </ListItemIcon>
              <ListItemText primary={item.name} secondary={t('add.putBack')} />
            </ListItemButton>
          ))}
        </List>
      )}
    </form>
  );
}
