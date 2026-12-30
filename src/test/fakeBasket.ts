// The insights of InventoryService (INV-106) for the component tests: what was ticked off in each week, the food groups that
// a member or photo recognition gave, and the household's switch. As there, names are sorted after the answer, not before.
import { foodGroups, type Basket, type FoodGroup } from '../inventory/client';

/** The Monday so many weeks before 2026-12-28. */
export const mondayBefore = (weeks: number): string => new Date(Date.UTC(2026, 11, 28 - 7 * weeks)).toISOString().slice(0, 10);

export class FakeBasket {
  enabled = true;
  /** What was ticked off, by week; the last one is the current week, which starts on `monday`. */
  weeks: readonly (readonly string[])[];
  /** The current week. */
  monday = mondayBefore(0);
  /** By name in lower case. */
  readonly groups = new Map<string, FoodGroup>();
  /** What photo recognition says once it was asked, by name; it does not know the others. */
  recognised: Readonly<Record<string, FoodGroup>> = {};
  /** Every name that went to photo recognition. */
  readonly sent: string[] = [];

  /** @param groups What is sorted already. */
  constructor(weeks: readonly (readonly string[])[], groups: Readonly<Partial<Record<FoodGroup, readonly string[]>>> = {}) {
    this.weeks = weeks;
    for (const group of foodGroups) {
      groups[group]?.forEach((name) => this.groups.set(name.toLowerCase(), group));
    }
  }

  read(count: number): Basket {
    const first = Date.parse(`${this.monday}T00:00:00Z`) - (count - 1) * 7 * 86_400_000;
    const names = Array.from({ length: count }, (_, i) => this.weeks[this.weeks.length - count + i] ?? []);
    const groupOf = (name: string): FoodGroup | undefined => this.groups.get(name.toLowerCase());
    const basket: Basket = {
      weeks: names.map((bought, i) => ({
        start: new Date(first + i * 7 * 86_400_000).toISOString().slice(0, 10),
        groups: Object.fromEntries(
          foodGroups.map((group) => [group, bought.filter((name) => groupOf(name) === group)] as const).filter(([, products]) => products.length > 0),
        ),
        unsorted: bought.filter((name) => groupOf(name) === undefined),
      })),
      weeksWithPurchases: names.filter((bought) => bought.length > 0).length,
    };
    if (this.enabled) {
      const asked = [...new Set(names.flat())].filter((name) => groupOf(name) === undefined && !this.sent.includes(name));
      this.sent.push(...asked);
      asked.filter((name) => name in this.recognised).forEach((name) => this.groups.set(name.toLowerCase(), this.recognised[name]));
    }
    return basket;
  }

  sort(name: string, group: FoodGroup): void {
    this.groups.set(name.toLowerCase(), group);
  }

  /** The basket as InventoryService writes it. */
  toJson(count: number): unknown {
    const { weeks, weeksWithPurchases } = this.read(count);
    return {
      weeks: weeks.map(({ groups, ...week }) => ({ ...week, groups: Object.entries(groups).map(([group, products]) => ({ group, products })) })),
      ...{ weeksWithPurchases, unsorted: [...new Set(weeks.flatMap((week) => week.unsorted))] },
    };
  }
}
