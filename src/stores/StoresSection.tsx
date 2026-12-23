import { useEffect, useState, useSyncExternalStore } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import ArrowBackRounded from '@mui/icons-material/ArrowBackRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import ShareRounded from '@mui/icons-material/ShareRounded';
import { useTexts } from '../i18n/context';
import { ConfirmDialog } from './ConfirmDialog';
import { NameDialog } from './NameDialog';
import { storesHash, type StoresPage } from './route';
import { ShareStoreDialog } from './ShareStoreDialog';
import { StoreScreen } from './StoreScreen';
import { StoresOverview } from './StoresOverview';
import type { SyncedStores } from './SyncedStores';
import { maxStoreNameLength, type StoreView } from './types';

/** Tells `stores` what is on screen, and reads it again when the page gets the focus back. */
function useShown(stores: SyncedStores, storeId: string | null): void {
  useEffect(() => {
    void stores.show(storeId === null ? 'all' : { id: storeId });
    const refresh = (): void => {
      if (document.visibilityState === 'visible') {
        void stores.refresh();
      }
    };
    window.addEventListener('focus', refresh);
    // An installed app that comes back from the background may only get this one.
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      void stores.show(null);
    };
  }, [stores, storeId]);
}

/** Share, rename and forget: the app bar buttons of a store. */
function StoreActions({ stores, store }: { readonly stores: SyncedStores; readonly store: StoreView }) {
  const { t } = useTexts();
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<'share' | 'rename' | 'forget' | null>(null);
  const choose = (next: 'rename' | 'forget'): void => {
    setMenuAt(null);
    setDialog(next);
  };
  const close = (): void => setDialog(null);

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
      {dialog === 'share' && <ShareStoreDialog store={store} onClose={close} />}
      {dialog === 'rename' && (
        <NameDialog
          title={t('stores.rename')}
          submitLabel={t('edit.save')}
          initialName={store.name}
          maxLength={maxStoreNameLength}
          onSubmit={async (name) => {
            const result = await stores.change(store.id, { type: 'renameStore', name });
            return result.status === 'rejected' ? t('edit.nameRefused') : null;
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
              : [t('stores.forget.text'), ...(store.unsent > 0 ? [t('stores.forget.unsent', { count: store.unsent })] : [])]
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

interface StoresSectionProps {
  readonly page: StoresPage;
  readonly stores: SyncedStores;
  /** Back to the shopping list. */
  readonly onLeave: () => void;
}

/** The stores (PLAN.md D16): the ones this device knows, and one store with its sections. */
export function StoresSection({ page, stores, onLeave }: StoresSectionProps) {
  const { t } = useTexts();
  const storeId = page.kind === 'store' ? page.id : null;
  useShown(stores, storeId);
  const views = useSyncExternalStore(
    (listener) => stores.subscribe(listener),
    () => stores.getStores(),
  );
  const store = views?.find((view) => view.id === storeId);

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          <IconButton
            color="inherit"
            edge="start"
            aria-label={t(storeId === null ? 'stores.leave' : 'stores.back')}
            onClick={storeId === null ? onLeave : () => (window.location.hash = storesHash)}
            sx={{ mr: 1 }}
          >
            <ArrowBackRounded />
          </IconButton>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {store?.state === 'ready' ? store.name : t('stores.open')}
          </Typography>
          {store?.state === 'ready' && <StoreActions key={store.id} stores={stores} store={store} />}
        </Toolbar>
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {views !== null && storeId === null ? (
          <StoresOverview stores={stores} views={views} />
        ) : store !== undefined ? (
          <StoreScreen key={store.id} stores={stores} store={store} />
        ) : (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress aria-label={t('stores.opening')} />
          </Box>
        )}
      </Container>
    </>
  );
}
