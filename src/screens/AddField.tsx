import { useState, type FormEvent } from 'react';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import TextField from '@mui/material/TextField';
import AddRounded from '@mui/icons-material/AddRounded';
import ReplayRounded from '@mui/icons-material/ReplayRounded';
import { normalizeName } from '../store/applyOp';
import { maxNameLength, type Item } from '../store/types';

interface AddFieldProps {
  /** Done items, offered as matches while typing so they can be put back on the list. */
  readonly doneItems: readonly Item[];
  readonly onAdd: (name: string) => void;
  readonly onPutBack: (item: Item) => void;
  /** Called with true while there is text in the field. */
  readonly onSearchingChange: (searching: boolean) => void;
}

export function AddField({ doneItems, onAdd, onPutBack, onSearchingChange }: AddFieldProps) {
  const [text, setText] = useState('');
  const term = normalizeName(text).toLowerCase();
  const matches = term === '' ? [] : doneItems.filter((item) => item.name.toLowerCase().includes(term));

  const change = (value: string): void => {
    setText(value);
    onSearchingChange(normalizeName(value) !== '');
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const name = normalizeName(text);
    if (name !== '') {
      onAdd(name);
      change('');
    }
  };

  return (
    <form onSubmit={submit} role="search" aria-label="Add item">
      <TextField
        fullWidth
        size="small"
        label="Add or search"
        autoComplete="off"
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            change('');
          }
        }}
        slotProps={{
          htmlInput: { maxLength: maxNameLength },
          input: {
            endAdornment: (
              <InputAdornment position="end">
                <IconButton type="submit" edge="end" aria-label="Add" disabled={term === ''}>
                  <AddRounded />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
      {matches.length > 0 && (
        <List dense aria-label="Matching done items">
          {matches.map((item) => (
            <ListItemButton
              key={item.id}
              onClick={() => {
                onPutBack(item);
                change('');
              }}
            >
              <ListItemIcon>
                <ReplayRounded />
              </ListItemIcon>
              <ListItemText primary={item.name} secondary="Put back on the list" />
            </ListItemButton>
          ))}
        </List>
      )}
    </form>
  );
}
