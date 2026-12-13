import { useState, type FormEvent } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { parseListRef } from '../routing/shareLink';

interface OpenListDialogProps {
  /** Share link of the open list, shown so it can be copied. */
  readonly currentLink: string | null;
  readonly onOpen: (listId: string) => void;
  readonly onClose: () => void;
}

export function OpenListDialog({ currentLink, onOpen, onClose }: OpenListDialogProps) {
  const [ref, setRef] = useState('');
  const [error, setError] = useState(false);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const listId = parseListRef(ref);
    if (listId === null) {
      setError(true);
      return;
    }
    onOpen(listId);
  };

  return (
    <Dialog open onClose={onClose} fullWidth aria-labelledby="open-list-title">
      <form onSubmit={submit}>
        <DialogTitle id="open-list-title">Open a list</DialogTitle>
        <DialogContent>
          {currentLink !== null && (
            <DialogContentText sx={{ mb: 2, wordBreak: 'break-all' }}>
              Share this list: <span data-testid="share-link">{currentLink}</span>
            </DialogContentText>
          )}
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label="List ID or share link"
            autoComplete="off"
            value={ref}
            onChange={(e) => {
              setRef(e.target.value);
              setError(false);
            }}
            error={error}
            helperText={error ? 'That is not a list ID or share link.' : ' '}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained">
            Open
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
