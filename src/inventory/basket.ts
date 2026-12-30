// "Our basket" (PLAN.md D31): what the weeks of a household say about its food groups. What was ticked off is not all that
// was eaten, so there are words for how many different products there were, and no amounts, goals or scores.
import { foodGroups, type Basket, type BasketWeek, type FoodGroup } from './client';

/** How far the page looks back, the current week included. */
export const basketWeeks = 4;

/** `variety`: the more kinds the better. The others get a word that does not judge. */
type Scale = 'variety' | 'plain';

/** From how many different products on there are some, and from how many on a lot, in one week and in the four. */
interface Steps {
  readonly scale: Scale;
  readonly week: readonly [some: number, lot: number];
  readonly all: readonly [some: number, lot: number];
}

const plain: Steps = { scale: 'plain', week: [2, 5], all: [3, 9] };

const steps: Readonly<Record<Exclude<FoodGroup, 'notFood'>, Steps>> = {
  vegetables: { scale: 'variety', week: [2, 4], all: [4, 8] },
  fruit: { scale: 'variety', week: [2, 3], all: [3, 6] },
  wholegrain: { scale: 'variety', week: [2, 3], all: [2, 4] },
  legumesNuts: { scale: 'variety', week: [2, 3], all: [2, 4] },
  fish: { scale: 'variety', week: [2, 3], all: [2, 3] },
  eggsDairy: { scale: 'variety', week: [2, 4], all: [3, 5] },
  ...{ grains: plain, meat: plain, sweets: plain, fats: plain, drinks: plain, otherFood: plain },
};

export type BasketWord = 'little' | 'some' | 'goodVariety' | 'manyKinds';

/** The word for a group with this many different products; none for what is not food. */
export function wordFor(group: FoodGroup, products: number, span: 'week' | 'all'): BasketWord | null {
  if (group === 'notFood') {
    return null;
  }
  const { scale, [span]: [some, lot] } = steps[group];
  return products < some ? 'little' : products < lot ? 'some' : scale === 'variety' ? 'goodVariety' : 'manyKinds';
}

/** The groups that are worth a word when they were not seen. That there were no sweets is no news, and meat is a choice. */
const looksFor: readonly FoodGroup[] = ['vegetables', 'fruit', 'wholegrain', 'grains', 'legumesNuts', 'fish', 'eggsDairy'];

/** What was seen in one week, or in several together. */
export interface Seen {
  readonly groups: readonly { readonly group: FoodGroup; readonly products: readonly string[] }[];
  readonly unsorted: readonly string[];
  /** Null while too few products are sorted to say so. */
  readonly notSeen: readonly FoodGroup[] | null;
}

/** InventoryService compares names like this. */
const keyOf = (name: string): string => name.trim().toLowerCase();

/** Each name once, as it was written last. */
function distinct(names: readonly string[]): string[] {
  return [...new Map(names.map((name) => [keyOf(name), name])).values()].sort((a, b) => a.localeCompare(b));
}

export function seenIn(weeks: readonly BasketWeek[]): Seen {
  const groups = foodGroups
    .map((group) => ({ group, products: distinct(weeks.flatMap((week) => week.groups[group] ?? [])) }))
    .filter(({ products }) => products.length > 0);
  const unsorted = distinct(weeks.flatMap((week) => week.unsorted));
  const sorted = groups.reduce((sum, { products }) => sum + products.length, 0);
  return {
    groups,
    unsorted,
    // What is not sorted could be any of them.
    notSeen: sorted > unsorted.length ? looksFor.filter((group) => !groups.some((x) => x.group === group)) : null,
  };
}

/** The basket after a member has said what a product is: the same in every week. */
export function withGroup(basket: Basket, name: string, group: FoodGroup): Basket {
  const key = keyOf(name);
  const others = (names: readonly string[] = []): string[] => names.filter((x) => keyOf(x) !== key);
  return {
    ...basket,
    weeks: basket.weeks.map((week) => {
      const found = [...Object.values(week.groups).flat(), ...week.unsorted].filter((x) => keyOf(x) === key);
      const groups = foodGroups.map((x) => [x, [...others(week.groups[x]), ...(x === group ? found : [])]] as const);
      return { ...week, groups: Object.fromEntries(groups.filter(([, products]) => products.length > 0)), unsorted: others(week.unsorted) };
    }),
  };
}
