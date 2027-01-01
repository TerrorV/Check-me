// What both apps keep in the browser of whoever is signed in, and how it is removed. They share one origin, so they see the
// same storage. Everything of an account carries its ID in the name (deviceOwner.ts): the databases, and the keys in
// localStorage. What belongs to lists and stores is in deviceStorage.ts, which the portal for businesses does not have.
import { brand } from '../brand';
import { ownedName } from '../deviceOwner';
import type { PhotoPurpose } from '../photo/modes';
import { isMe, type Me } from './api';

/** Who is signed in on this device, as last heard, so that the app also starts offline. Other tabs watch it. */
export const accountKey = 'checkme.account';
/** Accounts whose data is being removed; what a closed page left undone is finished at the next start. */
const removalsKey = 'checkme.accountRemovals';
/** Who is signed in, as the portal for businesses last heard. */
export const businessAccountKey = 'checkme.business.account';
const householdKey = 'checkme.household';
const businessKey = 'checkme.business';
const tradesKey = 'checkme.business.trades';
/** Where the user was when they left to sign in. For this tab only, and gone once they are back. */
const returnKey = 'checkme.signInReturn';
/** An invitation that was opened and not answered yet; for this tab only, so that it outlives signing in and a reload. */
const invitationKey = 'checkme.invitation';

export const listsDatabase = 'checkme';
export const picturesDatabase = 'checkme-pictures';
export const storesDatabase = 'checkme-stores';
export const receiptsDatabase = 'checkme-receipts';
/** Of the portal for businesses: sales that the server does not have yet (src/business/counter/salesDb.ts). */
export const salesDatabase = 'checkme-sales';
/** Its one table. */
export const salesTable = 'sales';

export function readJson(storage: () => Storage, key: string): unknown {
  try {
    return JSON.parse(storage().getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function write(storage: () => Storage, key: string, value: unknown): void {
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

export const local = (): Storage => localStorage;
export const session = (): Storage => sessionStorage;

export function readAccount(): Me | null {
  const value = readJson(local, accountKey);
  return isMe(value) ? value : null;
}

export function writeAccount(me: Me | null): void {
  write(local, accountKey, me);
}

/** The same for the portal for businesses: each app follows who is signed in by itself. */
export function readBusinessAccount(): Me | null {
  const value = readJson(local, businessAccountKey);
  return isMe(value) ? value : null;
}

export function writeBusinessAccount(me: Me | null): void {
  write(local, businessAccountKey, me);
}

/** The household chosen on this device by this account, in the app for the household. */
export function readHousehold(accountId: string): string | null {
  const value = readJson(local, ownedName(householdKey, accountId));
  return typeof value === 'string' ? value : null;
}

export function writeHousehold(accountId: string, householdId: string): void {
  write(local, ownedName(householdKey, accountId), householdId);
}

/** The business this account chose on this device, in the portal. */
export function readBusiness(accountId: string): string | null {
  const value = readJson(local, ownedName(businessKey, accountId));
  return typeof value === 'string' ? value : null;
}

export function writeBusiness(accountId: string, businessId: string): void {
  write(local, ownedName(businessKey, accountId), businessId);
}

/** What this business does, as chosen on this device: not checked here (src/business/trades.ts). */
export function readTrade(accountId: string, businessId: string): unknown {
  return tradesOf(accountId)[businessId];
}

export function writeTrade(accountId: string, businessId: string, trade: string): void {
  write(local, ownedName(tradesKey, accountId), { ...tradesOf(accountId), [businessId]: trade });
}

function tradesOf(accountId: string): Readonly<Record<string, unknown>> {
  const value = readJson(local, ownedName(tradesKey, accountId));
  return typeof value === 'object' && value !== null ? (value as Readonly<Record<string, unknown>>) : {};
}

/** Notes the page (location hash) of an app to show again after signing in; empty for none. */
export function writeReturn(hash: string, app = ''): void {
  write(session, returnKey + app, hash);
}

/** Reads and forgets it; null when the page does not come back from signing in. */
export function takeReturn(app = ''): string | null {
  const hash = readJson(session, returnKey + app);
  write(session, returnKey + app, null);
  return typeof hash === 'string' ? hash : null;
}

export function readInvitation(): string | null {
  const token = readJson(session, invitationKey);
  return typeof token === 'string' ? token : null;
}

export function writeInvitation(token: string | null): void {
  write(session, invitationKey, token);
}

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** The database if there is one: opening one that is not there would make it. */
export async function openIfThere(name: string): Promise<IDBDatabase | null> {
  const request = indexedDB.open(name);
  request.onupgradeneeded = () => request.transaction?.abort();
  return settled(request).catch(() => null);
}

async function countIn(tables: Readonly<Record<string, string>>, accountId: string): Promise<number> {
  let count = 0;
  for (const [name, table] of globalThis.indexedDB === undefined ? [] : Object.entries(tables)) {
    const db = await openIfThere(ownedName(name, accountId));
    if (db?.objectStoreNames.contains(table) === true) {
      count += await settled(db.transaction(table).objectStore(table).count());
    }
    db?.close();
  }
  return count;
}

/**
 * What both apps keep of an account on this device and have not sent: changes of lists and stores, receipts and sales. For
 * the portal for businesses, which has none of the code that reads those of the first app (`countUnsent` in deviceStorage.ts).
 */
export function countWaiting(accountId: string): Promise<number> {
  return countIn({ [listsDatabase]: 'outbox', [storesDatabase]: 'outbox', [receiptsDatabase]: 'receipts', [salesDatabase]: salesTable }, accountId);
}

/** The sales alone, for the app for the household, which cannot send them. */
export function countSales(accountId: string): Promise<number> {
  return countIn({ [salesDatabase]: salesTable }, accountId);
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
      if (readBusinessAccount()?.id === accountId) {
        writeBusinessAccount(null);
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
        if (__FEATURE_INVENTORY__) {
          await removeDatabase(ownedName(salesDatabase, accountId));
        }
      }
      unmarkForRemoval(accountId);
    } catch (error) {
      console.warn(`${brand.name}: data of an account could not be removed; trying again at the next start`, error);
    }
  }
}

/** The photo that is wanted while something is missing for it, or from the portal; for this tab only, to go on there. */
const wantedPhotoKey = 'checkme.wantedPhoto';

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
