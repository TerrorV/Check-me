// What a photo of a shelf shows of the list (PLAN.md D27), and where. Nothing here changes the list.
import type { PhotoBox, Recognition } from '../inventory/client';
import type { Item } from '../store/types';

/** An item of the list that a photo shows. */
export interface ShelfFind {
  /** On its marks and in front of its name, from 1. */
  readonly number: number;
  readonly itemId: string;
  /** What it was called when the photo was sent: it can be removed from the list meanwhile. */
  readonly name: string;
  readonly isSure: boolean;
  /** Such as brand and kind; null when not known. */
  readonly seen: string | null;
  /** At least one. It can be in other places too. */
  readonly boxes: readonly PhotoBox[];
}

/** One of the marks of a find. */
export interface MarkedPlace {
  readonly number: number;
  /** The position in its `boxes`. */
  readonly place: number;
}

/** A frame on the photo: what several items stand for in the same place has one together. */
export interface ShelfMark {
  readonly box: PhotoBox;
  readonly places: readonly MarkedPlace[];
}

/** @param asked The items whose names went along with the photo, in that order. */
export function toFinds({ answers }: Recognition, asked: readonly Item[]): ShelfFind[] {
  return (answers ?? [])
    .flatMap(({ index, answer, seen = null, boxes = [] }) => {
      const item = asked.at(index);
      return item === undefined || answer === 'no' || boxes.length === 0
        ? []
        : [{ itemId: item.id, name: item.name, isSure: answer === 'yes', seen, boxes }];
    })
    .map((find, i) => ({ number: i + 1, ...find }));
}

/** In the order of the numbers. */
export function toMarks(finds: readonly ShelfFind[]): ShelfMark[] {
  const marks = new Map<string, { readonly box: PhotoBox; readonly places: MarkedPlace[] }>();
  for (const { number, boxes } of finds) {
    boxes.forEach((box, place) => {
      const key = [box.x1, box.y1, box.x2, box.y2].join(' ');
      const mark = marks.get(key) ?? { box, places: [] };
      mark.places.push({ number, place });
      marks.set(key, mark);
    });
  }
  return [...marks.values()];
}

/** The number of a find as it stands on its marks and in front of its name: with "?" when it is not certain. */
export const numberText = ({ number, isSure }: ShelfFind): string => (isSure ? `${number}` : `${number}?`);
