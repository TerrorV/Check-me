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
  /** `same`: these places show the pack on the item's picture. `other`: another one of the kind. Null for an item without one. */
  readonly pack: 'same' | 'other' | null;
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
      if (item === undefined || answer === 'no' || boxes.length === 0) {
        return [];
      }
      // Where the pack itself is, others of the kind are of no interest.
      const same = boxes.filter((box) => box.pack === 'same');
      const pack = same.length > 0 ? ('same' as const) : boxes.some((box) => box.pack === 'other') ? ('other' as const) : null;
      return [{ itemId: item.id, name: item.name, isSure: answer === 'yes', seen, boxes: pack === 'same' ? same : boxes, pack }];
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

/** The least width of the words on a mark, in parts of the photo's width: they are then in two lines on a phone. */
const minRoom = 0.35;

/** Where the words on a mark start, at its left side or, near the right edge, at its right one, and how much of the photo's width they may take. */
export function placeWords(box: PhotoBox, others: readonly PhotoBox[]): { readonly isLeft: boolean; readonly room: number } {
  const beside = others.filter((other) => Math.abs(other.y1 - box.y1) < 0.15);
  const isLeft = 1 - box.x1 >= minRoom;
  const free = isLeft
    ? Math.min(1, ...beside.map(({ x1 }) => x1).filter((x) => x > box.x1)) - box.x1
    : box.x2 - Math.max(0, ...beside.map(({ x2 }) => x2).filter((x) => x < box.x2));
  return { isLeft, room: Math.max(free, minRoom) };
}

/** The number of a find as it stands on its marks and in front of its name: with "?" when it is not certain. */
export const numberText = ({ number, isSure }: ShelfFind): string => (isSure ? `${number}` : `${number}?`);

/** What to cut out of the photo for a picture of what is in this place: a little more than the place itself. */
export function withMargin({ x1, y1, x2, y2 }: PhotoBox, margin = 0.04): PhotoBox {
  const [x, y] = [(x2 - x1) * margin, (y2 - y1) * margin];
  return { x1: Math.max(0, x1 - x), y1: Math.max(0, y1 - y), x2: Math.min(1, x2 + x), y2: Math.min(1, y2 + y) };
}
