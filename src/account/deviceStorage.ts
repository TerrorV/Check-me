// What the account session keeps in the browser, and how the data of an account is counted and removed. Everything of
// an account carries its ID in the name (deviceOwner.ts): the databases, and the keys in localStorage.
import { brand } from '../brand';
import { ownedName } from '../deviceOwner';
import type { PhotoPurpose } from '../photo/modes';
import { forgetLastListId } from '../routing/lastList';
import { openReceiptsDb } from '../receipts/receiptsDb';
import { openLocalDb, type OutboxRecord } from '../store/localDb';
import { openPicturesDb, type PictureRecord } from '../store/picturesDb';
import { withOutbox, type KnownList } from '../store/SyncedListStore';
import { openStoresDb } from '../stores/storesDb';
import { isDocuments, isMe, type HouseholdDocument, type Me } from './api';

/** Who is signed in on this device, as last heard, so that the app also starts offline. Other tabs watch it. */
export const accountKey = 'checkme.account';
/** Accounts whose data is being removed; what a closed page left undone is finished at the next start. */
const removalsKey = 'checkme.accountRemovals';
/** Set once the server was seen to have accounts, so that the app can say offline what needs one. */
const hadAccountsKey = 'checkme.hadAccounts';
const householdKey = 'checkme.household';
const documentsKey = 'checkme.documents';
/** Lists of the device that this account was offered to copy, and did not want copied. */
const notCopiedKey = 'checkme.notCopied';
/** Where the user was when they left to sign in. For this tab only, and gone once they are back. */
const returnKey = 'checkme.signInReturn';
/** An invitation that was opened and not answered yet; for this tab only, so that it outlives signing in and a reload. */
const invitationKey = 'checkme.invitation';
/** The photo that is wanted while something is missing for it; for this tab only, to go on after signing in. */
const wantedPhotoKey = 'checkme.wantedPhoto';
/** What the camera or the choice of files was opened for; for this tab only, to say after a reload that nothing came of it. */
const awaitedPictureKey = 'checkme.awaitedPicture';

export const listsDatabase = 'checkme';
export const picturesDatabase = 'checkme-pictures';
export const storesDatabase = 'checkme-stores';
export const receiptsDatabase = 'checkme-receipts';

function readJson(storage: () => Storage, key: string): unknown {
  try {
    return JSON.parse(storage().getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: unknown): void {
  try {
    if (value === null) {
      storage().removeItem(key);
    } else {
      storage().setItem(key, JSON.stringify(value));
    }
  } catch {
    // Storage can be unavailable or full; it then lasts while the page is open.
  }
}

const local = (): Storage => localStorage;
const session = (): Storage => sessionStorage;

export function readAccount(): Me | null {
  const value = readJson(local, accountKey);
  return isMe(value) ? value : null;
}

export function writeAccount(me: Me | null): void {
  write(local, accountKey, me);
}

export function hadAccounts(): boolean {
  return readJson(local, hadAccountsKey) === true;
}

export function writeHadAccounts(value: boolean): void {
  write(local, hadAccountsKey, value ? true : null);
}

/** The household chosen on this device by this account. */
export function readHousehold(accountId: string): string | null {
  const value = readJson(local, ownedName(householdKey, accountId));
  return typeof value === 'string' ? value : null;
}

export function writeHousehold(accountId: string, householdId: string): void {
  write(local, ownedName(householdKey, accountId), householdId);
}

/** The lists and stores of each household, by its ID, as last heard. */
export type HouseholdDocuments = Readonly<Record<string, readonly HouseholdDocument[]>>;

export function readDocuments(accountId: string): HouseholdDocuments {
  const value = readJson(local, ownedName(documentsKey, accountId));
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, readonly HouseholdDocument[]] => isDocuments(entry[1])))
    : {};
}

export function writeDocuments(accountId: string, documents: HouseholdDocuments): void {
  write(local, ownedName(documentsKey, accountId), documents);
}

export function readNotCopied(accountId: string): readonly string[] {
  const value = readJson(local, ownedName(notCopiedKey, accountId));
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
}

export function writeNotCopied(accountId: string, listIds: readonly string[]): void {
  write(local, ownedName(notCopiedKey, accountId), listIds);
}

/** Notes the page (location hash) to show again after signing in; empty for none. */
export function writeReturn(hash: string): void {
  write(session, returnKey, hash);
}

/** Reads and forgets it; null when the page does not come back from signing in. */
export function takeReturn(): string | null {
  const hash = readJson(session, returnKey);
  write(session, returnKey, null);
  return typeof hash === 'string' ? hash : null;
}

export function readInvitation(): string | null {
  const token = readJson(session, invitationKey);
  return typeof token === 'string' ? token : null;
}

export function writeInvitation(token: string | null): void {
  write(session, invitationKey, token);
}

/** A photo for a list, and what it is for. */
export interface WantedPhoto {
  readonly listId: string;
  readonly purpose: PhotoPurpose;
}

export function readWantedPhoto(): WantedPhoto | null {
  const value = readJson(session, wantedPhotoKey);
  return typeof value === 'object' && value !== null && 'listId' in value && typeof value.listId === 'string'
    ? { listId: value.listId, purpose: 'purpose' in value && value.purpose === 'shelf' ? 'shelf' : 'bought' }
    : null;
}

export function writeWantedPhoto(wanted: WantedPhoto | null): void {
  write(session, wantedPhotoKey, wanted);
}

/** Of an item (`itemId`), or a photo for the list (`mode`: a receipt, a cart, a shelf and so on). */
export interface AwaitedPicture {
  readonly listId: string;
  readonly itemId?: string;
  readonly mode?: string;
}

/**
 * The picture the user went to take when the page ended: a phone may end it to have memory for the camera, and what was
 * taken then does not arrive (CM-116). Null when there is none.
 */
export function readAwaitedPicture(): AwaitedPicture | null {
  const value = readJson(session, awaitedPictureKey);
  return typeof value === 'object' && value !== null && 'listId' in value && typeof value.listId === 'string' ? (value as AwaitedPicture) : null;
}

export function writeAwaitedPicture(awaited: AwaitedPicture | null): void {
  write(session, awaitedPictureKey, awaited);
}

export interface DeviceList extends KnownList {
  /** Changes the server does not have yet. */
  readonly unsent: readonly OutboxRecord[];
}

/** The lists this device has from before anyone signed in. */
export async function readDeviceLists(): Promise<readonly DeviceList[]> {
  const db = await openLocalDb(listsDatabase);
  const { lists, outbox } = await db.load();
  db.close();
  return lists.map((list) => ({
    id: list.id,
    items: withOutbox(list, outbox).items,
    onlyHere: list.needsCreate,
    unsent: outbox.filter((record) => record.listId === list.id),
  }));
}

/** The pictures of such a list, one after the other: together they can be large. */
export async function* readDevicePictures(listId: string): AsyncGenerator<PictureRecord> {
  const db = await openPicturesDb(picturesDatabase);
  try {
    for (const id of await db.idsOf(listId)) {
      const picture = await db.get(id);
      if (picture !== undefined) {
        yield picture;
      }
    }
  } finally {
    db.close();
  }
}

/** Drops a list the device had from before anyone signed in. False, and it stays, when it has changes besides these. */
export async function dropDeviceList(listId: string, opIds: ReadonlySet<string>): Promise<boolean> {
  const db = await openLocalDb(listsDatabase);
  try {
    const isDropped = await db.forgetIfOnly(listId, opIds);
    if (isDropped) {
      forgetLastListId(listId, null); // the device's own data must not open it any more
      const pictures = await openPicturesDb(picturesDatabase);
      await pictures.dropList(listId).finally(() => pictures.close());
    }
    return isDropped;
  } finally {
    db.close();
  }
}

/** Changes of an account that the server does not have yet, those of other tabs included. */
export async function countUnsent(accountId: string): Promise<number> {
  const lists = await openLocalDb(ownedName(listsDatabase, accountId));
  let count = (await lists.load()).outbox.length;
  lists.close();
  if (__FEATURE_STORES__) {
    const db = await openStoresDb(ownedName(storesDatabase, accountId));
    const { stores, outbox } = await db.load();
    count += outbox.length + stores.filter((store) => store.needsCreate).length;
    db.close();
  }
  if (__FEATURE_RECOGNITION__) {
    const db = await openReceiptsDb(ownedName(receiptsDatabase, accountId));
    count += (await db.all()).length;
    db.close();
  }
  return count;
}

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Empties a database, then deletes it. Deleting waits for other tabs to let go of it; emptying does not. */
async function removeDatabase(name: string): Promise<void> {
  const db = await settled(indexedDB.open(name));
  const stores = [...db.objectStoreNames];
  if (stores.length > 0) {
    const tx = db.transaction(stores, 'readwrite');
    await Promise.all(stores.map((store) => settled(tx.objectStore(store).clear())));
  }
  db.close();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onblocked = () => resolve(); // it goes when the last tab has closed it
    request.onerror = () => reject(request.error);
  });
}

function readRemovals(): string[] {
  const value = readJson(local, removalsKey);
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
}

export function hasRemovals(): boolean {
  return readRemovals().length > 0;
}

/** Notes that the data of an account has to go, so that it goes even if the page is closed now. */
export function markForRemoval(accountId: string): void {
  write(local, removalsKey, [...new Set([...readRemovals(), accountId])]);
}

export function unmarkForRemoval(accountId: string): void {
  const removals = readRemovals();
  if (removals.includes(accountId)) {
    const left = removals.filter((id) => id !== accountId);
    write(local, removalsKey, left.length === 0 ? null : left);
  }
}

/** Removes everything this browser keeps of the accounts that were marked. */
export async function finishRemovals(): Promise<void> {
  for (const accountId of readRemovals()) {
    try {
      const ending = ownedName('', accountId);
      for (const key of Object.keys(localStorage).filter((x) => x.endsWith(ending))) {
        localStorage.removeItem(key);
      }
      if (globalThis.indexedDB !== undefined) {
        await removeDatabase(ownedName(listsDatabase, accountId));
        await removeDatabase(ownedName(picturesDatabase, accountId));
        if (__FEATURE_STORES__) {
          await removeDatabase(ownedName(storesDatabase, accountId));
        }
        if (__FEATURE_RECOGNITION__) {
          await removeDatabase(ownedName(receiptsDatabase, accountId));
        }
      }
      unmarkForRemoval(accountId);
    } catch (error) {
      console.warn(`${brand.name}: data of an account could not be removed; trying again at the next start`, error);
    }
  }
}
