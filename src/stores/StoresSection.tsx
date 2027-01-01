import { useState } from 'react';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import ShareRounded from '@mui/icons-material/ShareRounded';
import { useTexts } from '../i18n/context';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { NameDialog } from '../screens/NameDialog';
import { AislesScreen } from './AislesScreen';
import { MapScreen } from './MapScreen';
import { storeHash, storesHash, type StoresPage } from './route';
import { ShareStoreDialog } from './ShareStoreDialog';
import { StoreScreen } from './StoreScreen';
import { StoresOverview } from './StoresOverview';
import type { SyncedStores } from './SyncedStores';
import { maxStoreNameLength, type StoreView } from './types';
import { useShown, useStoreViews } from './useStores';

/** The household chosen by someone with an account: the server takes a new store only when it is registered there. */
export interface HouseholdStores {
  /** Resolves with why the store was not made, or null. */
  readonly create: (id: string, name: string) => Promise<string | null>;
  /** A store has another name now. */
  readonly renamed: (id: string, name: string) => void;
  /** Who can open a store; null when it is in no household of this account. */
  readonly find: (id: string) => StoreHousehold | null;
}

export interface StoreHousehold {
  readonly householdName: string;
  readonly access: 'members' | 'link';
}

interface StoreActionsProps {
  readonly stores: SyncedStores;
  readonly store: StoreView;
  readonly household: HouseholdStores | undefined;
  readonly needsAccount: boolean;
}

/** Share, rename and forget: the app bar buttons of a store. */
function StoreActions({ stores, store, household, needsAccount }: StoreActionsProps) {
  const { t } = useTexts();
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<'share' | 'rename' | 'forget' | null>(null);
  const choose = (next: 'rename' | 'forget'): void => {
    setMenuAt(null);
    setDialog(next);
  };
  const close = (): void => setDialog(null);
  const inHousehold = household?.find(store.id) ?? null;

  return (
    <>
      <IconButton color="inherit" aria-label={t('stores.share')} onClick={() => setDialog('share')}>
        <ShareRounded />
      </IconButton>
      <IconButton
        color="inherit"
        edge="end"
        aria-label={t('stores.more')}
        aria-haspopup="menu"
        aria-expanded={menuAt !== null}
        onClick={(e) => setMenuAt(e.currentTarget)}
      >
        <MoreVertRounded />
      </IconButton>
      <Menu anchorEl={menuAt} open={menuAt !== null} onClose={() => setMenuAt(null)}>
        <MenuItem onClick={() => choose('rename')}>{t('stores.rename')}</MenuItem>
        <MenuItem onClick={() => choose('forget')}>{t('stores.forget')}</MenuItem>
      </Menu>
      {dialog === 'share' && <ShareStoreDialog store={store} household={inHousehold} needsAccount={needsAccount} onClose={close} />}
      {dialog === 'rename' && (
        <NameDialog
          title={t('stores.rename')}
          submitLabel={t('edit.save')}
          initialName={store.name}
          maxLength={maxStoreNameLength}
          onSubmit={async (name) => {
            const result = await stores.change(store.id, { type: 'renameStore', name });
            if (result.status === 'rejected') {
              return t('edit.nameRefused');
            }
            household?.renamed(store.id, name);
            return null;
          }}
          onClose={close}
        />
      )}
      {dialog === 'forget' && (
        <ConfirmDialog
          title={t('stores.forget.title', { name: store.name })}
          lines={
            store.onlyHere
              ? [t('stores.forget.onlyHere')]
              : [t(inHousehold === null ? 'stores.forget.text' : 'stores.forget.household'), ...(store.unsent > 0 ? [t('stores.forget.unsent', { count: store.unsent })] : [])]
          }
          confirmLabel={t('stores.forget')}
          onConfirm={() => {
            // Replaced, so that Back does not open the store again.
            window.location.replace(storesHash);
            void stores.forget(store.id);
          }}
          onClose={close}
        />
      )}
    </>
  );
}

function Opening() {
  const { t } = useTexts();
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
      <CircularProgress aria-label={t('stores.opening')} />
    </Box>
  );
}

interface NotOpenedProps {
  readonly stores: SyncedStores;
  readonly why: Exclude<StoreView['state'], 'ready' | 'loading'>;
}

/** Instead of a store that has no content on this device yet, and may never get any. */
function NotOpened({ stores, why }: NotOpenedProps) {
  const { t } = useTexts();
  return (
    <Stack spacing={2} sx={{ p: 2, alignItems: 'flex-start' }}>
      <Alert severity="warning">{t(`stores.${why}`)}</Alert>
      <Button onClick={() => void stores.refresh()}>{t('stores.tryAgain')}</Button>
    </Stack>
  );
}

interface StoresSectionProps {
  readonly page: StoresPage;
  readonly stores: SyncedStores;
  /** Undefined for someone without a household. */
  readonly household: HouseholdStores | undefined;
  /** Nobody is signed in, and what is made here can only be shared with an account. */
  readonly needsAccount: boolean;
  /** A list's code was scanned where a store's was expected. */
  readonly onScannedList: (listId: string) => void;
  /** An invitation to a household was scanned; gets its token. Without it the app has no accounts. */
  readonly onInvitation: ((token: string) => void) | undefined;
}

/** The stores (PLAN.md D16): the ones this device knows, one store with its sections, its aisles and its drawn layout. */
export function StoresSection({ page, stores, household, needsAccount, onScannedList, onInvitation }: StoresSectionProps) {
  const { t } = useTexts();
  const storeId = page.kind === 'overview' ? null : page.id;
  useShown(stores, storeId ?? 'all');
  const views = useStoreViews(stores);
  const store = views?.find((view) => view.id === storeId);
  const name = store?.state === 'ready' ? store.name : null;
  const toStore = { label: t('stores.map.back'), go: () => (window.location.hash = storeHash(storeId ?? '')) };
  const back = {
    overview: null,
    store: { label: t('stores.back'), go: () => (window.location.hash = storesHash) },
    aisles: toStore,
    map: toStore,
  }[page.kind];

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          {back !== null && (
            <IconButton color="inherit" edge="start" aria-label={back.label} onClick={() => back.go()} sx={{ mr: 1 }}>
              <ArrowBackRounded />
            </IconButton>
          )}
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {name === null
              ? t('stores.open')
              : page.kind === 'map'
                ? t('stores.map.title', { name })
                : page.kind === 'aisles'
                  ? t('stores.aisles.title', { name })
                  : name}
          </Typography>
          {store?.state === 'ready' && page.kind === 'store' && (
            <StoreActions key={store.id} stores={stores} store={store} household={household} needsAccount={needsAccount} />
          )}
        </Toolbar>
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {views !== null && storeId === null ? (
          <StoresOverview stores={stores} views={views} household={household} onScannedList={onScannedList} onInvitation={onInvitation} />
        ) : store === undefined || store.state === 'loading' ? (
          <Opening />
        ) : store.state !== 'ready' ? (
          <NotOpened stores={stores} why={store.state} />
        ) : page.kind === 'map' ? (
          <MapScreen key={store.id} stores={stores} store={store} />
        ) : page.kind === 'aisles' ? (
          <AislesScreen key={store.id} stores={stores} store={store} />
        ) : (
          <StoreScreen key={store.id} stores={stores} store={store} />
        )}
      </Container>
    </>
  );
}
