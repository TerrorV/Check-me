import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Container from '@mui/material/Container';
import Snackbar from '@mui/material/Snackbar';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import ChecklistRounded from '@mui/icons-material/ChecklistRounded';
import FolderOpenRounded from '@mui/icons-material/FolderOpenRounded';
import HomeRounded from '@mui/icons-material/HomeRounded';
import Inventory2Rounded from '@mui/icons-material/Inventory2Rounded';
import LoginRounded from '@mui/icons-material/LoginRounded';
import PlaylistAddRounded from '@mui/icons-material/PlaylistAddRounded';
import StorefrontRounded from '@mui/icons-material/StorefrontRounded';
import { findDocument, hasAccounts, type AccountSession, type AccountState } from './account/AccountSession';
import { householdsOf, roleIn, type Party } from './account/api';
import { ClosedList } from './account/ClosedList';
import { CopyListsDialog } from './account/CopyListsDialog';
import { DeviceLists } from './account/DeviceLists';
import { DocumentsScreen } from './account/DocumentsScreen';
import { readAwaitedPicture, readWantedPhoto, writeAwaitedPicture, writeWantedPhoto, type WantedPhoto } from './account/deviceStorage';
import { describeAccountFailure } from './account/failures';
import { JoinDialog } from './account/JoinDialog';
import { ListHeading } from './account/ListHeading';
import { NewDocumentDialog } from './account/NewDocumentDialog';
import { documentsHash, householdHash, isDocumentsHash, isHouseholdHash } from './account/route';
import { SessionNotice } from './account/SessionNotice';
import { SignInDialog } from './account/SignInDialog';
import { useAccountIfAny } from './account/useAccount';
import { portal } from './apps';
import { brand } from './brand';
import { BrandTheme } from './BrandTheme';
import { useTexts } from './i18n/context';
import { LanguageMenu } from './i18n/LanguageMenu';
import { LanguageProvider } from './i18n/LanguageProvider';
import { createInventoryApi, type InventoryApi, type InventoryConnection } from './inventory/client';
import type { InventoryHousehold } from './inventory/InventorySection';
import { inventoryHash, inventoryPageFromHash } from './inventory/route';
import { readInventorySettings } from './inventory/settings';
import type { LoadPeople } from './inventory/stockFormat';
import { BarButton } from './navigation/BarButton';
import { Navigation, type Place } from './navigation/Navigation';
import type { ReceiptOutbox } from './receipts/ReceiptOutbox';
import { forgetLastListId, readLastListId, writeLastListId } from './routing/lastList';
import { listHash, listIdFromHash, shareLink } from './routing/shareLink';
import { HelpLink } from './screens/HelpLink';
import { ListScreen } from './screens/ListScreen';
import { OpenListDialog } from './screens/OpenListDialog';
import type { AppUpdates } from './pwa/appUpdates';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { ListStoreProvider, useListStore, useOpenList } from './store/StoreContext';
import type { ListStore, ListView } from './store/types';
import { storeHash, storesHash, storesPageFromHash } from './stores/route';
import type { HouseholdStores } from './stores/StoresSection';
import type { SyncedStores } from './stores/SyncedStores';

type PlaceId = 'lists' | 'inventory' | 'stores' | 'household';

// What is set once, with its texts: its own chunk, so that the lists do not wait for it.
const HouseholdSection = lazy(() => import('./account/HouseholdSection').then((module) => ({ default: module.HouseholdSection })));

// The inventory screens are their own chunk: the shopping list does not load them (the service worker still precaches it).
const InventorySection = __FEATURE_INVENTORY__
  ? lazy(() => import('./inventory/InventorySection').then((module) => ({ default: module.InventorySection })))
  : null;
const StoresSection = __FEATURE_STORES__
  ? lazy(() => import('./stores/StoresSection').then((module) => ({ default: module.StoresSection })))
  : null;

// What the photo button opens. Its own chunk: most lists are used without photos.
const PhotoTask = __FEATURE_RECOGNITION__
  ? lazy(() => import('./photo/PhotoTask').then((module) => ({ default: module.PhotoTask })))
  : null;

const ReceiptNotice = __FEATURE_RECOGNITION__
  ? lazy(() => import('./receipts/ReceiptNotice').then((module) => ({ default: module.ReceiptNotice })))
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
 * or a new list is created, and the hash is set to match. Someone in a household gets its lists to choose from instead of
 * a new one. While another page is shown (`active` false) no list is opened or created.
 */
function useListFromLocation(store: ListStore, active: boolean, hasHousehold: boolean): void {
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
        if (last === null && hasHousehold) {
          started.current = false;
          window.location.replace(documentsHash); // and on to a list at once, perhaps: the listener below sees that
        } else {
          void (last === null ? store.create() : store.open(last)).then((list) => {
            // Someone may have signed in or out meanwhile, or gone to another page: the address is no longer ours then.
            if (mounted.current && window.location.hash === hash) {
              window.history.replaceState(null, '', listHash(list.id));
            }
          });
        }
      }
    } else {
      follow();
    }

    const onHashChange = (): void => {
      follow();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [store, active, hasHousehold]);
}

const never = (): (() => void) => () => {};

/** Whether it is being said what became of a receipt (`ReceiptNotice`). */
function useTellsReceipt(receipts: ReceiptOutbox | undefined): boolean {
  return useSyncExternalStore(receipts?.subscribe ?? never, () => (receipts?.getNotice() ?? null) !== null);
}

/** Whether this device knows a store, so that the stores are of use to someone who is not signed in. */
function useKnowsStores(stores: SyncedStores | undefined): boolean {
  return useSyncExternalStore(
    useCallback((listener: () => void) => stores?.subscribe(listener) ?? never(), [stores]),
    () => stores?.getStores()?.some((store) => store.state === 'ready') ?? false,
  );
}

function Loading({ label }: { readonly label: string }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
      <CircularProgress aria-label={label} />
    </Box>
  );
}

/** Why the open list cannot be shown; null when it can. Without accounts every list can: the first change makes it. */
function closedReason(who: AccountState, list: ListView): 'refused' | 'membersOnly' | 'missing' | null {
  if (list.closed !== undefined) {
    return list.closed;
  }
  const canBeMade = who.status === 'off' || who.status === 'unknown' || findDocument(who, list.id) !== null;
  return list.missing === true && list.items.length === 0 && !canBeMade ? 'missing' : null;
}

type MakeInventoryApi = (connection: InventoryConnection) => InventoryApi;

/**
 * The inventory, asked for each time it is needed. With accounts it is that of a household; null for none. Without them it
 * is the one whose address and key this device has, which can be entered at any time.
 */
function useInventory(makeApi: MakeInventoryApi, account: AccountSession | null, householdId: string | null): () => InventoryApi | null {
  const ofHousehold = useMemo(
    () => (!__FEATURE_INVENTORY__ || account === null || householdId === null ? null : makeApi(account.inventoryOf(householdId))),
    [makeApi, account, householdId],
  );
  const hasAccount = account !== null;
  /** The same one while address and key stay: what is known of it is kept by it (src/photo/readiness.ts). */
  const ofDevice = useRef<{ readonly settings: string; readonly api: InventoryApi } | null>(null);
  return useCallback(() => {
    // Settings saved by a build with the inventory section are not used without it.
    const settings = !__FEATURE_INVENTORY__ || hasAccount ? null : readInventorySettings();
    if (settings === null) {
      return ofHousehold;
    }
    const key = JSON.stringify(settings);
    if (ofDevice.current?.settings !== key) {
      ofDevice.current = { settings: key, api: makeApi(settings) };
    }
    return ofDevice.current.api;
  }, [makeApi, hasAccount, ofHousehold]);
}

/** The photo that is wanted, from the tap on a photo button of a list until the photo dialog is closed. */
interface PhotoWish {
  readonly wanted: WantedPhoto | null;
  /** It was wanted before the page was loaded, and something was missing then. */
  readonly isResumed: boolean;
  readonly ask: (wanted: WantedPhoto) => void;
  /** The photo dialog is open: a reload of the page does not open it again. */
  readonly ready: () => void;
  /** Something is missing: whoever leaves the page to sign in, or loads it again, goes on with that. */
  readonly missing: () => void;
  readonly close: () => void;
}

/** That of `readWantedPhoto`, or the one that was being taken when the page was loaded again. */
function interruptedPhoto(): WantedPhoto | null {
  const awaited = readAwaitedPicture();
  return readWantedPhoto() ?? (awaited?.mode === undefined ? null : { listId: awaited.listId, purpose: awaited.mode === 'shelf' ? 'shelf' : 'bought' });
}

/** Signing in leaves the page, so the wish is kept until then: whoever comes back goes on where they were. */
function usePhotoWish(): PhotoWish {
  const [wanted, setWanted] = useState(__FEATURE_RECOGNITION__ ? interruptedPhoto : null);
  const [isResumed, setIsResumed] = useState(() => __FEATURE_RECOGNITION__ && readWantedPhoto() !== null);
  const actions = useMemo(() => {
    const set = (next: WantedPhoto | null): void => {
      writeWantedPhoto(next);
      setWanted(next);
      setIsResumed(false);
    };
    return {
      ask: set,
      ready: () => writeWantedPhoto(null),
      close: () => {
        writeAwaitedPicture(null);
        set(null);
      },
    };
  }, []);
  const missing = useCallback(() => writeWantedPhoto(wanted), [wanted]);
  return { wanted, isResumed, missing, ...actions };
}

interface ShellProps {
  readonly inventoryApi: MakeInventoryApi;
  readonly stores: SyncedStores | undefined;
  readonly receipts: ReceiptOutbox | undefined;
  readonly account: AccountSession | undefined;
  readonly photo: PhotoWish;
}

function Shell({ inventoryApi, stores, receipts, account, photo }: ShellProps) {
  const store = useListStore();
  const list = useOpenList();
  const texts = useTexts();
  const { t } = texts;
  const [openDialog, setOpenDialog] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [newListDialog, setNewListDialog] = useState(false);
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
  /** The household and what is set once are on screen. Where the server has no accounts that page is the list. */
  const showsHousehold = isHouseholdHash(hash) && who !== null && who.status !== 'off';
  const household = who?.household ?? null;
  /** The lists and stores of the household are on screen. Without a household that page is the list. */
  const showsDocuments = household !== null && isDocumentsHash(hash);
  useListFromLocation(store, inventoryPage === null && storesPage === null && !showsHousehold && !showsDocuments, household !== null);
  const knowsStores = useKnowsStores(stores);
  const tellsReceipt = useTellsReceipt(receipts);
  const householdId = household?.id;
  const showsInventoryPage = inventoryPage !== null;
  useEffect(() => {
    if (householdId !== undefined) {
      void account?.loadDocuments(householdId); // the list on screen shows its name, the inventory whether one feeds it
    }
  }, [account, householdId, showsInventoryPage]);
  const openInvitation =
    account === undefined || who?.status === 'off'
      ? undefined
      : (token: string): void => {
          setOpenDialog(false);
          account.openInvitation(token);
        };

  const listId = list?.id;
  const closed = who === null || list === null ? null : closedReason(who, list);
  useEffect(() => {
    if (listId === undefined) {
      return;
    }
    if (closed === 'refused' || closed === 'missing') {
      forgetLastListId(listId);
    } else {
      writeLastListId(listId);
    }
  }, [listId, closed]);
  const registered = who === null || listId === undefined ? null : findDocument(who, listId);

  /** What stands between sharing and a list that only this device has. */
  const sharingNeeds = who === null ? null : (account?.sharingNeeds() ?? null);
  const isUnshared = sharingNeeds !== null && list?.onlyHere === true;

  /** The open list is on this device only, and there are accounts: an inventory is a household's, and this list is in none. */
  const cannotFeed =
    __FEATURE_INVENTORY__ && who !== null && (who.me !== null || sharingNeeds === 'account') && registered === null && closed === null && list?.onlyHere === true;

  /** The session once the server is known to have accounts: from then on no address or key of this device is used. */
  const signedInAt = account !== undefined && who !== null && hasAccounts(who) ? account : null;
  const ownInventory = useInventory(inventoryApi, signedInAt, householdId ?? null);
  // What is ticked on a list goes to the inventory of its own household, which need not be the chosen one.
  const listInventory = useInventory(inventoryApi, signedInAt, registered?.household.id ?? householdId ?? null);
  const myId = who?.me?.id;
  const loadPeople = useCallback<LoadPeople>(async () => {
    if (account === undefined || myId === undefined || householdId === undefined) {
      return null;
    }
    const result = await account.loadHousehold(householdId);
    return result.ok ? { me: myId, members: result.value.members } : null;
  }, [account, myId, householdId]);

  const current: PlaceId =
    showsHousehold || (inventoryPage === 'recognition' && signedInAt !== null && household !== null)
      ? 'household'
      : showsInventoryPage
        ? 'inventory'
        : storesPage !== null
          ? 'stores'
          : 'lists';
  /** Someone who opened a shared list without an account sees that list, and what this device has of their own. */
  const isGuest = who?.status === 'signedOut' && (list === null ? current === 'lists' : list.onlyHere !== true);
  const canSignIn = who?.status === 'signedOut' && (who.providers ?? []).length > 0;
  /** Without it, what is set once stands below the list. */
  const hasHouseholdPlace = current === 'household' || (who !== null && who.me !== null) || (canSignIn && !isGuest);

  const createList = async (): Promise<void> => {
    if (household !== null) {
      setNewListDialog(true); // the household has to know it before the server takes it
      return;
    }
    const created = await store.create();
    window.location.hash = listHash(created.id);
  };

  /** From another place, back to the list one was on; from a list, to all of the household. */
  const listsHash = (): string => {
    const id = closed === 'refused' || closed === 'missing' ? null : (listId ?? readLastListId());
    if (household !== null && (id === null || current === 'lists')) {
      return documentsHash;
    }
    return id === null ? '#/' : listHash(id);
  };

  // Each only where the brand has it. The place on screen is always there: an address can lead to one that is not offered.
  const places: Place<PlaceId>[] = [{ id: 'lists', label: t('nav.lists'), href: listsHash(), icon: <ChecklistRounded /> }];
  if (__FEATURE_INVENTORY__ && (!isGuest || current === 'inventory')) {
    places.push({ id: 'inventory', label: t('inventory.open'), href: inventoryHash('putAway'), icon: <Inventory2Rounded /> });
  }
  if (__FEATURE_STORES__ && stores !== undefined && (!isGuest || knowsStores || current === 'stores')) {
    places.push({ id: 'stores', label: t('stores.open'), href: storesHash, icon: <StorefrontRounded /> });
  }
  if (hasHouseholdPlace) {
    places.push({ id: 'household', label: t('nav.household'), href: householdHash, icon: <HomeRounded /> });
  }

  const openList = (id: string): void => {
    setOpenDialog(false);
    window.location.hash = listHash(id);
  };

  const { wanted: wantedPhoto, close: closePhoto } = photo;
  const isElsewhere = showsInventoryPage || storesPage !== null || showsHousehold || (closed !== null && listId === wantedPhoto?.listId);
  useEffect(() => {
    if (wantedPhoto !== null && isElsewhere) {
      closePhoto();
    }
  }, [wantedPhoto, isElsewhere, closePhoto]);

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

  const householdStores: HouseholdStores | undefined =
    account === undefined || who === null || household === null
      ? undefined
      : {
          create: async (id, name) => {
            const failure = await account.createDocument(household.id, { id, kind: 'store', name, access: 'members' });
            return failure === null ? null : describeAccountFailure(failure, texts);
          },
          renamed: (id, name) => {
            const found = findDocument(who, id);
            if (found !== null) {
              void account.changeDocument(found.household.id, id, { name });
            }
          },
          find: (id) => {
            const found = findDocument(who, id);
            return found === null ? null : { householdName: found.household.name, access: found.document.access };
          },
        };

  /** The page with the bar of places, which stays the same one when the page changes: the focus stays on it. */
  const inPlace = (page: ReactNode): ReactNode => (
    <>
      <Navigation places={places} current={current} />
      {page}
    </>
  );

  if (account !== undefined && showsHousehold) {
    return inPlace(
      <Suspense fallback={<Loading label={t('nav.household')} />}>
        <HouseholdSection account={account} onLeft={() => (window.location.hash = listsHash())} />
      </Suspense>,
    );
  }
  if (InventorySection !== null && inventoryPage !== null) {
    const api = signedInAt === null ? null : ownInventory();
    const inventoryHousehold: InventoryHousehold | null =
      who === null || household === null || api === null
        ? null
        : {
            id: household.id,
            api,
            name: householdsOf(who.me).length > 1 ? household.name : null,
            role: household.role,
            loadPeople,
            lists: who.documents[household.id]?.filter((x) => x.kind === 'list' && !x.ended) ?? null,
          };
    return inPlace(
      <Suspense fallback={<Loading label={t('inventory.opening')} />}>
        {/* A key for each household: nothing of one stays on screen when it is another's turn. */}
        <InventorySection
          key={signedInAt === null ? 'device' : (household?.id ?? 'none')}
          page={inventoryPage}
          apiFor={inventoryApi}
          onPhoto={
            __FEATURE_RECOGNITION__
              ? (id) => {
                  window.location.hash = listHash(id); // first: a photo is not wanted any more on another page
                  photo.ask({ listId: id, purpose: 'bought' });
                }
              : undefined
          }
          accounts={signedInAt === null ? undefined : { account: signedInAt, household: inventoryHousehold }}
        />
      </Suspense>,
    );
  }
  if (StoresSection !== null && stores !== undefined && storesPage !== null) {
    return inPlace(
      <Suspense fallback={<Loading label={t('stores.opening')} />}>
        <StoresSection
          page={storesPage}
          stores={stores}
          household={householdStores}
          needsAccount={sharingNeeds === 'account'}
          onScannedList={(id) => openInstead('list', listHash(id))}
          onInvitation={openInvitation}
        />
        {openedInsteadMessage}
      </Suspense>,
    );
  }

  const title = showsDocuments
    ? t(__FEATURE_STORES__ && stores !== undefined ? 'account.documents' : 'documents.lists')
    : (registered?.document.name ?? brand.name);
  return inPlace(
    <>
      <AppBar position="sticky">
        <Toolbar sx={{ gap: { xs: 0.5, sm: 1 } }}>
          <Typography
            variant="h6"
            component="h1"
            sx={{ flexGrow: 1, minWidth: 0, py: 0.5, lineHeight: 1.25, overflowWrap: 'anywhere', fontSize: { xs: '1.125rem', sm: '1.25rem' } }}
          >
            {title}
          </Typography>
          {household !== null && !showsDocuments ? (
            <BarButton label={t('documents.all')} icon={<ChecklistRounded />} href={documentsHash} />
          ) : (
            <BarButton label={t('app.openList')} icon={<FolderOpenRounded />} onClick={() => setOpenDialog(true)} />
          )}
          {/* The page with all lists has its own button for it. */}
          {!showsDocuments && <BarButton label={t('app.newList')} icon={<PlaylistAddRounded />} onClick={() => void createList()} />}
        </Toolbar>
      </AppBar>
      <Container maxWidth="sm" disableGutters component="main">
        {account !== undefined && showsDocuments ? (
          <DocumentsScreen key={household.id} account={account} household={household} stores={stores} inventory={ownInventory()} />
        ) : list === null ? (
          <Loading label={t('app.openingList')} />
        ) : account !== undefined && closed !== null ? (
          <ClosedList key={list.id} account={account} listId={list.id} reason={closed} />
        ) : (
          <Fragment key={list.id}>
            {account !== undefined && <ListHeading account={account} list={list} onOpenList={() => setOpenDialog(true)} />}
            <ListScreen
              list={list}
              inventory={listInventory}
              // The inventory shows the chosen household, and the list can be another one's.
              onOpenInventory={registered?.document.feedsInventory === true ? () => account?.chooseHousehold(registered.household.id) : undefined}
              isBottomTaken={tellsReceipt}
              stores={stores}
              onPhoto={(purpose) => photo.ask({ listId: list.id, purpose })}
            />
          </Fragment>
        )}
      </Container>
      {!hasHouseholdPlace && list !== null && (
        <Box component="footer" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 1, p: 2 }}>
          {/* A list for members only asks for it itself. */}
          {canSignIn && closed !== 'membersOnly' && (
            <Button startIcon={<LoginRounded />} onClick={() => setSigningIn(true)} sx={{ textTransform: 'none' }}>
              {t('account.signIn')}
            </Button>
          )}
          <LanguageMenu />
          <HelpLink />
        </Box>
      )}
      {PhotoTask !== null && wantedPhoto !== null && !isElsewhere && (
        <Suspense fallback={null}>
          <PhotoTask
            listId={wantedPhoto.listId}
            purpose={wantedPhoto.purpose}
            isResumed={photo.isResumed}
            openId={showsDocuments ? undefined : listId}
            account={account}
            inventory={listInventory}
            inventoryApi={inventoryApi}
            receipts={receipts}
            onReady={photo.ready}
            onMissing={photo.missing}
            onClose={photo.close}
          />
        </Suspense>
      )}
      {openDialog && (
        <OpenListDialog
          currentLink={listId === undefined || closed !== null || showsDocuments || isUnshared ? null : shareLink(listId)}
          linkNote={
            registered !== null
              ? registered.document.access === 'members'
                ? t('documents.share.onlyMembers', { household: registered.household.name })
                : t('documents.share.anyone')
              : who !== null && who.me !== null && list?.onlyHere === true
                ? t('documents.share.notAdded')
                : undefined
          }
          inventoryNote={cannotFeed ? t('inventory.feeds.onlyHere') : undefined}
          onOpen={openList}
          onOpenStore={__FEATURE_STORES__ && stores !== undefined ? (id) => openInstead('store', storeHash(id)) : undefined}
          onInvitation={openInvitation}
          onClose={() => setOpenDialog(false)}
        >
          {account === undefined || sharingNeeds === null ? undefined : (
            <DeviceLists
              account={account}
              openId={listId}
              sharingNeeds={isUnshared ? sharingNeeds : null}
              onOpen={openList}
              onSignIn={() => {
                setOpenDialog(false);
                setSigningIn(true);
              }}
            />
          )}
        </OpenListDialog>
      )}
      {signingIn && account !== undefined && <SignInDialog account={account} onClose={() => setSigningIn(false)} />}
      {newListDialog && account !== undefined && household !== null && (
        <NewDocumentDialog
          account={account}
          household={household}
          kind="list"
          onCreated={(id) => (window.location.hash = listHash(id))}
          onClose={() => setNewListDialog(false)}
        />
      )}
      {openedInsteadMessage}
    </>,
  );
}

/** After joining: the household with its members. What one is staff of has all it is for in the portal, if there is one. */
function showJoined(party: Party, account: AccountSession): void {
  const { me } = account.getState();
  if (portal !== null && me !== null && roleIn(party, me.id) === 'staff') {
    account.openPortal();
  } else {
    window.location.hash = householdHash;
  }
}

export interface AppProps {
  readonly store: ListStore;
  /** The installed app's service worker (main.tsx); without it no "new version" prompt shows. */
  readonly updates?: AppUpdates;
  /** Makes the InventoryService client for the saved settings or a household; tests pass a fake. */
  readonly inventoryApi?: MakeInventoryApi;
  /** The stores this device knows; without them the app has no stores section. */
  readonly stores?: SyncedStores;
  /** Takes the receipts that are read from photos; without it their prices are not kept. */
  readonly receipts?: ReceiptOutbox;
  /** Who is signed in; without it the app has no accounts. */
  readonly account?: AccountSession;
}

const defaultInventoryApi: MakeInventoryApi = (connection) => {
  if (!__FEATURE_INVENTORY__) {
    throw new Error('This build has no inventory section');
  }
  return createInventoryApi(connection);
};

export default function App({ store, updates, inventoryApi = defaultInventoryApi, stores, receipts, account }: AppProps) {
  const photo = usePhotoWish();
  return (
    <LanguageProvider>
      <BrandTheme>
        <ListStoreProvider store={store}>
          {account !== undefined && <SessionNotice account={account} />}
          <Shell inventoryApi={inventoryApi} stores={stores} receipts={receipts} account={account} photo={photo} />
          {account !== undefined && <JoinDialog account={account} kind="household" onJoined={(party) => showJoined(party, account)} />}
          {/* After the photo: it takes its own list to a household, if that is needed. */}
          {account !== undefined && photo.wanted === null && <CopyListsDialog account={account} />}
          {ReceiptNotice !== null && receipts !== undefined && (
            <Suspense fallback={null}>
              <ReceiptNotice receipts={receipts} />
            </Suspense>
          )}
          {updates !== undefined && <UpdatePrompt updates={updates} />}
        </ListStoreProvider>
      </BrandTheme>
    </LanguageProvider>
  );
}
