// "No questions", remembered for a household on this device, for each account of its own: InventoryService has no place for it.
import { ownedName } from '../deviceOwner';

export const noQuestionsKey = 'checkme.noQuestions';

function read(): readonly unknown[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(ownedName(noQuestionsKey)) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** @param householdId Null without accounts: there is only one inventory then. */
export const wantsQuestions = (householdId: string | null): boolean => !read().includes(householdId ?? '');

/** False when the browser refused to keep it. */
export function writeWantsQuestions(householdId: string | null, wants: boolean): boolean {
  const place = householdId ?? '';
  const others = read().filter((x) => x !== place);
  try {
    localStorage.setItem(ownedName(noQuestionsKey), JSON.stringify(wants ? others : [...others, place]));
    return true;
  } catch {
    return false;
  }
}
