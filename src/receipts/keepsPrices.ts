// "Do not keep the prices", remembered for a household on this device, for each account of its own.
import { ownedName } from '../deviceOwner';

const key = 'checkme.noPrices';

function read(): readonly unknown[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ownedName(key)) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** @param place The household, or the address of the inventory without accounts. */
export const keepsPrices = (place: string): boolean => !read().includes(place);

export function writeKeepsPrices(place: string, keeps: boolean): void {
  const others = read().filter((x) => x !== place);
  try {
    localStorage.setItem(ownedName(key), JSON.stringify(keeps ? others : [...others, place]));
  } catch {
    // It then counts for this receipt only.
  }
}
