// The pictures of items this browser has (PLAN.md D24): those it did not send yet, and those it loaded, so that they show
// offline as well. A database of its own, `checkme-pictures`: the one with the lists keeps the version every tab and
// every earlier build of the app can open.
import { brand } from '../brand';
import { done, finished, openDatabase } from './localDb';

export interface PictureRecord {
  /** The picture's ID, or for one of a removed item what `earlierId` makes. */
  readonly id: string;
  readonly listId: string;
  /** `image/jpeg` or `image/webp`. */
  readonly type: string;
  /** Not a Blob: some browsers lose the content of one that is kept for long. */
  readonly bytes: ArrayBuffer;
}

export interface PicturesDb {
  get(id: string): Promise<PictureRecord | undefined>;
  /** The IDs of a list's pictures. */
  idsOf(listId: string): Promise<readonly string[]>;
  /** The lists that have pictures here. */
  listIds(): Promise<ReadonlySet<string>>;
  put(record: PictureRecord): Promise<void>;
  drop(ids: readonly string[]): Promise<void>;
  dropList(listId: string): Promise<void>;
  close(): void;
}

const earlier = 'earlier';

/** The ID a list keeps the picture of a removed item under, for when one of that name is added again. They sort by time. */
export const earlierId = (listId: string, key: string, at: string): string => [earlier, at, listId, key].join('/');

/** Whose picture it was (`nameKey`); null for one that is not kept as an earlier one. */
export function earlierKey(id: string): string | null {
  const [kind, , , ...key] = id.split('/');
  return kind === earlier ? key.join('/') : null;
}

const picturesStore = 'pictures';
const byList = 'listId';

function answer<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

class IndexedPicturesDb implements PicturesDb {
  constructor(private readonly db: IDBDatabase) {}

  async get(id: string): Promise<PictureRecord | undefined> {
    return answer<PictureRecord | undefined>(this.pictures('readonly').get(id));
  }

  async idsOf(listId: string): Promise<readonly string[]> {
    return (await answer(this.pictures('readonly').index(byList).getAllKeys(listId))) as string[];
  }

  async listIds(): Promise<ReadonlySet<string>> {
    const found = new Set<string>();
    const request = this.pictures('readonly').index(byList).openKeyCursor(null, 'nextunique');
    return new Promise((resolve, reject) => {
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor === null) {
          resolve(found);
          return;
        }
        found.add(cursor.key as string);
        cursor.continue();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async put(record: PictureRecord): Promise<void> {
    const tx = this.db.transaction(picturesStore, 'readwrite');
    const ended = finished(tx); // a full disk can also show only at the end
    await Promise.all([done(tx.objectStore(picturesStore).put(record)), ended]);
  }

  async drop(ids: readonly string[]): Promise<void> {
    const tx = this.db.transaction(picturesStore, 'readwrite');
    for (const id of ids) {
      tx.objectStore(picturesStore).delete(id);
    }
    await finished(tx);
  }

  async dropList(listId: string): Promise<void> {
    const ids = await this.idsOf(listId);
    if (ids.length > 0) {
      await this.drop(ids);
    }
  }

  close(): void {
    this.db.close();
  }

  private pictures(mode: IDBTransactionMode): IDBObjectStore {
    return this.db.transaction(picturesStore, mode).objectStore(picturesStore);
  }
}

/** Keeps everything in memory: the fallback when IndexedDB is unavailable, and handy in tests. */
export class MemoryPicturesDb implements PicturesDb {
  private readonly pictures = new Map<string, PictureRecord>();

  async get(id: string): Promise<PictureRecord | undefined> {
    return this.pictures.get(id);
  }

  async idsOf(listId: string): Promise<readonly string[]> {
    return [...this.pictures.values()].filter((x) => x.listId === listId).map((x) => x.id);
  }

  async listIds(): Promise<ReadonlySet<string>> {
    return new Set([...this.pictures.values()].map((x) => x.listId));
  }

  async put(record: PictureRecord): Promise<void> {
    this.pictures.set(record.id, record);
  }

  async drop(ids: readonly string[]): Promise<void> {
    ids.forEach((id) => this.pictures.delete(id));
  }

  async dropList(listId: string): Promise<void> {
    await this.drop(await this.idsOf(listId));
  }

  close(): void {}
}

/** Opens the database `name`; without IndexedDB pictures last until the page is closed, as lists do then. */
export async function openPicturesDb(name = 'checkme-pictures', factory: IDBFactory | undefined = globalThis.indexedDB): Promise<PicturesDb> {
  try {
    if (factory === undefined) {
      throw new Error('indexedDB is not defined');
    }
    const db = await openDatabase(factory, name, (created) => {
      created.createObjectStore(picturesStore, { keyPath: 'id' }).createIndex(byList, 'listId');
    });
    return new IndexedPicturesDb(db);
  } catch (error) {
    console.warn(`${brand.name}: pictures are kept in memory only`, error);
    return new MemoryPicturesDb();
  }
}
