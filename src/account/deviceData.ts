import { createCheckmeApi } from '../api/client';
import { ownedName } from '../deviceOwner';
import { createInventoryApi } from '../inventory/client';
import { readInventorySettings } from '../inventory/settings';
import { ReceiptOutbox } from '../receipts/ReceiptOutbox';
import { openReceiptsDb } from '../receipts/receiptsDb';
import { LiveUpdates } from '../store/LiveUpdates';
import { openLocalDb } from '../store/localDb';
import { openPicturesDb } from '../store/picturesDb';
import { SyncedListStore } from '../store/SyncedListStore';
import { createStoresApi } from '../stores/api';
import { openStoresDb } from '../stores/storesDb';
import { SyncedStores } from '../stores/SyncedStores';
import type { FetchImpl } from './api';
import { countUnsent, listsDatabase, picturesDatabase, receiptsDatabase, storesDatabase } from './deviceStorage';

/** The lists, stores and confirmed receipts the app works with: those of one account, or those of the device when nobody is signed in. */
export interface DeviceData {
  /** Account ID, or null for the device's own. */
  readonly owner: string | null;
  readonly store: SyncedListStore;
  readonly stores: SyncedStores | undefined;
  /** Receipts on their way to the inventory. */
  readonly receipts: ReceiptOutbox | undefined;
  /** Changes the server does not have yet. */
  unsent(): Promise<number>;
  /** True for a list or a store that was made here and never reached the server. */
  isOnlyHere(id: string): boolean;
  /** Tries to send what is unsent. */
  sync(): Promise<void>;
  /** Drops a list or a store, unsent changes included: nobody here may open it any more. */
  forget(id: string): Promise<void>;
  /** Drops what waits for a household the account is not in any more, besides its lists and stores. */
  forgetHousehold(id: string): Promise<void>;
  /** Stops at once, without waiting for calls in progress; what they answer is not kept. */
  close(): void;
}

export type OpenDeviceData = (owner: string | null, fetchImpl: FetchImpl) => DeviceData;

/** Sends the receipts of an account to their households; without accounts to the inventory whose address this device has. */
function openReceipts(owner: string | null, fetchImpl: FetchImpl): ReceiptOutbox {
  return new ReceiptOutbox({
    db: openReceiptsDb(ownedName(receiptsDatabase, owner)),
    owner,
    apiOf: (place) => {
      if (owner !== null) {
        return createInventoryApi({ householdId: place, send: fetchImpl });
      }
      const settings = readInventorySettings();
      return settings?.baseUrl === place ? createInventoryApi(settings) : null;
    },
  });
}

export function openDeviceData(baseUrl: string, owner: string | null, fetchImpl: FetchImpl): DeviceData {
  // Lists and unsent changes live in IndexedDB and sync with the Checkme v2 API (PLAN.md D4).
  const store = new SyncedListStore({
    api: createCheckmeApi(baseUrl, fetchImpl),
    db: openLocalDb(ownedName(listsDatabase, owner)),
    pictures: openPicturesDb(ownedName(picturesDatabase, owner)),
    signedOut: owner === null,
  });
  // The open list's event stream tells the store when another browser changed it (PLAN.md D6).
  const live = new LiveUpdates({ target: store, baseUrl });
  live.start();
  // Shops with their sections (PLAN.md D16). Here and not in their screens, so that unsent changes go out on every start.
  const stores = __FEATURE_STORES__
    ? new SyncedStores({ api: createStoresApi(baseUrl, fetchImpl), db: openStoresDb(ownedName(storesDatabase, owner)), signedOut: owner === null })
    : undefined;
  const receipts = __FEATURE_RECOGNITION__ ? openReceipts(owner, fetchImpl) : undefined;

  return {
    owner,
    store,
    stores,
    receipts,
    // The database also has what other tabs queued; without IndexedDB there is only what this page holds.
    unsent: async () =>
      Math.max(store.status().pendingOps + (stores?.unsent() ?? 0) + ((await receipts?.unsent()) ?? 0), owner === null ? 0 : await countUnsent(owner).catch(() => 0)),
    isOnlyHere: (id) => store.isOnlyHere(id) || (stores?.getStores()?.some((x) => x.id === id && x.onlyHere) ?? false),
    sync: async () => {
      await Promise.all([store.sync(), stores?.refresh(), receipts?.sync()]);
    },
    forget: async (id) => {
      await Promise.all([store.forget(id), stores?.drop(id)]);
    },
    forgetHousehold: async (id) => {
      await receipts?.forget(id);
    },
    close: () => {
      live.stop();
      void store.abandon();
      void stores?.abandon();
      void receipts?.abandon();
    },
  };
}
