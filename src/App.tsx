import { useEffect, useRef, useState } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import CssBaseline from '@mui/material/CssBaseline';
import IconButton from '@mui/material/IconButton';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import FolderOpenRounded from '@mui/icons-material/FolderOpenRounded';
import PlaylistAddRounded from '@mui/icons-material/PlaylistAddRounded';
import { readLastListId, writeLastListId } from './routing/lastList';
import { listHash, listIdFromHash, shareLink } from './routing/shareLink';
import { ListScreen } from './screens/ListScreen';
import { OpenListDialog } from './screens/OpenListDialog';
import type { AppUpdates } from './pwa/appUpdates';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { ListStoreProvider, useListStore, useOpenList } from './store/StoreContext';
import type { ListStore } from './store/types';

/**
 * The location hash `#/l/{id}` names the open list. Without one, the last list is opened,
 * or a new list is created, and the hash is set to match.
 */
function useListFromLocation(store: ListStore): void {
  const started = useRef(false);
  useEffect(() => {
    const follow = (): boolean => {
      const listId = listIdFromHash(window.location.hash);
      if (listId === null) {
        return false;
      }
      if (store.getList()?.id !== listId) {
        void store.open(listId);
      }
      return true;
    };

    if (!started.current) {
      started.current = true;
      if (!follow()) {
        const last = readLastListId();
        void (last === null ? store.create() : store.open(last)).then((list) => {
          window.history.replaceState(null, '', listHash(list.id));
        });
      }
    }

    const onHashChange = (): void => {
      follow();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [store]);
}

function Shell() {
  const store = useListStore();
  const list = useOpenList();
  const [openDialog, setOpenDialog] = useState(false);
  useListFromLocation(store);

  const listId = list?.id;
  useEffect(() => {
    if (listId !== undefined) {
      writeLastListId(listId);
    }
  }, [listId]);

  const createList = async (): Promise<void> => {
    const created = await store.create();
    window.location.hash = listHash(created.id);
  };

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
            Check-me
          </Typography>
          <IconButton color="inherit" aria-label="Open list" onClick={() => setOpenDialog(true)}>
            <FolderOpenRounded />
          </IconButton>
          <IconButton color="inherit" aria-label="New list" edge="end" onClick={() => void createList()}>
            <PlaylistAddRounded />
          </IconButton>
        </Toolbar>
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {list === null ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress aria-label="Opening list" />
          </Box>
        ) : (
          <ListScreen key={list.id} list={list} />
        )}
      </Container>
      {openDialog && (
        <OpenListDialog
          currentLink={listId === undefined ? null : shareLink(listId)}
          onOpen={(id) => {
            setOpenDialog(false);
            window.location.hash = listHash(id);
          }}
          onClose={() => setOpenDialog(false)}
        />
      )}
    </>
  );
}

/** `updates` is the installed app's service worker (main.tsx); without it no "new version" prompt shows. */
export default function App({ store, updates }: { readonly store: ListStore; readonly updates?: AppUpdates }) {
  return (
    <ListStoreProvider store={store}>
      <CssBaseline />
      <Shell />
      {updates !== undefined && <UpdatePrompt updates={updates} />}
    </ListStoreProvider>
  );
}
