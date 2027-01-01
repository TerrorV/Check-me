import { useId, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { newId } from '../store/newId';
import type { HouseholdList } from './shoppingList';

/** The lists, and how one is connected. Both calls give why it did not work, in the user's words, or null. */
export interface ListConnection {
  /** Those that have not ended; null while they are not known. */
  readonly lists: readonly HouseholdList[] | null;
  readonly connect: (list: HouseholdList) => Promise<string | null>;
  /** Makes a list that is connected from the start. The same `id` again makes no second one. */
  readonly make: (id: string, name: string) => Promise<string | null>;
}

interface ConnectListsProps {
  readonly lists: readonly HouseholdList[];
  readonly connection: ListConnection;
  readonly onConnected: (name: string) => void;
}

/** While no list is connected: each of them with a button that connects it, so that what is ticked off on it arrives here. */
export function ConnectLists({ lists, connection: { connect, make }, onConnected }: ConnectListsProps) {
  const { t } = useTexts();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [newListId] = useState(newId);

  const run = async (name: string, call: () => Promise<string | null>): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const failed = await call();
    setBusy(false);
    setProblem(failed);
    if (failed === null) {
      onConnected(name);
    }
  };

  const newName = t('inventory.connect.newName');
  return (
    <Paper component="section" variant="outlined" aria-labelledby={id} sx={{ p: 2 }}>
      <Typography id={id} variant="h6" component="h2">
        {t('inventory.connect.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t(lists.length === 0 ? 'inventory.connect.noList' : 'inventory.connect.text')}
      </Typography>
      {lists.length === 0 ? (
        <Box sx={{ mt: 1.5 }}>
          <Button variant="contained" disabled={busy} onClick={() => void run(newName, () => make(newListId, newName))} sx={{ textTransform: 'none' }}>
            {t('inventory.connect.make', { name: newName })}
          </Button>
        </Box>
      ) : (
        <List disablePadding aria-labelledby={id}>
          {lists.map((list, i) => (
            <ListItem key={list.id} disableGutters divider={i < lists.length - 1} sx={{ gap: 1 }}>
              <ListItemText primary={list.name} secondary={list.access === 'link' ? t('inventory.feeds.guests') : undefined} sx={{ overflowWrap: 'anywhere', minWidth: 0 }} />
              <Button
                variant="outlined"
                disabled={busy}
                aria-label={t('inventory.connect.list', { name: list.name })}
                onClick={() => void run(list.name, () => connect(list))}
                sx={{ flexShrink: 0 }}
              >
                {t('inventory.connect')}
              </Button>
            </ListItem>
          ))}
        </List>
      )}
      {problem !== null && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {problem}
        </Alert>
      )}
    </Paper>
  );
}
