import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRounded from '@mui/icons-material/AddRounded';
import ChecklistRounded from '@mui/icons-material/ChecklistRounded';
import ContentCopyRounded from '@mui/icons-material/ContentCopyRounded';
import MoreVertRounded from '@mui/icons-material/MoreVertRounded';
import QrCode2Rounded from '@mui/icons-material/QrCode2Rounded';
import StorefrontRounded from '@mui/icons-material/StorefrontRounded';
import { useTexts } from '../i18n/context';
import type { InventoryApi } from '../inventory/client';
import { lazyPart } from '../inventory/lazyPart';
import { listHash } from '../routing/shareLink';
import { ConfirmDialog } from '../screens/ConfirmDialog';
import { NameDialog } from '../screens/NameDialog';
import { storeHash } from '../stores/route';
import type { SyncedStores } from '../stores/SyncedStores';
import type { StoreView } from '../stores/types';
import { AccessDialog } from './AccessDialog';
import type { AccountSession, LooseDocument } from './AccountSession';
import { AddToHouseholdDialog } from './AddToHouseholdDialog';
import { describeDocument, describeItems } from './describeDocument';
import { maxDocumentNameLength, type AccountFailure, type Household, type HouseholdDocument } from './api';
import { describeAccountFailure } from './failures';
import { FeedsDialog } from './FeedsDialog';
import { NewDocumentDialog } from './NewDocumentDialog';
import { ShareDocumentDialog } from './ShareDocumentDialog';
import { useAccount } from './useAccount';

// Its own chunk: only a household that has "Our basket" switched on sees it.
const BasketCard = __FEATURE_INVENTORY__
  ? lazy(() => import('../inventory/BasketCard').then((module) => ({ default: module.BasketCard })))
  : null;

// Its own chunk as well: with it come the dialogs to record what was used.
const UseSoonCard = __FEATURE_INVENTORY__ ? lazyPart(() => import('../inventory/UseSoonCard').then((module) => module.UseSoonCard)) : null;

interface DocumentsScreenProps {
  readonly account: AccountSession;
  readonly household: Household;
  readonly stores: SyncedStores | undefined;
  /** The inventory of the household; null for none. */
  readonly inventory: InventoryApi | null;
}

type DocumentsDialog =
  | { readonly kind: 'new'; readonly what: 'list' | 'store' | 'event' }
  | { readonly kind: 'share' | 'rename' | 'access' | 'feeds' | 'end'; readonly document: HouseholdDocument }
  /** The list for an event that was just made: afterwards it opens. */
  | { readonly kind: 'created'; readonly id: string; readonly name: string }
  | { readonly kind: 'add'; readonly document: LooseDocument };

const noStores: readonly StoreView[] = [];
const never = (): (() => void) => () => {};

function useKnownStores(stores: SyncedStores | undefined): readonly StoreView[] {
  return useSyncExternalStore(
    useCallback((listener: () => void) => stores?.subscribe(listener) ?? never(), [stores]),
    () => stores?.getStores() ?? noStores,
  );
}

interface SectionProps {
  readonly id: string;
  readonly title: string;
  readonly children: ReactNode;
}

function Section({ id, title, children }: SectionProps) {
  return (
    <section aria-labelledby={id}>
      <Typography id={id} variant="subtitle1" component="h3">
        {title}
      </Typography>
      {children}
    </section>
  );
}

/** The lists and stores of the chosen household. What was heard last also shows offline; changing something needs a connection. */
export function DocumentsScreen({ account, household, stores, inventory }: DocumentsScreenProps) {
  const texts = useTexts();
  const { t } = texts;
  const { documents: all, data, toCopy } = useAccount(account);
  const known = useKnownStores(stores);
  const documents = all[household.id];
  const [loose, setLoose] = useState<readonly LooseDocument[]>([]);
  /** Why the lists could not be read; what was heard before stays on screen. */
  const [unread, setUnread] = useState<AccountFailure | null>(null);
  const [menu, setMenu] = useState<{ readonly at: HTMLElement; readonly document: HouseholdDocument; readonly isOpen: boolean } | null>(null);
  const [dialog, setDialog] = useState<DocumentsDialog | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { id } = household;

  const load = useCallback(async (): Promise<void> => {
    const result = await account.loadDocuments(id);
    setUnread(result.ok ? null : result);
  }, [account, id]);

  useEffect(() => {
    void account.loadDocuments(id).then((result) => setUnread(result.ok ? null : result));
    void stores?.refresh();
    // Another member may have made or ended one meanwhile.
    const onReturn = (): void => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    };
    window.addEventListener('online', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('online', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [account, id, load, stores]);

  // Only once the household's own ones are known: before that, all would look as if they were not in it.
  const isLoaded = documents !== undefined;
  useEffect(() => {
    let stopped = false;
    if (isLoaded) {
      void account.looseDocuments().then((found) => {
        if (!stopped) {
          setLoose(found);
        }
      });
    }
    return () => {
      stopped = true;
    };
  }, [account, isLoaded, all, known]);

  const worded = (failure: AccountFailure | null): string | null => (failure === null ? null : describeAccountFailure(failure, texts));
  const nameOf = (document: HouseholdDocument): string => {
    // Where this device has the store, its own name is right: it can also be changed offline.
    const store = document.kind === 'store' ? known.find((x) => x.id === document.id && x.state === 'ready') : undefined;
    return store?.name ?? document.name;
  };
  const isOnlyHere = (documentId: string): boolean => data?.isOnlyHere(documentId) ?? false;
  const close = (): void => {
    setDialog(null);
    setProblem(null);
  };
  // Its document stays while the menu fades out.
  const closeMenu = (): void => setMenu(menu && { ...menu, isOpen: false });
  const pick = (kind: 'share' | 'rename' | 'access' | 'feeds' | 'end'): void => {
    closeMenu();
    if (menu !== null) {
      setDialog({ kind, document: menu.document });
    }
  };
  const rename = async (document: HouseholdDocument, name: string): Promise<string | null> => {
    const failure = await account.changeDocument(id, document.id, { name });
    if (failure === null && document.kind === 'store') {
      await stores?.change(document.id, { type: 'renameStore', name });
    }
    return worded(failure);
  };
  const end = async (document: HouseholdDocument): Promise<void> => {
    setBusy(true);
    const failure = await account.endDocument(id, document.id);
    setBusy(false);
    setProblem(worded(failure));
    if (failure === null) {
      setDialog(null);
    } else {
      void load();
    }
  };

  const open = (documents ?? []).filter((x) => !x.ended);
  const lists = open.filter((x) => x.kind === 'list');
  const shops = __FEATURE_STORES__ ? open.filter((x) => x.kind === 'store') : [];
  const chosen = menu?.document;

  const rows = (shown: readonly HouseholdDocument[], label: string) => (
    <List aria-labelledby={label} disablePadding>
      {shown.map((document) => {
        const name = nameOf(document);
        const isStore = __FEATURE_STORES__ && document.kind === 'store';
        return (
          <ListItem
            key={document.id}
            disablePadding
            secondaryAction={
              <IconButton
                edge="end"
                aria-label={t('documents.options', { name })}
                aria-haspopup="menu"
                onClick={(e) => setMenu({ at: e.currentTarget, document, isOpen: true })}
              >
                <MoreVertRounded />
              </IconButton>
            }
          >
            <ListItemButton component="a" href={isStore ? storeHash(document.id) : listHash(document.id)}>
              <ListItemIcon sx={{ minWidth: 40 }}>{isStore ? <StorefrontRounded /> : <ChecklistRounded />}</ListItemIcon>
              <ListItemText
                primary={name}
                secondary={describeDocument(document, texts)}
                sx={{ overflowWrap: 'anywhere' }}
              />
            </ListItemButton>
          </ListItem>
        );
      })}
    </List>
  );

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Typography variant="h6" component="h2" sx={{ overflowWrap: 'anywhere' }}>
        {household.name}
      </Typography>
      {unread !== null && (
        <Alert
          severity="warning"
          sx={{ flexWrap: 'wrap' }}
          action={
            <Button color="inherit" size="small" onClick={() => void load()}>
              {t('common.tryAgain')}
            </Button>
          }
        >
          {worded(unread)}
        </Alert>
      )}
      {documents === undefined && unread === null && (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <CircularProgress aria-label={t('documents.opening')} />
        </Box>
      )}
      {UseSoonCard !== null && inventory !== null && (
        <Suspense fallback={null}>
          <UseSoonCard key={id} api={inventory} />
        </Suspense>
      )}
      {/* Without a list that feeds the inventory there is nothing to see. */}
      {BasketCard !== null && inventory !== null && lists.some((list) => list.feedsInventory) && (
        <Suspense fallback={null}>
          <BasketCard api={inventory} householdId={id} />
        </Suspense>
      )}
      <Section id="household-lists" title={t('documents.lists')}>
        {documents !== undefined && lists.length === 0 && <Typography color="text.secondary">{t('documents.lists.none')}</Typography>}
        {lists.length > 0 && rows(lists, 'household-lists')}
        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1, mt: 1 }}>
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setDialog({ kind: 'new', what: 'list' })}>
            {t('app.newList')}
          </Button>
          <Button variant="outlined" startIcon={<QrCode2Rounded />} onClick={() => setDialog({ kind: 'new', what: 'event' })}>
            {t('documents.event')}
          </Button>
        </Stack>
      </Section>
      {__FEATURE_STORES__ && stores !== undefined && (
        <Section id="household-stores" title={t('documents.stores')}>
          {documents !== undefined && shops.length === 0 && <Typography color="text.secondary">{t('documents.stores.none')}</Typography>}
          {shops.length > 0 && rows(shops, 'household-stores')}
          <Button startIcon={<AddRounded />} onClick={() => setDialog({ kind: 'new', what: 'store' })} sx={{ mt: 1 }}>
            {t('documents.newStore')}
          </Button>
        </Section>
      )}
      {loose.length > 0 && (
        <Section id="household-loose" title={t('documents.loose')}>
          <Typography variant="body2" color="text.secondary">
            {t('documents.loose.text')}
          </Typography>
          <List aria-labelledby="household-loose" disablePadding>
            {loose.map((document) => {
              const label = document.kind === 'store' ? document.name : describeItems(document.items, texts);
              return (
                <ListItem key={document.id} disableGutters sx={{ gap: 1 }}>
                  <ListItemIcon sx={{ minWidth: 32 }}>
                    {__FEATURE_STORES__ && document.kind === 'store' ? <StorefrontRounded /> : <ChecklistRounded />}
                  </ListItemIcon>
                  <ListItemText primary={label} sx={{ overflowWrap: 'anywhere' }} />
                  <Button aria-label={t('documents.add.name', { name: label })} onClick={() => setDialog({ kind: 'add', document })}>
                    {t('documents.add')}
                  </Button>
                </ListItem>
              );
            })}
          </List>
        </Section>
      )}
      {toCopy.length > 0 && (
        <Section id="device-only" title={t('copy.device')}>
          <Typography variant="body2" color="text.secondary">
            {t('copy.device.text', { count: toCopy.length })}
          </Typography>
          <Button startIcon={<ContentCopyRounded />} onClick={() => account.offerCopy()} sx={{ mt: 1 }}>
            {t('copy.device.open')}
          </Button>
        </Section>
      )}

      <Menu anchorEl={menu?.at} open={menu?.isOpen ?? false} onClose={closeMenu}>
        <MenuItem onClick={() => pick('share')}>{t('documents.share')}</MenuItem>
        <MenuItem onClick={() => pick('access')}>{t('documents.access')}</MenuItem>
        {__FEATURE_INVENTORY__ && chosen?.kind === 'list' && <MenuItem onClick={() => pick('feeds')}>{t('inventory.open')}</MenuItem>}
        <MenuItem onClick={() => pick('rename')}>{t('documents.rename')}</MenuItem>
        <MenuItem onClick={() => pick('end')}>{t(chosen?.kind === 'store' ? 'documents.end.store' : 'documents.end.list')}</MenuItem>
      </Menu>

      {dialog?.kind === 'new' && (
        <NewDocumentDialog
          key={dialog.what}
          account={account}
          household={household}
          kind={dialog.what}
          onCreated={(created, name) => {
            if (dialog.what === 'event') {
              setDialog({ kind: 'created', id: created, name });
            } else {
              window.location.hash = __FEATURE_STORES__ && dialog.what === 'store' ? storeHash(created) : listHash(created);
            }
          }}
          // The dialog also closes after it has made something, which may have opened the next one.
          onClose={() => setDialog((now) => (now?.kind === 'new' ? null : now))}
        />
      )}
      {dialog?.kind === 'created' && (
        <ShareDocumentDialog
          document={{ id: dialog.id, kind: 'list', access: 'link' }}
          name={dialog.name}
          householdName={household.name}
          onlyHere={isOnlyHere(dialog.id)}
          onClose={() => (window.location.hash = listHash(dialog.id))}
        />
      )}
      {dialog?.kind === 'share' && (
        <ShareDocumentDialog
          document={dialog.document}
          name={nameOf(dialog.document)}
          householdName={household.name}
          onlyHere={isOnlyHere(dialog.document.id)}
          onClose={close}
        />
      )}
      {dialog?.kind === 'rename' && (
        <NameDialog
          title={t('documents.rename')}
          submitLabel={t('edit.save')}
          initialName={nameOf(dialog.document)}
          maxLength={maxDocumentNameLength}
          onSubmit={(name) => rename(dialog.document, name)}
          onClose={close}
        />
      )}
      {dialog?.kind === 'access' && (
        <AccessDialog
          document={dialog.document}
          name={nameOf(dialog.document)}
          householdName={household.name}
          onSave={async (access) => worded(await account.changeDocument(id, dialog.document.id, { access }))}
          onClose={close}
        />
      )}
      {__FEATURE_INVENTORY__ && dialog?.kind === 'feeds' && (
        <FeedsDialog
          document={dialog.document}
          householdName={household.name}
          onSave={async (feedsInventory) => worded(await account.changeDocument(id, dialog.document.id, { feedsInventory }))}
          onClose={close}
        />
      )}
      {dialog?.kind === 'end' && (
        <ConfirmDialog
          title={t('documents.end.title', { name: nameOf(dialog.document) })}
          lines={[t('documents.end.text')]}
          confirmLabel={t(dialog.document.kind === 'store' ? 'documents.end.store' : 'documents.end.list')}
          problem={problem}
          disabled={busy}
          onConfirm={() => void end(dialog.document)}
          onClose={close}
        />
      )}
      {dialog?.kind === 'add' && (
        <AddToHouseholdDialog account={account} household={household} document={dialog.document} onAdded={close} onClose={close} />
      )}
    </Stack>
  );
}
