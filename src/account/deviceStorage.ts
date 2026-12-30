// What the app for the household keeps in the browser besides accountStorage.ts, and how what is unsent is counted.
import { ownedName } from '../deviceOwner';
import type { PhotoPurpose } from '../photo/modes';
import { forgetLastListId } from '../routing/lastList';
import { openReceiptsDb } from '../receipts/receiptsDb';
import { openLocalDb, type OutboxRecord } from '../store/localDb';
import { openPicturesDb, type PictureRecord } from '../store/picturesDb';
import { withOutbox, type KnownList } from '../store/SyncedListStore';
import { openStoresDb } from '../stores/storesDb';
import {
  countSales,
  listsDatabase,
  local,
  picturesDatabase,
  readJson,
  receiptsDatabase,
  session,
  storesDatabase,
  write,
} from './accountStorage';
import { isDocuments, type HouseholdDocument } from './api';

export * from './accountStorage';

/** Set once the server was seen to have accounts, so that the app can say offline what needs one. */
const hadAccountsKey = 'checkme.hadAccounts';
const documentsKey = 'checkme.documents';
/** Lists of the device that this account was offered to copy, and did not want copied. */
const notCopiedKey = 'checkme.notCopied';
/** The photo that is wanted while something is missing for it; for this tab only, to go on after signing in. */
const wantedPhotoKey = 'checkme.wantedPhoto';
/** What the camera or the choice of files was opened for; for this tab only, to say after a reload that nothing came of it. */
const awaitedPictureKey = 'checkme.awaitedPicture';

export function hadAccounts(): boolean {
  return readJson(local, hadAccountsKey) === true;
}

export function writeHadAccounts(value: boolean): void {
  write(local, hadAccountsKey, value ? true : null);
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
  if (__FEATURE_INVENTORY__) {
    count += await countSales(accountId); // of the portal for businesses, which goes with this account too
  }
  return count;
}
