import { describe, expect, it } from 'vitest';
import { languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { FakeBasket, mondayBefore } from '../test/fakeBasket';
import { seenIn, withGroup, wordFor } from './basket';
import { ideasFor, maxIdeas, type IdeaId } from './basketIdeas';
import type { Basket, FoodGroup } from './client';

type Sorted = Readonly<Partial<Record<FoodGroup, readonly string[]>>>;

/** The same products in each of the last weeks with purchases. */
function bought(groups: Sorted, { weeks = 4, unsorted = [], monday = mondayBefore(0) }: { weeks?: number; unsorted?: readonly string[]; monday?: string } = {}): Basket {
  const names = [...Object.values(groups).flat(), ...unsorted];
  const fake = new FakeBasket(Array.from({ length: weeks }, () => names), groups);
  fake.monday = monday;
  return fake.read(4);
}
const { t } = await loadLanguage('en');
const nameOf = (id: IdeaId): string => t(`inventory.basket.idea.${id}.item`);
const idsOf = (basket: Basket, notForUs: readonly string[] = []): string[] => {
  const ideas = ideasFor(basket, notForUs, nameOf);
  return typeof ideas === 'string' ? [ideas] : ideas.map((x) => x.id);
};

describe('what was seen', () => {
  it('has each product once over several weeks, however it was written', () => {
    const fake = new FakeBasket([['milk'], ['Milk ', 'Apples'], ['MILK']], { eggsDairy: ['milk', 'milk '], fruit: ['apples'] });
    expect(seenIn(fake.read(4).weeks).groups).toEqual([
      { group: 'fruit', products: ['Apples'] },
      { group: 'eggsDairy', products: ['MILK'] },
    ]);
  });

  it('names what was not seen, but no sweets, meat or drinks, and nothing while most is not sorted', () => {
    const groups: Sorted = { vegetables: ['Carrots'], notFood: ['Soap'] };
    expect(seenIn(bought(groups).weeks).notSeen).toEqual(['fruit', 'wholegrain', 'grains', 'legumesNuts', 'fish', 'eggsDairy']);
    expect(seenIn(bought(groups, { unsorted: ['A'] }).weeks).notSeen).not.toBeNull();
    expect(seenIn(bought(groups, { unsorted: ['A', 'B'] }).weeks).notSeen).toBeNull();
    expect(seenIn(bought({}).weeks).notSeen).toBeNull();
  });

  it('has a word for how many different products there were, which does not praise many sweets', () => {
    expect([1, 4, 8].map((n) => wordFor('vegetables', n, 'all'))).toEqual(['little', 'some', 'goodVariety']);
    expect([1, 2, 4].map((n) => wordFor('vegetables', n, 'week'))).toEqual(['little', 'some', 'goodVariety']);
    expect([1, 3, 9].map((n) => wordFor('sweets', n, 'all'))).toEqual(['little', 'some', 'manyKinds']);
    expect(wordFor('notFood', 9, 'all')).toBeNull();
  });

  it('moves a product to its group in every week', () => {
    const fake = new FakeBasket([['tofu', 'Soap'], [], ['Tofu']], { meat: ['tofu'] });
    const { weeks } = withGroup(fake.read(3), 'Tofu', 'legumesNuts');
    expect(weeks.map((week) => week.groups)).toEqual([{ legumesNuts: ['tofu'] }, {}, { legumesNuts: ['Tofu'] }]);
    expect(weeks[0].unsorted).toEqual(['Soap']);
    expect(withGroup(fake.read(3), 'soap', 'notFood').weeks[0]).toMatchObject({ groups: { meat: ['tofu'], notFood: ['Soap'] }, unsorted: [] });
  });
});

describe('ideas', () => {
  const groups: Sorted = { meat: ['Ham', 'Beef'], vegetables: ['Tomatoes'] };

  it('come after three weeks with purchases, and only when most is sorted', () => {
    expect(idsOf(bought(groups, { weeks: 2 }))).toEqual(['few']);
    expect(idsOf(bought(groups, { weeks: 3 }))).toHaveLength(maxIdeas);
    expect(idsOf(bought({}, { unsorted: ['A', 'B'] }))).toEqual(['unsorted']);
  });

  it('are first for what was not seen, then for what there was little of', () => {
    const basket = bought({ ...groups, fruit: ['Pears'], wholegrain: ['Rye bread'] });
    const ideas = ideasFor(basket, [], nameOf);
    expect(typeof ideas === 'string' ? [] : ideas.map((x) => [x.group, x.isUnseen])).toEqual([
      ['legumesNuts', true],
      ['fish', true],
      ['vegetables', false],
    ]);
  });

  it('are none when there was some of everything', () => {
    const all: Sorted = {
      ...{ vegetables: ['A', 'B', 'C', 'D'], fruit: ['E', 'F', 'G'], legumesNuts: ['H', 'I'], wholegrain: ['J', 'K'], fish: ['L', 'M'] },
    };
    expect(idsOf(bought(all))).toEqual([]);
  });

  it('are never the same two weeks in a row, whatever was bought and is not for the household', () => {
    const baskets: Sorted[] = [groups, { meat: ['Ham'] }, { ...groups, fruit: ['Apples'] }, { fish: ['Trout'], fruit: ['Bananas'], fats: ['Oil', 'Butter'] }];
    const seen = new Set<string>();
    for (const notForUs of [[], ['carrots', 'chickpeas'], ['tinnedFish', 'oats', 'apples']]) {
      for (const basket of baskets) {
        for (let week = 0; week < 60; week += 1) {
          const [now, before] = [week, week + 1].map((x) => idsOf(bought(basket, { monday: mondayBefore(x) }), notForUs));
          expect(now.filter((id) => before.includes(id) || notForUs.includes(id))).toEqual([]);
          expect(now.length).toBeGreaterThan(0);
          now.forEach((id) => seen.add(id));
        }
      }
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  it('leave out what was seen already and what is not for the household; the next one takes its place', () => {
    const monday = mondayBefore([0, 1].find((x) => idsOf(bought({ meat: ['Ham'] }, { monday: mondayBefore(x) }))[0] === 'carrots') as number);
    const ham: Sorted = { meat: ['Ham', 'Beef'] };
    expect(idsOf(bought(ham, { monday }))[0]).toBe('carrots');
    expect(idsOf(bought({ ...ham, vegetables: ['Organic carrots'] }, { monday }))).not.toContain('carrots');
    expect(idsOf(bought(ham, { monday }), ['carrots'])[0]).toBe('broccoli');
    expect(idsOf(bought(ham, { monday }), ['carrots', 'broccoli'])).toEqual(['apples', 'lentils', 'oats']);
  });
});

describe.each(languages)('the texts in %s', (language) => {
  it('never say that something was not bought or is missing, and nothing of calories or goals', async () => {
    const { texts } = (await import(`../i18n/inventory/${language}.ts`)) as { readonly texts: Readonly<Record<string, unknown>> };
    const all = Object.entries(texts).filter(([key]) => key.startsWith('inventory.basket.'));
    expect(all.length).toBeGreaterThan(80);
    for (const [key, text] of all) {
      expect(JSON.stringify(text), key).not.toMatch(/not bought|missing|calorie|goal|healthy|не е купен|не са купен|липсва|калори|здравослов|no se ha comprado|no comprad|falta|calor[ií]a|salud/i);
    }
  });
});
