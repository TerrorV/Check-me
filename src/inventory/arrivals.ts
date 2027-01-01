// Which lists have said once on this device, for each account of its own, that something ticked off on them waits in the
// inventory (ArrivalNotice.tsx).
import { ownedName } from '../deviceOwner';

export const arrivalsToldKey = 'checkme.arrivalsTold';

function read(): readonly unknown[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ownedName(arrivalsToldKey)) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export const hasToldArrivals = (listId: string): boolean => read().includes(listId);

export function noteToldArrivals(listId: string): void {
  if (!hasToldArrivals(listId)) {
    try {
      localStorage.setItem(ownedName(arrivalsToldKey), JSON.stringify([...read(), listId]));
    } catch {
      // Storage can be unavailable or full; the list then says it again the next time it is opened.
    }
  }
}
