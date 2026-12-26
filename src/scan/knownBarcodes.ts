// Which item name each barcode was last ticked off as, in this browser only (localStorage). It lets a code
// be recognised without a connection, on any list, also when the item was made anew without its barcode.
import { ownedName } from '../deviceOwner';

export const knownBarcodesKey = 'checkme.knownBarcodes';

/** Oldest entries go first beyond this; a household has a few hundred. */
const maxEntries = 2000;

/** Pairs, not an object: an EAN-8 key would count as an array index and lose its place in the order. */
function read(): Map<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ownedName(knownBarcodesKey)) ?? '[]');
    const pairs = Array.isArray(value) ? value : [];
    return new Map(
      pairs.filter(
        (pair): pair is [string, string] =>
          Array.isArray(pair) && pair.length === 2 && pair.every((part) => typeof part === 'string'),
      ),
    );
  } catch {
    return new Map();
  }
}

function write(known: ReadonlyMap<string, string>): void {
  try {
    localStorage.setItem(ownedName(knownBarcodesKey), JSON.stringify([...known].slice(-maxEntries)));
  } catch {
    // Storage can be unavailable or full; the barcode is still on the item.
  }
}

/** The item name this barcode was last ticked off as, or null. */
export function recallBarcode(barcode: string): string | null {
  return read().get(barcode) ?? null;
}

/** Remembers the name, or forgets the barcode when `name` is null. */
export function rememberBarcode(barcode: string, name: string | null): void {
  const known = read();
  known.delete(barcode); // so that it goes to the end, as the newest
  if (name !== null) {
    known.set(barcode, name);
  }
  write(known);
}
