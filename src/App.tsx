import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import CssBaseline from '@mui/material/CssBaseline';
import IconButton from '@mui/material/IconButton';
import Snackbar from '@mui/material/Snackbar';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import FolderOpenRounded from '@mui/icons-material/FolderOpenRounded';
import HelpOutlineRounded from '@mui/icons-material/HelpOutlineRounded';
import Inventory2Rounded from '@mui/icons-material/Inventory2Rounded';
import PlaylistAddRounded from '@mui/icons-material/PlaylistAddRounded';
import StorefrontRounded from '@mui/icons-material/StorefrontRounded';
import { AccountMenu } from './account/AccountMenu';
import type { AccountSession } from './account/AccountSession';
import { HouseholdSection } from './account/HouseholdSection';
import { JoinDialog } from './account/JoinDialog';
import { isHouseholdHash } from './account/route';
import { SessionNotice } from './account/SessionNotice';
import { useAccountIfAny } from './account/useAccount';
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
import { storeHash, storesHash, storesPageFromHash } from './stores/route';
import type { SyncedStores } from './stores/SyncedStores';
import { createBrandTheme } from './theme';

// The inventory screens are their own chunk: the shopping list does not load them (the service worker still precaches it).
const InventorySection = __FEATURE_INVENTORY__
  ? lazy(() => import('./inventory/InventorySection').then((module) => ({ default: module.InventorySection })))
  : null;
const StoresSection = __FEATURE_STORES__
  ? lazy(() => import('./stores/StoresSection').then((module) => ({ default: module.StoresSection })))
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
 * or a new list is created, and the hash is set to match. While another page is shown (`active` false) no list is
 * opened or created.
 */
function useListFromLocation(store: ListStore, active: boolean): void {
  const started = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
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
        const { hash } = window.location;
        void (last === null ? store.create() : store.open(last)).then((list) => {
          // Someone may have signed in or out meanwhile, or gone to another page: the address is no longer ours then.
          if (mounted.current && window.location.hash === hash) {
            window.history.replaceState(null, '', listHash(list.id));
          }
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

function Loading({ label }: { readonly label: string }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
      <CircularProgress aria-label={label} />
    </Box>
  );
}

interface ShellProps {
  readonly inventoryApi: (settings: InventorySettings) => InventoryApi;
  readonly stores: SyncedStores | undefined;
  readonly account: AccountSession | undefined;
}

function Shell({ inventoryApi, stores, account }: ShellProps) {
  const store = useListStore();
  const list = useOpenList();
  const { t } = useTexts();
  const [openDialog, setOpenDialog] = useState(false);
  /** What a scanned code opened although the user was asked for the other kind; said while that is on screen. */
  const [openedInstead, setOpenedInstead] = useState<{ readonly kind: 'list' | 'store'; readonly hash: string } | null>(null);
  const hash = useLocationHash();
  if (openedInstead !== null && openedInstead.hash !== hash) {
    setOpenedInstead(null);
  }
  // Without a feature its routes are unknown hashes like any other.
  const inventoryPage = __FEATURE_INVENTORY__ ? inventoryPageFromHash(hash) : null;
  const storesPage = __FEATURE_STORES__ && stores !== undefined ? storesPageFromHash(hash) : null;
  const who = useAccountIfAny(account);
  /** Whose household is on screen; null while another page is. */
  const householdOf = isHouseholdHash(hash) ? (who?.me ?? null) : null;
  useListFromLocation(store, inventoryPage === null && storesPage === null && householdOf === null);
  const openInvitation =
    account === undefined || who?.status === 'off'
      ? undefined
      : (token: string): void => {
          setOpenDialog(false);
          account.openInvitation(token);
        };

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

  const backToList = (): void => {
    const id = listId ?? readLastListId();
    window.location.hash = id === null ? '' : listHash(id);
  };

  const openInstead = (kind: 'list' | 'store', target: string): void => {
    setOpenDialog(false);
    window.location.hash = target;
    setOpenedInstead({ kind, hash: target });
  };
  const openedInsteadMessage = __FEATURE_STORES__ && __FEATURE_SCAN__ && openedInstead !== null && (
    <Snackbar
      open
      autoHideDuration={10_000}
      onClose={() => setOpenedInstead(null)}
      message={t(openedInstead.kind === 'store' ? 'stores.scan.wasStore' : 'stores.scan.wasList')}
    />
  );

  if (account !== undefined && who !== null && householdOf !== null) {
    return <HouseholdSection account={account} me={householdOf} household={who.household} onLeave={backToList} />;
  }
  if (InventorySection !== null && inventoryPage !== null) {
    return (
      <Suspense fallback={<Loading label={t('inventory.opening')} />}>
        <InventorySection page={inventoryPage} apiFor={inventoryApi} onLeave={backToList} />
      </Suspense>
    );
  }
  if (StoresSection !== null && stores !== undefined && storesPage !== null) {
    return (
      <Suspense fallback={<Loading label={t('stores.opening')} />}>
        <StoresSection
          page={storesPage}
          stores={stores}
          onLeave={backToList}
          onScannedList={(id) => openInstead('list', listHash(id))}
          onInvitation={openInvitation}
        />
        {openedInsteadMessage}
      </Suspense>
    );
  }

  return (
    <>
      <AppBar position="sticky">
        {/* With the account's button there are six: closer together on a phone, so that the name stays on one line. */}
        <Toolbar sx={{ '&:has([data-account]) .MuiIconButton-root': { px: { xs: 0.75, sm: 1 } } }}>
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
          {__FEATURE_STORES__ && stores !== undefined && (
            <IconButton color="inherit" aria-label={t('stores.open')} onClick={() => (window.location.hash = storesHash)}>
              <StorefrontRounded />
            </IconButton>
          )}
          <LanguageMenu />
          {account !== undefined && <AccountMenu account={account} />}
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
          <Loading label={t('app.openingList')} />
        ) : (
          <ListScreen key={list.id} list={list} inventoryApi={inventoryApi} stores={stores} />
        )}
      </Container>
      {openDialog && (
        <OpenListDialog
          currentLink={listId === undefined ? null : shareLink(listId)}
          onOpen={(id) => {
            setOpenDialog(false);
            window.location.hash = listHash(id);
          }}
          onOpenStore={__FEATURE_STORES__ && stores !== undefined ? (id) => openInstead('store', storeHash(id)) : undefined}
          onInvitation={openInvitation}
          onClose={() => setOpenDialog(false)}
        />
      )}
      {openedInsteadMessage}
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

export interface AppProps {
  readonly store: ListStore;
  /** The installed app's service worker (main.tsx); without it no "new version" prompt shows. */
  readonly updates?: AppUpdates;
  /** Makes the InventoryService client from the saved settings; tests pass a fake. */
  readonly inventoryApi?: (settings: InventorySettings) => InventoryApi;
  /** The stores this device knows; without them the app has no stores section. */
  readonly stores?: SyncedStores;
  /** Who is signed in; without it the app has no accounts. */
  readonly account?: AccountSession;
}

const defaultInventoryApi = (settings: InventorySettings): InventoryApi => {
  if (!__FEATURE_INVENTORY__) {
    throw new Error('This build has no inventory section');
  }
  return createInventoryApi(settings);
};

export default function App({ store, updates, inventoryApi = defaultInventoryApi, stores, account }: AppProps) {
  return (
    <LanguageProvider>
      <BrandTheme>
        <ListStoreProvider store={store}>
          {account !== undefined && <SessionNotice account={account} />}
          <Shell inventoryApi={inventoryApi} stores={stores} account={account} />
          {account !== undefined && <JoinDialog account={account} />}
          {updates !== undefined && <UpdatePrompt updates={updates} />}
        </ListStoreProvider>
      </BrandTheme>
    </LanguageProvider>
  );
}
