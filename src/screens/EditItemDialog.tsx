import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { normalizeName } from '../store/applyOp';
import { maxNameLength, type Item, type OpResult } from '../store/types';

interface EditItemDialogProps {
  readonly item: Item;
  readonly onRename: (name: string) => Promise<OpResult>;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}

export function EditItemDialog({ item, onRename, onRemove, onClose }: EditItemDialogProps) {
  const [name, setName] = useState(item.name);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmed = normalizeName(name);
    if (trimmed === '') {
      setError('Enter a name.');
      return;
    }
    const result = await onRename(trimmed);
    if (result.status === 'rejected') {
      setError(result.reason === 'name_taken' ? `"${trimmed}" is already on this list.` : 'That name cannot be used.');
      return;
    }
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
