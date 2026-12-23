// The grid a store's layout is drawn on (stores-v2.md, Map and Box): positions are cells, counted from 0 at the top left.
import type { components } from '../api/schema';

export type StoreMap = Readonly<components['schemas']['MapDto']>;
export type Cell = Readonly<components['schemas']['CellDto']>;
/** The rectangle a section covers. */
export type MapBox = Readonly<components['schemas']['BoxDto']>;

/** Limits of stores-v2.md, for columns and for rows. */
export const minMapSide = 4;
export const maxMapSide = 40;

export const isMapSide = (cells: number): boolean => Number.isInteger(cells) && cells >= minMapSide && cells <= maxMapSide;

/** The one cell of the entrance as a box, so that it is drawn and moved like one. */
export const cellBox = ({ x, y }: Cell): MapBox => ({ x, y, width: 1, height: 1 });

export const isOnMap = ({ columns, rows }: StoreMap, { x, y, width, height }: MapBox): boolean =>
  x >= 0 && y >= 0 && x + width <= columns && y + height <= rows;

export const sameBox = (a: MapBox | undefined, b: MapBox | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

export const sameMap = (a: StoreMap | undefined, b: StoreMap | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.columns === b.columns &&
    a.rows === b.rows &&
    a.entrance?.x === b.entrance?.x &&
    a.entrance?.y === b.entrance?.y);

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/** The box so many cells further, stopped by the edges of the map. */
export function moveBox({ columns, rows }: StoreMap, box: MapBox, right: number, down: number): MapBox {
  return { ...box, x: clamp(box.x + right, 0, columns - box.width), y: clamp(box.y + down, 0, rows - box.height) };
}

/** The box with its right and bottom edge moved, at least one cell and at most up to the edges of the map. */
export function resizeBox({ columns, rows }: StoreMap, box: MapBox, wider: number, higher: number): MapBox {
  return {
    ...box,
    width: clamp(box.width + wider, 1, columns - box.x),
    height: clamp(box.height + higher, 1, rows - box.y),
  };
}

const overlap = (a: MapBox, b: MapBox): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The IDs of the boxes that lie over another one. */
export function overlapping(boxes: readonly { readonly id: string; readonly box: MapBox }[]): ReadonlySet<string> {
  return new Set(boxes.filter((a) => boxes.some((b) => a !== b && overlap(a.box, b.box))).map(({ id }) => id));
}

/** Where a new box goes: the first free spot from the top left, smaller when the map is getting full. On a full map it covers others. */
export function freeBox(map: StoreMap, taken: readonly MapBox[]): MapBox {
  const usual = { width: Math.round(map.columns / 4), height: Math.max(1, Math.round(map.rows / 7)) };
  for (let { width, height } = usual; ; width = Math.ceil(width / 2), height = Math.ceil(height / 2)) {
    for (let y = 0; y + height <= map.rows; y++) {
      for (let x = 0; x + width <= map.columns; x++) {
        const box = { x, y, width, height };
        if (!taken.some((other) => overlap(box, other))) {
          return box;
        }
      }
    }
    if (width === 1 && height === 1) {
      return { x: 0, y: 0, ...usual };
    }
  }
}

/** Where a new entrance goes: the free cell nearest to the middle of the bottom edge. */
export function freeEntrance({ columns, rows }: StoreMap, taken: readonly MapBox[]): Cell {
  const middle = Math.floor(columns / 2);
  const bottom = Array.from({ length: columns }, (_, x): Cell => ({ x, y: rows - 1 })).sort(
    (a, b) => Math.abs(a.x - middle) - Math.abs(b.x - middle),
  );
  return bottom.find((cell) => !taken.some((box) => overlap(cellBox(cell), box))) ?? bottom[0];
}
