// The ideas of "Our basket" (PLAN.md D31): fixed rules, so that every device of the household comes to the same ones, and a
// fixed text for each in every language. General tips only: nothing about calories, goals, health or a person.
import { basketWeeks, seenIn, wordFor } from './basket';
import type { Basket, FoodGroup } from './client';

/**
 * For each group two sets, which take turns from week to week: so no idea comes two weeks in a row. Of a set the first one
 * that fits is taken. The groups stand in the order in which they are thought of.
 */
const ideas = {
  vegetables: [
    ['carrots', 'broccoli'],
    ['frozenVegetables', 'cabbage'],
  ],
  fruit: [
    ['apples', 'frozenBerries'],
    ['bananas', 'oranges'],
  ],
  legumesNuts: [
    ['lentils', 'walnuts'],
    ['chickpeas', 'beans'],
  ],
  wholegrain: [
    ['oats', 'wholemealPasta'],
    ['wholemealBread', 'brownRice'],
  ],
  fish: [['tinnedFish'], ['fishFillets']],
} as const satisfies Partial<Record<FoodGroup, readonly [readonly string[], readonly string[]]>>;

type IdeaGroup = keyof typeof ideas;
export type IdeaId = (typeof ideas)[IdeaGroup][0 | 1][number];

export interface Idea {
  readonly id: IdeaId;
  readonly group: IdeaGroup;
  /** Else there was little of the group. */
  readonly isUnseen: boolean;
}

export const maxIdeas = 3;
/** So many of the weeks need purchases before there are ideas: less says little about a household. */
export const weeksForIdeas = 3;

/** Weeks since the first Monday of 1970, by the Monday it starts on. */
const weekNumber = (start: string): number => Math.floor((Date.parse(`${start}T00:00:00Z`) / 86_400_000 - 4) / 7);

/**
 * Up to three ideas for this week; `few` while too little was bought, `unsorted` while too few products are sorted.
 * @param nameOf What an idea puts on the list, in the language of the app: something that was seen is no idea.
 */
export function ideasFor(basket: Basket, notForUs: readonly string[], nameOf: (id: IdeaId) => string): readonly Idea[] | 'few' | 'unsorted' {
  if (basket.weeksWithPurchases < weeksForIdeas) {
    return 'few';
  }
  const weeks = basket.weeks.slice(-basketWeeks);
  const { groups, notSeen } = seenIn(weeks);
  if (notSeen === null) {
    return 'unsorted';
  }
  const turn = weekNumber(weeks.at(-1)?.start ?? '') % 2 === 0 ? 0 : 1;
  const found = (Object.keys(ideas) as IdeaGroup[]).flatMap((group): Idea[] => {
    const products = groups.find((x) => x.group === group)?.products ?? [];
    if (products.length > 0 && wordFor(group, products.length, 'all') !== 'little') {
      return [];
    }
    const set: readonly IdeaId[] = ideas[group][turn];
    const isSeen = (id: IdeaId): boolean => products.some((product) => product.toLowerCase().includes(nameOf(id).toLowerCase()));
    const id = set.find((x) => !notForUs.includes(x) && !isSeen(x));
    return id === undefined ? [] : [{ id, group, isUnseen: products.length === 0 }];
  });
  return [...found.filter((x) => x.isUnseen), ...found.filter((x) => !x.isUnseen)].slice(0, maxIdeas);
}
