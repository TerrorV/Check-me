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
import { MapScreen } from './MapScreen';
import { storeHash, storesHash, type StoresPage } from './route';
import { ShareStoreDialog } from './ShareStoreDialog';
import { StoreScreen } from './StoreScreen';
import { StoresOverview } from './StoresOverview';
import type { SyncedStores } from './SyncedStores';
import { maxStoreNameLength, type StoreView } from './types';
import { useShown, useStoreViews } from './useStores';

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

function Opening() {
  const { t } = useTexts();
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
      <CircularProgress aria-label={t('stores.opening')} />
    </Box>
  );
}

/** Instead of a store that has no content on this device yet, and may never get any. */
function NotOpened({ stores, store }: { readonly stores: SyncedStores; readonly store: StoreView }) {
  const { t } = useTexts();
  return (
    <Stack spacing={2} sx={{ p: 2, alignItems: 'flex-start' }}>
      <Alert severity="warning">{t(store.state === 'unknown' ? 'stores.unknown' : 'stores.unreachable')}</Alert>
      <Button onClick={() => void stores.refresh()}>{t('stores.tryAgain')}</Button>
    </Stack>
  );
}

interface StoresSectionProps {
  readonly page: StoresPage;
  readonly stores: SyncedStores;
  /** Back to the shopping list. */
  readonly onLeave: () => void;
  /** A list's code was scanned where a store's was expected. */
  readonly onScannedList: (listId: string) => void;
  /** An invitation to a household was scanned; gets its token. Without it the app has no accounts. */
  readonly onInvitation: ((token: string) => void) | undefined;
}

/** The stores (PLAN.md D16): the ones this device knows, one store with its sections, and its map. */
export function StoresSection({ page, stores, onLeave, onScannedList, onInvitation }: StoresSectionProps) {
  const { t } = useTexts();
  const storeId = page.kind === 'overview' ? null : page.id;
  useShown(stores, storeId ?? 'all');
  const views = useStoreViews(stores);
  const store = views?.find((view) => view.id === storeId);
  const name = store?.state === 'ready' ? store.name : null;
  const back = {
    overview: { label: t('stores.leave'), go: onLeave },
    store: { label: t('stores.back'), go: () => (window.location.hash = storesHash) },
    map: { label: t('stores.map.back'), go: () => (window.location.hash = storeHash(storeId ?? '')) },
  }[page.kind];

  return (
    <>
      <AppBar position="sticky">
        <Toolbar>
          <IconButton
            color="inherit"
            edge="start"
            aria-label={back.label}
            onClick={() => back.go()}
            sx={{ mr: 1 }}
          >
            <ArrowBackRounded />
          </IconButton>
          <Typography variant="h6" component="h1" sx={{ flexGrow: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {name === null ? t('stores.open') : page.kind === 'map' ? t('stores.map.title', { name }) : name}
          </Typography>
          {store?.state === 'ready' && page.kind === 'store' && <StoreActions key={store.id} stores={stores} store={store} />}
        </Toolbar>
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {views !== null && storeId === null ? (
          <StoresOverview stores={stores} views={views} onScannedList={onScannedList} onInvitation={onInvitation} />
        ) : store === undefined || store.state === 'loading' ? (
          <Opening />
        ) : store.state !== 'ready' ? (
          <NotOpened stores={stores} store={store} />
        ) : page.kind === 'map' ? (
          <MapScreen key={store.id} stores={stores} store={store} />
        ) : (
          <StoreScreen key={store.id} stores={stores} store={store} />
        )}
      </Container>
    </>
  );
}
