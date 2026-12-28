/**
 * Keeps a transaction open in a database that exists already, so that whatever is written there meanwhile waits: a device
 * as slow as the test wants. Returns the function that lets go, which resolves once the transaction has ended.
 */
export async function holdDatabase(name: string): Promise<() => Promise<void>> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const [first] = db.objectStoreNames;
  const tx = db.transaction([...db.objectStoreNames], 'readwrite');
  const ended = new Promise<void>((resolve) => {
    tx.oncomplete = () => resolve();
  });
  let isHeld = true;
  await new Promise<void>((resolve) => {
    // A transaction lasts as long as it is asked something.
    const ask = (): void => {
      tx.objectStore(first).count().onsuccess = () => {
        resolve();
        if (isHeld) {
          ask();
        }
      };
    };
    ask();
  });
  return async () => {
    isHeld = false;
    await ended;
    db.close();
  };
}
