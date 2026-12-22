import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import CssBaseline from '@mui/material/CssBaseline';
import IconButton from '@mui/material/IconButton';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import FolderOpenRounded from '@mui/icons-material/FolderOpenRounded';
import HelpOutlineRounded from '@mui/icons-material/HelpOutlineRounded';
import Inventory2Rounded from '@mui/icons-material/Inventory2Rounded';
import PlaylistAddRounded from '@mui/icons-material/PlaylistAddRounded';
import { brand } from './brand';
import { useTexts } from './i18n/context';
import { LanguageMenu } from './i18n/LanguageMenu';
import { LanguageProvider } from './i18n/LanguageProvider';
import { createInventoryApi, type InventoryApi } from './inventory/client';
import { inventoryHash, inventoryPageFromHash } from './inventory/route';
import type { InventorySettings } from './inventory/settings';
import { readLastListId, writeLastListId } from './routing/lastList';
import { listHash, listIdFromHash, shareLink } from './routing/shareLink';
import { ListScreen } from './screens/ListScreen';
import { OpenListDialog } from './screens/OpenListDialog';
import type { AppUpdates } from './pwa/appUpdates';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { ListStoreProvider, useListStore, useOpenList } from './store/StoreContext';
import type { ListStore } from './store/types';
import { createBrandTheme } from './theme';

// The inventory screens are their own chunk: the shopping list does not load them (the service worker still precaches it).
const InventorySection = __FEATURE_INVENTORY__
  ? lazy(() => import('./inventory/InventorySection').then((module) => ({ default: module.InventorySection })))
  : null;

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function useLocationHash(): string {
  return useSyncExternalStore(subscribeToHash, () => window.location.hash);
}

/**
 * The location hash `#/l/{id}` names the open list. Without one, the last list is opened,
 * or a new list is created, and the hash is set to match. While an inventory page is shown
 * (`active` false) no list is opened or created.
 */
function useListFromLocation(store: ListStore, active: boolean): void {
  const started = useRef(false);
  useEffect(() => {
    if (!active) {
      return;
    }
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
    } else {
      follow();
    }

    const onHashChange = (): void => {
      follow();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [store, active]);
}

function Shell({ inventoryApi }: { readonly inventoryApi: (settings: InventorySettings) => InventoryApi }) {
  const store = useListStore();
  const list = useOpenList();
  const { t } = useTexts();
  const [openDialog, setOpenDialog] = useState(false);
  const hash = useLocationHash();
  // Without the inventory section its routes are unknown hashes like any other.
  const inventoryPage = __FEATURE_INVENTORY__ ? inventoryPageFromHash(hash) : null;
  useListFromLocation(store, inventoryPage === null);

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

  if (InventorySection !== null && inventoryPage !== null) {
    return (
      <Suspense
        fallback={
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress aria-label={t('inventory.opening')} />
          </Box>
        }
      >
        <InventorySection
          page={inventoryPage}
          apiFor={inventoryApi}
          onLeave={() => {
            const id = listId ?? readLastListId();
            window.location.hash = id === null ? '' : listHash(id);
          }}
        />
      </Suspense>
    );
  }

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
            {brand.name}
          </Typography>
          {brand.supportUrl !== null && (
            <IconButton color="inherit" aria-label={t('app.help')} component="a" href={brand.supportUrl} target="_blank" rel="noreferrer">
              <HelpOutlineRounded />
            </IconButton>
          )}
          {__FEATURE_INVENTORY__ && (
            <IconButton color="inherit" aria-label={t('inventory.open')} onClick={() => (window.location.hash = inventoryHash('putAway'))}>
              <Inventory2Rounded />
            </IconButton>
          )}
          <LanguageMenu />
          <IconButton color="inherit" aria-label={t('app.openList')} onClick={() => setOpenDialog(true)}>
            <FolderOpenRounded />
          </IconButton>
          <IconButton color="inherit" aria-label={t('app.newList')} edge="end" onClick={() => void createList()}>
            <PlaylistAddRounded />
          </IconButton>
        </Toolbar>
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {list === null ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress aria-label={t('app.openingList')} />
          </Box>
        ) : (
          <ListScreen key={list.id} list={list} inventoryApi={inventoryApi} />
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

/** The brand's theme, with MUI's own texts in the active language. */
function BrandTheme({ children }: { readonly children: ReactNode }) {
  const { mui } = useTexts();
  const theme = useMemo(() => createBrandTheme(brand, mui), [mui]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme={brand.colors.dark !== null} />
      {children}
    </ThemeProvider>
  );
}

interface AppProps {
  readonly store: ListStore;
  /** The installed app's service worker (main.tsx); without it no "new version" prompt shows. */
  readonly updates?: AppUpdates;
  /** Makes the InventoryService client from the saved settings; tests pass a fake. */
  readonly inventoryApi?: (settings: InventorySettings) => InventoryApi;
}

const defaultInventoryApi = (settings: InventorySettings): InventoryApi => {
  if (!__FEATURE_INVENTORY__) {
    throw new Error('This build has no inventory section');
  }
  return createInventoryApi(settings);
};

export default function App({ store, updates, inventoryApi = defaultInventoryApi }: AppProps) {
  return (
    <LanguageProvider>
      <BrandTheme>
        <ListStoreProvider store={store}>
          <Shell inventoryApi={inventoryApi} />
          {updates !== undefined && <UpdatePrompt updates={updates} />}
        </ListStoreProvider>
      </BrandTheme>
    </LanguageProvider>
  );
}
