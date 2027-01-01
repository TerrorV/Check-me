// The aisles of a store (stores-v2.md rule 9, PLAN.md D38). A section has the number of its aisle; the sections of one
// aisle stand in the order one meets them, which is their walking order. One goes down the odd aisles and back up the
// even ones, so on the map the first section of aisle 1 is at the top and the first one of aisle 2 at the bottom. That
// depends on the number alone: what is put into one aisle never turns another one round.
import type { Section, StoreChange } from './types';

/** Limit of stores-v2.md. */
export const maxAisle = 99;

export interface Corridor {
  readonly aisle: number;
  /** In the order one meets them. */
  readonly sections: readonly Section[];
}

export const goesUp = (aisle: number): boolean => aisle % 2 === 0;

/** The highest number a section has, or 0: a store without aisles. */
export const highestAisle = (sections: readonly Section[]): number => Math.max(0, ...sections.map((section) => section.aisle ?? 0));

/** The aisles from 1 on, side by side; those in between without a section too. */
export function corridorsOf(sections: readonly Section[], count = highestAisle(sections)): readonly Corridor[] {
  return Array.from({ length: count }, (_, i) => ({ aisle: i + 1, sections: sections.filter((section) => section.aisle === i + 1) }));
}

/** The sections aisle by aisle, and last the ones in no aisle. */
export function walkOrder(sections: readonly Section[]): readonly Section[] {
  const place = ({ aisle }: Section): number => aisle ?? maxAisle + 1;
  return [...sections].sort((a, b) => place(a) - place(b));
}

export const followsAisles = (sections: readonly Section[]): boolean => walkOrder(sections).every((section, i) => section === sections[i]);

/** The moves that put the sections into that order. Many of them may change nothing. */
export function walkChanges(sections: readonly Section[]): readonly StoreChange[] {
  const order = walkOrder(sections);
  return order
    .map((section, i): StoreChange => ({
      type: 'moveSection',
      sectionId: section.id,
      ...(i + 1 < order.length && { beforeSectionId: order[i + 1].id }),
    }))
    .reverse();
}

/** Puts a section before another one of its aisle, or after all of them, and nowhere else in the walking order. */
export function moveInAisle(sections: readonly Section[], sectionId: string, beforeSectionId: string | undefined): StoreChange {
  if (beforeSectionId !== undefined) {
    return { type: 'moveSection', sectionId, beforeSectionId };
  }
  const aisle = sections.find((section) => section.id === sectionId)?.aisle;
  const others = sections.filter((section) => section.id !== sectionId);
  const last = others.map((section) => section.aisle).lastIndexOf(aisle);
  // Alone in its aisle, it stays where it is.
  const next = last < 0 ? sectionId : others.at(last + 1)?.id;
  return { type: 'moveSection', sectionId, ...(next !== undefined && { beforeSectionId: next }) };
}

/** Which parts of a corridor the way goes through, as it is drawn: from the top of the map to the bottom. */
export interface CorridorWay {
  /** The ways across at both ends: to the middle of this corridor from the left, and on to the right. */
  readonly top: { readonly left: boolean; readonly right: boolean };
  readonly bottom: { readonly left: boolean; readonly right: boolean };
  /** Beside each section its upper and its lower half; one for a corridor without sections. */
  readonly cells: readonly { readonly upper: boolean; readonly lower: boolean }[];
}

/** Where a section is drawn in its corridor, from the top. */
export const drawnIndex = ({ aisle, sections }: Corridor, index: number): number => (goesUp(aisle) ? sections.length - 1 - index : index);

/**
 * The way to a section, for the corridors it goes through: from another section, or from the beginning of aisle 1, along
 * the top or the bottom to the end where one enters the aisle. Empty when the section is in none of them.
 */
export function wayTo(corridors: readonly Corridor[], fromId: string | null, toId: string): ReadonlyMap<number, CorridorWay> {
  const find = (id: string | null) =>
    corridors.flatMap((corridor) => {
      const index = corridor.sections.findIndex((section) => section.id === id);
      return index < 0 ? [] : [{ aisle: corridor.aisle, at: drawnIndex(corridor, index) + 1 }];
    })[0];
  const to = find(toId);
  if (to === undefined) {
    return new Map();
  }
  // `at` counts from 0, the top, over the middle of each section to the bottom.
  const from = find(fromId) ?? { aisle: 1, at: 0 };
  const atBottom = goesUp(to.aisle);
  const [first, last] = [Math.min(from.aisle, to.aisle), Math.max(from.aisle, to.aisle)];
  return new Map(
    corridors
      .filter(({ aisle }) => aisle >= first && aisle <= last)
      .map(({ aisle, sections }): [number, CorridorWay] => {
        const length = Math.max(1, sections.length);
        const end = atBottom ? length + 1 : 0;
        const stops =
          first === last ? [from.at, to.at] : aisle === from.aisle ? [from.at, end] : aisle === to.aisle ? [end, to.at] : [end, end];
        const [low, high] = [Math.min(...stops), Math.max(...stops)];
        const across = { left: aisle > first, right: aisle < last };
        const none = { left: false, right: false };
        return [
          aisle,
          {
            top: atBottom ? none : across,
            bottom: atBottom ? across : none,
            cells: Array.from({ length }, (_, i) => ({ upper: low <= i && high >= i + 1, lower: low <= i + 1 && high >= i + 2 })),
          },
        ];
      }),
  );
}
